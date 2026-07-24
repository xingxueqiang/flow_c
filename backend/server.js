const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { v4: uuidv4 } = require('uuid');

const WorkflowCompiler = require('./services/workflowCompiler');
const workflowTestRunner = require('./services/workflowTestRunner');
const ServiceRegistry = require('./services/serviceHub');
const EkuiperManager = require('./services/ekuiperManager');
const { EdgeAgent } = require('./services/edgeAgent');
const { ModelManager } = require('./services/modelManager');

const { authenticate, generateToken, authorize } = require('./middleware/auth');
const { workflowRateLimiter, edgeRateLimiter, authRateLimiter } = require('./middleware/rateLimit');
const { auditMiddleware, logWorkflowPublish, logEdgeRuleDeploy } = require('./middleware/audit');

const app = express();
const PORT = process.env.PORT || 8080;
const uiResultsStore = [];
const MAX_UI_RESULTS = 50;

app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(auditMiddleware);

const workflowCompiler = new WorkflowCompiler();
const serviceRegistry = new ServiceRegistry();
const ekuiperManager = new EkuiperManager();

const edgeAgent = new EdgeAgent({
  minioEndpoint: 'localhost',
  minioPort: 9000,
  minioSSL: false,
  minioAccessKey: 'admin',
  minioSecretKey: 'password',
  modelCacheDir: './cache/models',
  ruleCacheDir: './cache/rules',
  watchInterval: 30000,
  k8sApiUrl: 'http://localhost:8001',
  namespace: 'flow-c',
  nodeName: 'edge-node-01'
});

const modelManager = new ModelManager({
  tritonUrl: 'http://localhost:8000',
  minioEndpoint: 'localhost',
  minioPort: 9000,
  minioSSL: false,
  minioAccessKey: 'admin',
  minioSecretKey: 'password',
  modelRepository: 'algo-models'
});

