/**
 * Temporal审批Activity实现
 * 
 * 实现审批工作流中需要执行的具体操作：
 * - 发送审批请求
 * - 发送提醒通知
 * - 升级审批
 * - 通知Argo/eKuiper
 * - 存储审批结果
 */

const axios = require('axios');
const winston = require('winston');
const fs = require('fs');
const path = require('path');

// 日志配置
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'logs/approval.log' }),
    new winston.transports.Console()
  ]
});

// 配置
const CONFIG = {
  argo: {
    baseUrl: process.env.ARGO_URL || 'http://localhost:2746',
    namespace: process.env.ARGO_NAMESPACE || 'default'
  },
  ekuiper: {
    baseUrl: process.env.EKUIPER_URL || 'http://localhost:9081'
  },
  bridge: {
    baseUrl: process.env.BRIDGE_URL || 'http://localhost:8080'
  },
  storage: {
    type: process.env.STORAGE_TYPE || 'file', // file | database
    path: process.env.STORAGE_PATH || './data/approvals'
  }
};

/**
 * 发送审批请求
 */
async function sendApprovalRequest(params) {
  const { requestId, type, modelId, epoch, accuracy, threshold, edgeId, timeout, requester, metadata } = params;
  
  logger.info('发送审批请求', { requestId, type, modelId });
  
  // 1. 存储审批请求到本地
  const approvalRequest = {
    requestId,
    type,
    modelId,
    epoch,
    accuracy,
    threshold,
    edgeId,
    timeout,
    requester,
    metadata,
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  
  await storeApprovalRequest(approvalRequest);
  
  // 2. 发布到Bridge服务（用于通知前端）
  try {
    await axios.post(`${CONFIG.bridge.baseUrl}/v1/approval/pending`, approvalRequest);
  } catch (error) {
    logger.warn('通知Bridge服务失败，但审批请求已存储', { requestId, error: error.message });
  }
  
  logger.info('审批请求已发送', { requestId });
  
  return { success: true, requestId };
}

/**
 * 发送提醒通知
 */
async function sendReminder(params) {
  const { requestId, type, modelId, message, channels } = params;
  
  logger.info('发送提醒', { requestId, channels });
  
  // 调用通知服务
  const NotificationService = require('./notificationService');
  const notificationService = new NotificationService();
  
  await notificationService.send({
    channels: channels || ['email'],
    subject: `审批提醒 - ${getTypeLabel(type)}`,
    message,
    data: {
      requestId,
      type,
      modelId,
      action: 'reminder'
    }
  });
  
  // 更新审批请求状态
  await updateApprovalRequest(requestId, {
    lastReminder: new Date().toISOString(),
    reminderCount: { $inc: 1 }
  });
  
  return { success: true };
}

/**
 * 发送紧急提醒
 */
async function sendUrgentReminder(params) {
  const { requestId, type, modelId, message, channels } = params;
  
  logger.info('发送紧急提醒', { requestId, channels });
  
  const NotificationService = require('./notificationService');
  const notificationService = new NotificationService();
  
  await notificationService.send({
    channels: channels || ['email', 'sms', 'dingtalk'],
    subject: `⚠️ 紧急审批提醒 - ${getTypeLabel(type)}`,
    message,
    priority: 'high',
    data: {
      requestId,
      type,
      modelId,
      action: 'urgent-reminder'
    }
  });
  
  await updateApprovalRequest(requestId, {
    lastUrgentReminder: new Date().toISOString(),
    urgentReminderCount: { $inc: 1 }
  });
  
  return { success: true };
}

/**
 * 升级审批（通知上级）
 */
async function escalateApproval(params) {
  const { requestId, type, modelId, escalateTo, message } = params;
  
  logger.info('升级审批', { requestId, escalateTo });
  
  const NotificationService = require('./notificationService');
  const notificationService = new NotificationService();
  
  // 获取上级领导列表（从配置或数据库）
  const supervisors = await getSupervisors(escalateTo);
  
  await notificationService.send({
    channels: ['email', 'sms', 'dingtalk'],
    recipients: supervisors,
    subject: `🔴 审批已升级 - ${getTypeLabel(type)}`,
    message,
    priority: 'critical',
    data: {
      requestId,
      type,
      modelId,
      action: 'escalated',
      escalateTo
    }
  });
  
  await updateApprovalRequest(requestId, {
    escalated: true,
    escalatedAt: new Date().toISOString(),
    escalateTo
  });
  
  return { success: true };
}

/**
 * 记录自动决策
 */
async function logAutoDecision(params) {
  const { requestId, decision, reason, level } = params;
  
  logger.info('自动决策', { requestId, decision, reason });
  
  await updateApprovalRequest(requestId, {
    autoDecided: true,
    autoDecision: decision,
    autoDecisionReason: reason,
    autoDecisionAt: new Date().toISOString(),
    autoDecisionLevel: level
  });
  
  // 发送通知
  const NotificationService = require('./notificationService');
  const notificationService = new NotificationService();
  
  await notificationService.send({
    channels: ['email'],
    subject: `系统自动决策 - ${decision === 'approve' ? '通过' : '拒绝'}`,
    message: `审批请求 ${requestId} 因超时已自动${decision === 'approve' ? '通过' : '拒绝'}。\n原因: ${reason}`,
    data: {
      requestId,
      action: 'auto-decision',
      decision,
      reason
    }
  });
  
  return { success: true };
}

/**
 * 通知Argo工作流
 */
async function notifyArgo(params) {
  const { action, modelId, epoch, reason, requestId } = params;
  
  logger.info('通知Argo', { action, modelId, epoch });
  
  try {
    // 通过Argo API或MQTT通知
    // 方式1: 直接调用Argo API
    if (action === 'continue-training') {
      // 继续训练：提交新的工作流
      const workflow = {
        apiVersion: 'argoproj.io/v1alpha1',
        kind: 'Workflow',
        metadata: {
          generateName: `training-${modelId}-epoch-${epoch}-`,
          labels: {
            'approval-request-id': requestId,
            'model-id': modelId
          }
        },
        spec: {
          workflowTemplateRef: {
            name: 'model-training-template'
          },
          arguments: {
            parameters: [
              { name: 'model-id', value: modelId },
              { name: 'epoch', value: String(epoch) }
            ]
          }
        }
      };
      
      await axios.post(
        `${CONFIG.argo.baseUrl}/api/v1/workflows/${CONFIG.argo.namespace}`,
        workflow
      );
      
    } else if (action === 'stop-training') {
      // 停止训练：终止当前工作流
      await axios.put(
        `${CONFIG.argo.baseUrl}/api/v1/workflows/${CONFIG.argo.namespace}/${modelId}/terminate`
      );
    }
    
    // 方式2: 通过Bridge服务转发（推荐）
    await axios.post(`${CONFIG.bridge.baseUrl}/v1/argo/action`, {
      action,
      modelId,
      epoch,
      reason,
      requestId,
      timestamp: new Date().toISOString()
    });
    
    logger.info('Argo通知成功', { action, modelId });
    
    return { success: true };
    
  } catch (error) {
    logger.error('通知Argo失败', { action, modelId, error: error.message });
    throw error;
  }
}

/**
 * 通知eKuiper规则
 */
async function notifyEKuiper(params) {
  const { action, modelId, edgeId, reason, requestId } = params;
  
  logger.info('通知eKuiper', { action, modelId, edgeId });
  
  try {
    // 通过Bridge服务转发到边缘
    await axios.post(`${CONFIG.bridge.baseUrl}/v1/ekuiper/action`, {
      action,
      modelId,
      edgeId,
      reason,
      requestId,
      timestamp: new Date().toISOString()
    });
    
    logger.info('eKuiper通知成功', { action, modelId, edgeId });
    
    return { success: true };
    
  } catch (error) {
    logger.error('通知eKuiper失败', { action, modelId, error: error.message });
    throw error;
  }
}

/**
 * 存储审批结果
 */
async function storeApprovalResult(params) {
  const { requestId, status, result, history, duration } = params;
  
  logger.info('存储审批结果', { requestId, status });
  
  const approvalResult = {
    requestId,
    status,
    result,
    history,
    duration,
    completedAt: new Date().toISOString()
  };
  
  // 存储
  const filePath = path.join(CONFIG.storage.path, `${requestId}.json`);
  
  // 确保目录存在
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  // 读取现有数据并更新
  let existingData = {};
  if (fs.existsSync(filePath)) {
    existingData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  
  const finalData = {
    ...existingData,
    ...approvalResult
  };
  
  fs.writeFileSync(filePath, JSON.stringify(finalData, null, 2));
  
  logger.info('审批结果已存储', { requestId, filePath });
  
  return { success: true, filePath };
}

// ===== 辅助函数 =====

/**
 * 存储审批请求
 */
async function storeApprovalRequest(request) {
  const filePath = path.join(CONFIG.storage.path, `${request.requestId}.json`);
  
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  fs.writeFileSync(filePath, JSON.stringify(request, null, 2));
}

/**
 * 更新审批请求
 */
async function updateApprovalRequest(requestId, updates) {
  const filePath = path.join(CONFIG.storage.path, `${requestId}.json`);
  
  if (!fs.existsSync(filePath)) {
    logger.warn('审批请求不存在', { requestId });
    return;
  }
  
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  
  // 处理递增操作
  for (const [key, value] of Object.entries(updates)) {
    if (value && value.$inc) {
      data[key] = (data[key] || 0) + value.$inc;
    } else {
      data[key] = value;
    }
  }
  
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

/**
 * 获取上级领导列表
 */
async function getSupervisors(escalateTo) {
  // 从配置或数据库获取
  // 这里返回示例数据
  const supervisorConfig = {
    'supervisor': ['supervisor@example.com'],
    'manager': ['manager@example.com'],
    'director': ['director@example.com']
  };
  
  return supervisorConfig[escalateTo] || supervisorConfig['supervisor'];
}

/**
 * 获取审批类型标签
 */
function getTypeLabel(type) {
  const labels = {
    'checkpoint-approval': '训练检查点审批',
    'deploy-approval': '模型下发审批',
    'update-approval': '边侧模型更新审批'
  };
  
  return labels[type] || type;
}

// 导出Activities
module.exports = {
  sendApprovalRequest,
  sendReminder,
  sendUrgentReminder,
  escalateApproval,
  logAutoDecision,
  notifyArgo,
  notifyEKuiper,
  storeApprovalResult
};