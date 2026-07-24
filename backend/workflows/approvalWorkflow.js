/**
 * Temporal审批工作流定义
 * 
 * 支持多级超时处理：
 * - Level 1: 发送提醒（8小时）
 * - Level 2: 再次提醒 + 钉钉（24小时）
 * - Level 3: 升级到上级（48小时）
 * - Level 4: 自动决策（7天）
 * 
 * 支持的审批类型：
 * - checkpoint-approval: 训练检查点审批
 * - deploy-approval: 模型下发审批
 * - update-approval: 边侧模型更新审批
 */

const { proxyActivities, workflowInfo, defineSignal, defineQuery, setHandler, condition } = require('@temporalio/workflow');

// 导入Activity（通过proxy）
const { 
  sendApprovalRequest,
  sendReminder,
  sendUrgentReminder,
  escalateApproval,
  logAutoDecision,
  notifyArgo,
  notifyEKuiper,
  storeApprovalResult
} = proxyActivities({
  startToCloseTimeout: '5m',
  heartbeatTimeout: '1m'
});

// 定义信号（用于接收审批结果）
const approvalSignal = defineSignal('approval');
const rejectSignal = defineSignal('reject');
const extendSignal = defineSignal('extend');

// 定义查询（用于查询审批状态）
const approvalStatusQuery = defineQuery('status');

// 超时配置
const TIMEOUT_LEVELS = {
  level1: { timeout: '8h', action: 'reminder', channels: ['email'] },
  level2: { timeout: '24h', action: 'urgent-reminder', channels: ['email', 'sms', 'dingtalk'] },
  level3: { timeout: '48h', action: 'escalate', channels: ['email', 'sms', 'dingtalk'] },
  level4: { timeout: '7d', action: 'auto-decision', channels: ['email', 'sms', 'dingtalk'] }
};

/**
 * 审批工作流主函数
 */
async function approvalWorkflow(params) {
  const {
    requestId,
    type,
    modelId,
    epoch,
    accuracy,
    threshold,
    edgeId,
    timeout = '7d',
    defaultAction = 'reject', // 超时默认策略: approve | reject
    requester = 'system',
    metadata = {}
  } = params;

  // 审批状态
  let approvalState = {
    status: 'pending',
    createdAt: new Date().toISOString(),
    requestId,
    type,
    modelId,
    timeoutLevel: 0,
    reminders: [],
    result: null,
    autoDecided: false
  };

  // 设置查询处理器
  setHandler(approvalStatusQuery, () => approvalState);

  // 设置信号处理器
  setHandler(approvalSignal, (result) => {
    approvalState.status = 'approved';
    approvalState.result = result;
    approvalState.approvedAt = new Date().toISOString();
  });

  setHandler(rejectSignal, (reason) => {
    approvalState.status = 'rejected';
    approvalState.result = { reason };
    approvalState.rejectedAt = new Date().toISOString();
  });

  setHandler(extendSignal, (extension) => {
    approvalState.extendedTimeout = extension;
    approvalState.extensions = approvalState.extensions || [];
    approvalState.extensions.push({
      at: new Date().toISOString(),
      duration: extension
    });
  });

  try {
    // ===== 阶段1: 发送审批请求 =====
    await sendApprovalRequest({
      requestId,
      type,
      modelId,
      epoch,
      accuracy,
      threshold,
      edgeId,
      timeout,
      requester,
      metadata
    });

    // ===== 阶段2: 等待审批（分阶段超时） =====
    const startTime = Date.now();
    let approved = null;
    let timeoutLevel = 0;

    while (!approved) {
      timeoutLevel++;
      approvalState.timeoutLevel = timeoutLevel;

      // 获取当前级别的超时配置
      const levelKey = `level${timeoutLevel}`;
      const levelConfig = TIMEOUT_LEVELS[levelKey];
      
      if (!levelConfig) {
        // 超过所有级别，执行最终决策
        break;
      }

      try {
        // 等待审批信号或超时
        const levelTimeoutMs = parseTimeout(levelConfig.timeout);
        
        await condition(
          () => approvalState.status !== 'pending',
          levelTimeoutMs
        );

        // 检查是否收到审批结果
        if (approvalState.status !== 'pending') {
          approved = approvalState.status === 'approved';
          break;
        }

      } catch (error) {
        // 本级别超时，执行超时策略
        approvalState.reminders.push({
          level: timeoutLevel,
          at: new Date().toISOString(),
          action: levelConfig.action
        });

        // 执行超时动作
        await executeTimeoutAction(levelConfig, {
          requestId,
          type,
          modelId,
          epoch,
          accuracy,
          threshold,
          edgeId,
          timeoutLevel,
          channels: levelConfig.channels
        });

        // 如果是最后一级，执行自动决策
        if (levelConfig.action === 'auto-decision') {
          // 根据业务规则自动决策
          const autoDecision = determineAutoDecision(type, { accuracy, threshold, defaultAction });
          
          await logAutoDecision({
            requestId,
            decision: autoDecision.approved ? 'approve' : 'reject',
            reason: autoDecision.reason,
            level: timeoutLevel
          });

          approvalState.status = autoDecision.approved ? 'auto-approved' : 'auto-rejected';
          approvalState.result = { reason: autoDecision.reason };
          approvalState.autoDecided = true;
          approvalState.autoDecisionAt = new Date().toISOString();
          
          approved = autoDecision.approved;
          break;
        }
      }
    }

    // ===== 阶段3: 执行审批结果 =====
    const workflowResult = await executeApprovalResult(approved, {
      type,
      modelId,
      epoch,
      edgeId,
      requestId,
      autoDecided: approvalState.autoDecided
    });

    // ===== 阶段4: 存储审批结果 =====
    await storeApprovalResult({
      requestId,
      status: approvalState.status,
      result: workflowResult,
      history: approvalState.reminders,
      duration: Date.now() - startTime
    });

    return workflowResult;

  } catch (error) {
    approvalState.status = 'error';
    approvalState.error = error.message;
    throw error;
  }
}