app.post('/v1/auth/login', authRateLimiter, (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (username === 'admin' && password === 'password') {
      const token = generateToken('user-001', 'tenant-001', ['admin', 'workflow', 'edge']);
      res.status(200).json({ success: true, token });
    } else {
      res.status(401).json({ success: false, error: 'Invalid credentials' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/workflows/publish', authenticate, workflowRateLimiter, async (req, res) => {
  try {
    const { nodes, edges, targetFormat = 'argo' } = req.body;
    
    if (!nodes || !edges) {
      return res.status(400).json({ error: 'nodes and edges are required' });
    }

    const result = workflowCompiler.compile(nodes, edges, targetFormat);
    
    const workflowId = uuidv4();
    
    logWorkflowPublish(workflowId, req.user.userId, req.user.tenantId, targetFormat);

    const response = {
      workflowId,
      format: targetFormat,
      compiledOutput: result,
      metadata: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        compiledAt: new Date().toISOString(),
        tenantId: req.user.tenantId
      }
    };

    res.status(201).json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/v1/workflows/compile', authenticate, workflowRateLimiter, async (req, res) => {
  try {
    const { nodes, edges, targetFormat } = req.body;
    
    if (!nodes || !edges || !targetFormat) {
      return res.status(400).json({ error: 'nodes, edges, and targetFormat are required' });
    }

    const result = workflowCompiler.compile(nodes, edges, targetFormat);
    
    res.status(200).json({
      success: true,
      format: targetFormat,
      output: result
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 智能混合编译 - 自动选择执行引擎
app.post('/v1/workflows/compile-hybrid', authenticate, workflowRateLimiter, async (req, res) => {
  try {
    const { nodes, edges } = req.body;
    
    if (!nodes || !edges) {
      return res.status(400).json({ error: 'nodes and edges are required' });
    }

    const result = workflowCompiler.compileHybrid(nodes, edges);
    
    res.status(200).json({
      success: true,
      type: 'hybrid',
      analysis: result.analysis,
      deployments: result.deployments
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ===== 审批API端点 =====

// 创建审批请求
app.post('/v1/approval/create', authenticate, async (req, res) => {
  try {
    const { type, modelId, epoch, accuracy, threshold, edgeId, timeout, defaultAction, requester, metadata } = req.body;
    
    if (!type || !modelId) {
      return res.status(400).json({ error: 'type and modelId are required' });
    }

    const requestId = `approval-${modelId}-${type}-${Date.now()}`;
    
    // 存储审批请求
    const approvalRequest = {
      requestId,
      type,
      modelId,
      epoch,
      accuracy,
      threshold,
      edgeId,
      timeout: timeout || '7d',
      defaultAction: defaultAction || 'reject',
      requester: requester || req.user?.username || 'system',
      metadata,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    
    // 调用审批Activity发送请求
    const approvalActivities = require('./activities/approvalActivities');
    await approvalActivities.sendApprovalRequest(approvalRequest);
    
    res.status(200).json({
      success: true,
      requestId,
      message: '审批请求已创建'
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取待审批列表
app.get('/v1/approval/pending', authenticate, async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    
    const approvalDir = './data/approvals';
    
    if (!fs.existsSync(approvalDir)) {
      return res.status(200).json({ success: true, pending: [] });
    }
    
    const files = fs.readdirSync(approvalDir);
    const pendingList = [];
    
    for (const file of files) {
      const filePath = path.join(approvalDir, file);
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      
      if (data.status === 'pending') {
        pendingList.push(data);
      }
    }
    
    res.status(200).json({
      success: true,
      pending: pendingList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取审批详情
app.get('/v1/approval/:requestId', authenticate, async (req, res) => {
  try {
    const { requestId } = req.params;
    const fs = require('fs');
    const path = require('path');
    
    const filePath = path.join('./data/approvals', `${requestId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '审批请求不存在' });
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    res.status(200).json({
      success: true,
      approval: data
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 审批通过
app.post('/v1/approval/:requestId/approve', authenticate, async (req, res) => {
  try {
    const { requestId } = req.params;
    const { comment } = req.body;
    const username = req.user?.username || 'unknown';
    
    // 更新审批状态
    const fs = require('fs');
    const path = require('path');
    
    const filePath = path.join('./data/approvals', `${requestId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '审批请求不存在' });
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    if (data.status !== 'pending') {
      return res.status(400).json({ success: false, error: '审批请求已处理' });
    }
    
    data.status = 'approved';
    data.approvedAt = new Date().toISOString();
    data.approvedBy = username;
    data.approvalComment = comment;
    
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    
    // 执行审批结果
    const approvalActivities = require('./activities/approvalActivities');
    await approvalActivities.notifyArgo({
      action: data.type === 'checkpoint-approval' ? 'continue-training' : 'deploy-model',
      modelId: data.modelId,
      epoch: data.epoch ? data.epoch + 1 : undefined,
      edgeId: data.edgeId,
      requestId
    });
    
    res.status(200).json({
      success: true,
      message: '审批已通过'
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 审批拒绝
app.post('/v1/approval/:requestId/reject', authenticate, async (req, res) => {
  try {
    const { requestId } = req.params;
    const { reason } = req.body;
    const username = req.user?.username || 'unknown';
    
    const fs = require('fs');
    const path = require('path');
    
    const filePath = path.join('./data/approvals', `${requestId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '审批请求不存在' });
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    if (data.status !== 'pending') {
      return res.status(400).json({ success: false, error: '审批请求已处理' });
    }
    
    data.status = 'rejected';
    data.rejectedAt = new Date().toISOString();
    data.rejectedBy = username;
    data.rejectReason = reason;
    
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    
    // 执行拒绝操作
    const approvalActivities = require('./activities/approvalActivities');
    await approvalActivities.notifyArgo({
      action: 'stop-training',
      modelId: data.modelId,
      reason,
      requestId
    });
    
    res.status(200).json({
      success: true,
      message: '审批已拒绝'
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 延长审批等待时间
app.post('/v1/approval/:requestId/extend', authenticate, async (req, res) => {
  try {
    const { requestId } = req.params;
    const { duration } = req.body;
    
    const fs = require('fs');
    const path = require('path');
    
    const filePath = path.join('./data/approvals', `${requestId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '审批请求不存在' });
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    data.extendedTimeout = duration;
    data.extensions = data.extensions || [];
    data.extensions.push({
      at: new Date().toISOString(),
      duration
    });
    
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    
    res.status(200).json({
      success: true,
      message: `审批等待时间已延长至 ${duration}`
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取审批历史
app.get('/v1/approval/history', authenticate, async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    
    const approvalDir = './data/approvals';
    
    if (!fs.existsSync(approvalDir)) {
      return res.status(200).json({ success: true, history: [] });
    }
    
    const files = fs.readdirSync(approvalDir);
    const historyList = [];
    
    for (const file of files) {
      const filePath = path.join(approvalDir, file);
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      
      if (data.status !== 'pending') {
        historyList.push(data);
      }
    }
    
    res.status(200).json({
      success: true,
      history: historyList.sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt))
    });
    
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/workflows/test-run', authenticate, workflowRateLimiter, async (req, res) => {
  try {
    const { nodes, edges, workflowName } = req.body;

    if (!nodes || !edges) {
      return res.status(400).json({ success: false, error: 'nodes and edges are required' });
    }

    const result = await workflowTestRunner.run({ nodes, edges, workflowName });

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/workflows/validate', authenticate, async (req, res) => {
  try {
    const { nodes, edges } = req.body;
    
    if (!nodes || !edges) {
      return res.status(400).json({ error: 'nodes and edges are required' });
    }

    const validation = validateWorkflow(nodes, edges);
    res.status(200).json(validation);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function validateWorkflow(nodes, edges) {
  const errors = [];
  const warnings = [];
  
  const startNodes = nodes.filter(n => n.data?.nodeType === 'start');
  const endNodes = nodes.filter(n => n.data?.nodeType === 'end');
  
  if (startNodes.length === 0) {
    errors.push('No start node found');
  }
  if (startNodes.length > 1) {
    errors.push('Multiple start nodes found');
  }
  if (endNodes.length === 0) {
    warnings.push('No end node found');
  }
  
  const hasCycle = detectCycle(nodes, edges);
  if (hasCycle) {
    errors.push('Workflow contains cycles');
  }
  
  const orphanNodes = findOrphanNodes(nodes, edges);
  if (orphanNodes.length > 0) {
    warnings.push(`Orphan nodes found: ${orphanNodes.join(', ')}`);
  }
  
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    nodeCount: nodes.length,
    edgeCount: edges.length
  };
}

function detectCycle(nodes, edges) {
  const graph = new Map();
  nodes.forEach(node => graph.set(node.id, []));
  edges.forEach(edge => {
    if (graph.has(edge.source)) {
      graph.get(edge.source).push(edge.target);
    }
  });

  const visited = new Set();
  const recStack = new Set();

  const hasCycleDFS = (nodeId) => {
    if (!visited.has(nodeId)) {
      visited.add(nodeId);
      recStack.add(nodeId);
      
      const neighbors = graph.get(nodeId) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor) && hasCycleDFS(neighbor)) {
          return true;
        } else if (recStack.has(neighbor)) {
          return true;
        }
      }
    }
    recStack.delete(nodeId);
    return false;
  };

  for (const node of nodes) {
    if (hasCycleDFS(node.id)) {
      return true;
    }
  }
  return false;
}

function findOrphanNodes(nodes, edges) {
  const connectedNodes = new Set();
  edges.forEach(edge => {
    connectedNodes.add(edge.source);
    connectedNodes.add(edge.target);
  });
  
  return nodes
    .filter(n => !connectedNodes.has(n.id) && n.data?.nodeType !== 'start')
    .map(n => n.data?.label || n.id);
}

app.post('/v1/services/register', authenticate, authorize(['admin']), (req, res) => {
  try {
    const service = {
      id: uuidv4(),
      tenantId: req.user.tenantId,
      ...req.body
    };
    
    const result = serviceRegistry.registerService(service);
    res.status(result.success ? 201 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/services/:serviceId', authenticate, authorize(['admin']), (req, res) => {
  try {
    const { serviceId } = req.params;
    const result = serviceRegistry.unregisterService(serviceId);
    res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/services', authenticate, (req, res) => {
  try {
    const services = serviceRegistry.getAllServices();
    const tenantServices = services.filter(s => s.tenantId === req.user.tenantId);
    res.status(200).json({ success: true, services: tenantServices });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/services/:serviceId', authenticate, (req, res) => {
  try {
    const { serviceId } = req.params;
    const service = serviceRegistry.getService(serviceId);
    
    if (service && service.tenantId === req.user.tenantId) {
      res.status(200).json({ success: true, service });
    } else {
      res.status(404).json({ success: false, error: 'Service not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/services/health', authenticate, (req, res) => {
  try {
    const health = serviceRegistry.getServiceHealth();
    res.status(200).json({ success: true, health });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/nodes', authenticate, edgeRateLimiter, async (req, res) => {
  try {
    const node = {
      nodeId: uuidv4(),
      tenantId: req.user.tenantId,
      ...req.body
    };
    
    const result = await ekuiperManager.registerEdgeNode(node);
    res.status(result.success ? 201 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/nodes', authenticate, async (req, res) => {
  try {
    const allNodes = await ekuiperManager.getAllEdgeNodes();
    const tenantNodes = allNodes.filter(n => n.tenantId === req.user.tenantId);
    res.status(200).json({ success: true, nodes: tenantNodes });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/nodes/:nodeId', authenticate, async (req, res) => {
  try {
    const { nodeId } = req.params;
    const node = await ekuiperManager.getEdgeNode(nodeId);
    
    if (node && node.tenantId === req.user.tenantId) {
      res.status(200).json({ success: true, node });
    } else {
      res.status(404).json({ success: false, error: 'Node not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/edge/nodes/:nodeId', authenticate, async (req, res) => {
  try {
    const { nodeId } = req.params;
    const node = await ekuiperManager.getEdgeNode(nodeId);
    
    if (!node || node.tenantId !== req.user.tenantId) {
      return res.status(404).json({ success: false, error: 'Node not found' });
    }
    
    const result = await ekuiperManager.unregisterEdgeNode(nodeId);
    res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/rules', authenticate, edgeRateLimiter, async (req, res) => {
  try {
    const rule = {
      ruleId: uuidv4(),
      tenantId: req.user.tenantId,
      ...req.body
    };
    
    const result = await ekuiperManager.createRule(rule);
    res.status(result.success ? 201 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/rules', authenticate, async (req, res) => {
  try {
    const allRules = await ekuiperManager.getAllRules();
    const tenantRules = allRules.filter(r => r.tenantId === req.user.tenantId);
    res.status(200).json({ success: true, rules: tenantRules });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/rules/:ruleId', authenticate, async (req, res) => {
  try {
    const { ruleId } = req.params;
    const rule = await ekuiperManager.getRule(ruleId);
    
    if (rule && rule.tenantId === req.user.tenantId) {
      res.status(200).json({ success: true, rule });
    } else {
      res.status(404).json({ success: false, error: 'Rule not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/v1/edge/rules/:ruleId', authenticate, async (req, res) => {
  try {
    const { ruleId } = req.params;
    const rule = await ekuiperManager.getRule(ruleId);
    
    if (!rule || rule.tenantId !== req.user.tenantId) {
      return res.status(404).json({ success: false, error: 'Rule not found' });
    }
    
    const result = await ekuiperManager.updateRule(ruleId, req.body);
    res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/edge/rules/:ruleId', authenticate, async (req, res) => {
  try {
    const { ruleId } = req.params;
    const rule = await ekuiperManager.getRule(ruleId);
    
    if (!rule || rule.tenantId !== req.user.tenantId) {
      return res.status(404).json({ success: false, error: 'Rule not found' });
    }
    
    const result = await ekuiperManager.deleteRule(ruleId);
    res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/rules/:ruleId/deploy', authenticate, async (req, res) => {
  try {
    const { ruleId } = req.params;
    const { targets } = req.body;
    
    const rule = await ekuiperManager.getRule(ruleId);
    if (!rule || rule.tenantId !== req.user.tenantId) {
      return res.status(404).json({ success: false, error: 'Rule not found' });
    }
    
    const result = await ekuiperManager.deployRuleToNodes(ruleId, targets);
    logEdgeRuleDeploy(ruleId, targets, req.user.userId);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/nodes/:nodeId/sync', authenticate, async (req, res) => {
  try {
    const { nodeId } = req.params;
    const node = await ekuiperManager.getEdgeNode(nodeId);
    
    if (!node || node.tenantId !== req.user.tenantId) {
      return res.status(404).json({ success: false, error: 'Node not found' });
    }
    
    const result = await ekuiperManager.syncRulesToNode(nodeId);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/agent/start', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    await edgeAgent.start();
    res.status(200).json({ success: true, message: 'Edge Agent started successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/agent/stop', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    edgeAgent.stop();
    res.status(200).json({ success: true, message: 'Edge Agent stopped successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/agent/status', authenticate, async (req, res) => {
  try {
    const status = edgeAgent.getStatus();
    res.status(200).json({ success: true, status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/agent/models', authenticate, async (req, res) => {
  try {
    const models = edgeAgent.getModelCacheInfo();
    res.status(200).json({ success: true, models });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/edge/agent/models/:modelKey', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelKey } = req.params;
    edgeAgent.clearModelCache(modelKey);
    res.status(200).json({ success: true, message: `Model ${modelKey} removed from cache` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/edge/agent/models', authenticate, authorize(['admin']), async (req, res) => {
  try {
    edgeAgent.clearModelCache();
    res.status(200).json({ success: true, message: 'All models removed from cache' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/agent/sync', authenticate, async (req, res) => {
  try {
    await edgeAgent.syncRuleGroups();
    res.status(200).json({ success: true, message: 'Rule groups synced successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/agent/cache', authenticate, async (req, res) => {
  try {
    const { ruleName, data } = req.body;
    if (!ruleName || !data) {
      return res.status(400).json({ success: false, error: 'ruleName and data are required' });
    }
    edgeAgent.cacheData(ruleName, data);
    res.status(200).json({ success: true, message: 'Data cached successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/edge/agent/batch-upload', authenticate, async (req, res) => {
  try {
    const result = await edgeAgent.batchUploadCachedData();
    res.status(result.success ? 200 : 206).json({ 
      success: result.success, 
      message: `Batch upload completed: ${result.count} success, ${result.failed || 0} failed`,
      count: result.count,
      failed: result.failed || 0
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/edge/agent/cache-stats', authenticate, async (req, res) => {
  try {
    const stats = await edgeAgent.getCachedDataStats();
    res.status(200).json({ success: true, stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/edge/agent/data-cache', authenticate, authorize(['admin']), async (req, res) => {
  try {
    edgeAgent.clearDataCache();
    res.status(200).json({ success: true, message: 'Data cache cleared successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/models', authenticate, async (req, res) => {
  try {
    const models = await modelManager.listModels();
    res.status(200).json({ success: true, models });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/models/:modelName/status', authenticate, async (req, res) => {
  try {
    const { modelName } = req.params;
    const status = await modelManager.getModelStatus(modelName);
    if (status) {
      res.status(200).json({ success: true, status });
    } else {
      res.status(404).json({ success: false, error: 'Model not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/load', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const { version, config } = req.body;
    const result = await modelManager.loadModel(modelName, version, config);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/unload', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const result = await modelManager.unloadModel(modelName);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/deploy/bluegreen', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const { version, options } = req.body;
    const result = await modelManager.deployModelBlueGreen(modelName, version, options);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/rollback', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const result = await modelManager.rollbackModel(modelName);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/deploy/canary', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const { version, percent = 10, options } = req.body;
    const result = await modelManager.deployCanary(modelName, version, percent, options);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/v1/models/:modelName/canary/weight', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const { percent } = req.body;
    const result = await modelManager.updateCanaryWeight(modelName, percent);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/v1/models/:modelName/canary/promote', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { modelName } = req.params;
    const result = await modelManager.promoteCanary(modelName);
    res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/models/:modelName/deployment', authenticate, async (req, res) => {
  try {
    const { modelName } = req.params;
    const status = await modelManager.getDeploymentStatus(modelName);
    res.status(200).json({ success: true, status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/deployments', authenticate, async (req, res) => {
  try {
    const deployments = await modelManager.getAllDeployments();
    res.status(200).json({ success: true, deployments });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/v1/models/health', authenticate, async (req, res) => {
  try {
    const health = await modelManager.healthCheck();
    res.status(200).json({ success: true, health });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== 文件上传API ====================
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// 配置上传目录
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// 配置multer存储
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const fileType = req.params.type || 'general';
    const destPath = path.join(UPLOAD_DIR, fileType);
    if (!fs.existsSync(destPath)) {
      fs.mkdirSync(destPath, { recursive: true });
    }
    cb(null, destPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
    cb(null, `${baseName}-${uniqueSuffix}${ext}`);
  }
});

// 文件过滤器
const fileFilter = (req, file, cb) => {
  const allowedTypes = {
    'image': ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp'],
    'video': ['video/mp4', 'video/mpeg', 'video/quicktime', 'video/x-msvideo'],
    'data': ['application/json', 'text/csv', 'application/vnd.ms-excel', 'application/octet-stream'],
    'model': ['application/octet-stream', 'application/x-hdf', 'application/x-onnx']
  };

  const uploadType = req.params.type || 'general';
  
  if (uploadType === 'general') {
    cb(null, true);
    return;
  }

  const allowed = allowedTypes[uploadType] || [];
  if (allowed.includes(file.mimetype) || uploadType === 'general') {
    cb(null, true);
  } else {
    cb(new Error(`不支持的文件类型: ${file.mimetype}，支持的类型: ${allowed.join(', ')}`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 100 * 1024 * 1024 // 默认100MB
  }
});

// 单文件上传
app.post('/v1/upload/:type?', authenticate, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '没有上传文件' });
    }

    const uploadType = req.params.type || 'general';
    const relativePath = path.relative(UPLOAD_DIR, req.file.path);
    const fileUrl = `/v1/files/${uploadType}/${req.file.filename}`;

    // 如果配置了MinIO，上传到对象存储
    let minioPath = null;
    if (process.env.MINIO_ENDPOINT && process.env.MINIO_ENABLED === 'true') {
      try {
        const minio = require('minio');
        const minioClient = new minio.Client({
          endPoint: process.env.MINIO_ENDPOINT,
          port: parseInt(process.env.MINIO_PORT) || 9000,
          useSSL: process.env.MINIO_SSL === 'true',
          accessKey: process.env.MINIO_ACCESS_KEY,
          secretKey: process.env.MINIO_SECRET_KEY
        });

        const bucket = process.env.MINIO_BUCKET || 'flow-c-uploads';
        const objectName = `${uploadType}/${req.file.filename}`;
        
        await minioClient.fPutObject(bucket, objectName, req.file.path, {
          'Content-Type': req.file.mimetype
        });
        
        minioPath = `${bucket}/${objectName}`;
        
        // 删除本地临时文件
        fs.unlinkSync(req.file.path);
      } catch (minioError) {
        console.error('MinIO上传失败:', minioError.message);
        // MinIO失败时保留本地文件
      }
    }

    res.status(201).json({
      success: true,
      file: {
        filename: req.file.filename,
        originalName: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        path: minioPath || relativePath,
        url: minioPath ? `minio://${minioPath}` : fileUrl,
        uploadType,
        uploadedAt: new Date().toISOString(),
        uploadedBy: req.user?.userId || 'anonymous'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 多文件上传
app.post('/v1/upload/:type?/batch', authenticate, upload.array('files', 20), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, error: '没有上传文件' });
    }

    const uploadType = req.params.type || 'general';
    const files = req.files.map(file => ({
      filename: file.filename,
      originalName: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      path: path.relative(UPLOAD_DIR, file.path),
      url: `/v1/files/${uploadType}/${file.filename}`
    }));

    res.status(201).json({
      success: true,
      files,
      count: files.length,
      uploadType,
      uploadedAt: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Base64图片上传（适用于前端直接传递）
app.post('/v1/upload/base64', authenticate, async (req, res) => {
  try {
    const { data, filename, type = 'image/png' } = req.body;

    if (!data) {
      return res.status(400).json({ success: false, error: '缺少base64数据' });
    }

    // 解析base64数据
    const matches = data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let buffer, mimeType;

    if (matches) {
      mimeType = matches[1];
      buffer = Buffer.from(matches[2], 'base64');
    } else {
      mimeType = type;
      buffer = Buffer.from(data, 'base64');
    }

    // 生成文件名
    const ext = mimeType.split('/')[1] || 'bin';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
    const finalFilename = filename ? `${filename}-${uniqueSuffix}.${ext}` : `upload-${uniqueSuffix}.${ext}`;

    // 保存文件
    const destPath = path.join(UPLOAD_DIR, 'image');
    if (!fs.existsSync(destPath)) {
      fs.mkdirSync(destPath, { recursive: true });
    }
    const filePath = path.join(destPath, finalFilename);
    fs.writeFileSync(filePath, buffer);

    res.status(201).json({
      success: true,
      file: {
        filename: finalFilename,
        mimetype: mimeType,
        size: buffer.length,
        path: `image/${finalFilename}`,
        url: `/v1/files/image/${finalFilename}`,
        uploadType: 'image',
        uploadedAt: new Date().toISOString()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取文件
app.get('/v1/files/:type/:filename', (req, res) => {
  try {
    const { type, filename } = req.params;
    const filePath = path.join(UPLOAD_DIR, type, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '文件不存在' });
    }

    res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除文件
app.delete('/v1/files/:type/:filename', authenticate, (req, res) => {
  try {
    const { type, filename } = req.params;
    const filePath = path.join(UPLOAD_DIR, type, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: '文件不存在' });
    }

    fs.unlinkSync(filePath);
    res.status(200).json({ success: true, message: '文件已删除' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 列出上传的文件
app.get('/v1/files', authenticate, (req, res) => {
  try {
    const { type } = req.query;
    const files = [];

    const listDir = (dir, prefix = '') => {
      if (!fs.existsSync(dir)) return;
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        if (item.isDirectory()) {
          listDir(fullPath, `${prefix}${item.name}/`);
        } else {
          const stat = fs.statSync(fullPath);
          files.push({
            name: item.name,
            path: `${prefix}${item.name}`,
            size: stat.size,
            uploadedAt: stat.mtime
          });
        }
      }
    };

    if (type) {
      listDir(path.join(UPLOAD_DIR, type), `${type}/`);
    } else {
      listDir(UPLOAD_DIR);
    }

    res.status(200).json({ success: true, files, count: files.length });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ===== 自定义算子管理API =====
const customNodeService = require('./services/customNodeService');

// 获取所有自定义算子
app.get('/v1/custom-nodes', authenticate, async (req, res) => {
  try {
    const nodes = await customNodeService.listCustomNodes();
    res.status(200).json({ success: true, nodes });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取单个自定义算子
app.get('/v1/custom-nodes/:nodeId', authenticate, async (req, res) => {
  try {
    const node = await customNodeService.getCustomNode(req.params.nodeId);
    if (!node) {
      return res.status(404).json({ success: false, error: '节点不存在' });
    }
    res.status(200).json({ success: true, node });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 创建/保存自定义算子
app.post('/v1/custom-nodes', authenticate, async (req, res) => {
  try {
    const node = await customNodeService.saveCustomNode(req.body);
    res.status(200).json({ success: true, node, message: '保存成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新自定义算子
app.put('/v1/custom-nodes/:nodeId', authenticate, async (req, res) => {
  try {
    const existingNode = await customNodeService.getCustomNode(req.params.nodeId);
    if (!existingNode) {
      return res.status(404).json({ success: false, error: '节点不存在' });
    }
    const node = await customNodeService.saveCustomNode({
      ...existingNode,
      ...req.body,
      id: req.params.nodeId,
    });
    res.status(200).json({ success: true, node, message: '更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除自定义算子
app.delete('/v1/custom-nodes/:nodeId', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const success = await customNodeService.deleteCustomNode(req.params.nodeId);
    if (!success) {
      return res.status(404).json({ success: false, error: '节点不存在' });
    }
    res.status(200).json({ success: true, message: '删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 构建Docker镜像
app.post('/v1/custom-nodes/:nodeId/build', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    // 更新状态为building
    const node = await customNodeService.getCustomNode(req.params.nodeId);
    if (!node) {
      return res.status(404).json({ success: false, error: '节点不存在' });
    }
    
    node.status = 'building';
    await customNodeService.saveCustomNode(node);
    
    // 执行构建（异步）
    const result = await customNodeService.buildDockerImage(req.params.nodeId);
    res.status(200).json({ 
      success: true, 
      message: '镜像构建成功',
      image: result.image,
      output: result.output
    });
  } catch (error) {
    // 更新状态为failed
    const node = await customNodeService.getCustomNode(req.params.nodeId);
    if (node) {
      node.status = 'failed';
      node.buildError = error.message;
      await customNodeService.saveCustomNode(node);
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

// 发布自定义算子（使其可在画布中使用）
app.post('/v1/custom-nodes/:nodeId/publish', authenticate, authorize(['admin', 'workflow']), async (req, res) => {
  try {
    const node = await customNodeService.publishNode(req.params.nodeId);
    res.status(200).json({ 
      success: true, 
      node, 
      message: '发布成功，节点已添加到服务注册表'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取算子代码模板
app.get('/v1/custom-nodes/template', authenticate, (req, res) => {
  const { type } = req.query;
  res.status(200).json({
    success: true,
    template: customNodeService.getDefaultCode(`custom-${type || 'node'}`)
  });
});

// ===== 自定义算子管理API结束 =====

// ===== 前端结果预览 API =====
app.get('/v1/ui-results', (req, res) => {
  res.status(200).json({
    success: true,
    results: uiResultsStore
  });
});

app.post('/v1/ui-results', (req, res) => {
  try {
    const entry = {
      id: `ui-result-${Date.now()}`,
      timestamp: new Date().toISOString(),
      ...req.body
    };

    uiResultsStore.unshift(entry);
    if (uiResultsStore.length > MAX_UI_RESULTS) {
      uiResultsStore.length = MAX_UI_RESULTS;
    }

    res.status(201).json({
      success: true,
      result: entry
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/v1/ui-results', (req, res) => {
  uiResultsStore.length = 0;
  res.status(200).json({ success: true, message: 'UI results cleared' });
});

app.get('/v1/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'flow-c-backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    components: {
      workflowCompiler: 'running',
      serviceRegistry: 'running',
      ekuiperManager: 'running',
      edgeAgent: edgeAgent.getStatus().agentStatus,
      modelManager: 'running',
      auth: 'running',
      rateLimit: 'running',
      audit: 'running'
    }
  });
});

app.listen(PORT, () => {
  console.log(`Flow-C Backend Server running on http://localhost:${PORT}`);
  console.log('Available endpoints:');
  console.log('  Auth:');
  console.log('    POST  /v1/auth/login - Login and get token');
  console.log('  Workflows:');
  console.log('    POST  /v1/workflows/publish - Publish workflow');
  console.log('    POST  /v1/workflows/compile - Compile workflow');
  console.log('    POST  /v1/workflows/validate - Validate workflow DAG');
  console.log('  Services:');
  console.log('    POST  /v1/services/register - Register service');
  console.log('    GET   /v1/services - List services');
  console.log('    GET   /v1/services/health - Service health');
  console.log('  Edge:');
  console.log('    POST  /v1/edge/nodes - Register edge node');
  console.log('    GET   /v1/edge/nodes - List edge nodes');
  console.log('    POST  /v1/edge/rules - Create edge rule');
  console.log('    POST  /v1/edge/rules/:id/deploy - Deploy rule');
  console.log('  Edge Agent:');
    console.log('    POST  /v1/edge/agent/start - Start Edge Agent');
    console.log('    POST  /v1/edge/agent/stop - Stop Edge Agent');
    console.log('    GET   /v1/edge/agent/status - Get agent status');
    console.log('    GET   /v1/edge/agent/models - List cached models');
    console.log('    DELETE /v1/edge/agent/models - Clear model cache');
    console.log('    POST  /v1/edge/agent/sync - Sync rule groups');
    console.log('    POST  /v1/edge/agent/cache - Cache data (offline)');
    console.log('    POST  /v1/edge/agent/batch-upload - Batch upload cached data');
    console.log('    GET   /v1/edge/agent/cache-stats - Get cache statistics');
    console.log('    DELETE /v1/edge/agent/data-cache - Clear data cache');
    console.log('  Model Management:');
    console.log('    GET   /v1/models - List models in Triton');
    console.log('    GET   /v1/models/:name/status - Get model status');
    console.log('    POST  /v1/models/:name/load - Load model');
    console.log('    POST  /v1/models/:name/unload - Unload model');
    console.log('    POST  /v1/models/:name/deploy/bluegreen - Blue-green deployment');
    console.log('    POST  /v1/models/:name/rollback - Rollback deployment');
    console.log('    POST  /v1/models/:name/deploy/canary - Canary deployment');
    console.log('    PATCH /v1/models/:name/canary/weight - Update canary weight');
    console.log('    POST  /v1/models/:name/canary/promote - Promote canary');
    console.log('    GET   /v1/deployments - List all deployments');
});

module.exports = app;