/**
 * 执行超时动作
 */
async function executeTimeoutAction(config, params) {
  const { action, channels } = config;
  const { requestId, type, modelId, epoch, accuracy, timeoutLevel } = params;

  switch (action) {
    case 'reminder':
      await sendReminder({
        requestId,
        type,
        modelId,
        message: `审批提醒：模型 ${modelId}${epoch ? ` 第 ${epoch} 轮训练` : ''}等待审批`,
        channels
      });
      break;

    case 'urgent-reminder':
      await sendUrgentReminder({
        requestId,
        type,
        modelId,
        message: `紧急提醒：审批已超24小时，请尽快处理`,
        channels
      });
      break;

    case 'escalate':
      await escalateApproval({
        requestId,
        type,
        modelId,
        escalateTo: 'supervisor',
        message: `审批已超48小时，已自动升级到上级领导`
      });
      break;
  }
}

/**
 * 确定自动决策
 */
function determineAutoDecision(type, params) {
  const { accuracy, threshold, defaultAction } = params;

  // 检查点审批：根据精度判断
  if (type === 'checkpoint-approval') {
    if (accuracy >= threshold) {
      return {
        approved: true,
        reason: `精度 ${accuracy} 达到阈值 ${threshold}，自动通过`
      };
    } else {
      return {
        approved: false,
        reason: `精度 ${accuracy} 未达阈值 ${threshold}，自动拒绝`
      };
    }
  }

  // 其他类型：使用默认策略
  return {
    approved: defaultAction === 'approve',
    reason: `审批超时，执行默认策略: ${defaultAction}`
  };
}

/**
 * 执行审批结果
 */
async function executeApprovalResult(approved, params) {
  const { type, modelId, epoch, edgeId, requestId, autoDecided } = params;

  if (type === 'checkpoint-approval') {
    // 训练检查点审批
    if (approved) {
      // 继续训练
      await notifyArgo({
        action: 'continue-training',
        modelId,
        epoch: epoch + 1,
        requestId
      });
      return {
        status: 'approved',
        action: 'continue-training',
        nextEpoch: epoch + 1,
        autoDecided
      };
    } else {
      // 停止训练
      await notifyArgo({
        action: 'stop-training',
        modelId,
        reason: 'approval-rejected',
        requestId
      });
      return {
        status: 'rejected',
        action: 'stop-training',
        autoDecided
      };
    }
  }

  if (type === 'deploy-approval') {
    // 模型下发审批
    if (approved) {
      // 下发模型到边缘
      await notifyEKuiper({
        action: 'deploy-model',
        modelId,
        edgeId,
        requestId
      });
      return {
        status: 'approved',
        action: 'deploy-to-edge',
        edgeId,
        autoDecided
      };
    } else {
      // 拒绝下发
      await notifyArgo({
        action: 'cancel-deploy',
        modelId,
        reason: 'deploy-rejected',
        requestId
      });
      return {
        status: 'rejected',
        action: 'cancel-deploy',
        autoDecided
      };
    }
  }

  if (type === 'update-approval') {
    // 边侧模型更新审批
    if (approved) {
      // 允许更新
      await notifyEKuiper({
        action: 'update-model',
        modelId,
        edgeId,
        requestId
      });
      return {
        status: 'approved',
        action: 'model-updated',
        edgeId,
        autoDecided
      };
    } else {
      // 拒绝更新
      await notifyEKuiper({
        action: 'cancel-update',
        modelId,
        edgeId,
        reason: 'update-rejected',
        requestId
      });
      return {
        status: 'rejected',
        action: 'cancel-update',
        autoDecided
      };
    }
  }

  return {
    status: approved ? 'approved' : 'rejected',
    autoDecided
  };
}

/**
 * 解析超时字符串为毫秒
 */
function parseTimeout(timeoutStr) {
  const units = {
    's': 1000,
    'm': 60 * 1000,
    'h': 60 * 60 * 1000,
    'd': 24 * 60 * 60 * 1000
  };

  const match = timeoutStr.match(/^(\d+)([smhd])$/);
  if (!match) {
    throw new Error(`Invalid timeout format: ${timeoutStr}`);
  }

  const [, value, unit] = match;
  return parseInt(value) * units[unit];
}

// 导出工作流
module.exports = {
  approvalWorkflow,
  approvalSignal,
  rejectSignal,
  extendSignal,
  approvalStatusQuery
};