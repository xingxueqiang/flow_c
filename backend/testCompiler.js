const WorkflowCompiler = require('./services/workflowCompiler');

const compiler = new WorkflowCompiler();

const testNodes = [
  {
    id: 'start-1',
    type: 'custom',
    position: { x: 100, y: 100 },
    data: { label: '开始', nodeType: 'start', icon: '🚀' }
  },
  {
    id: 'saga-1',
    type: 'custom',
    position: { x: 250, y: 100 },
    data: { label: '模型发布Saga', nodeType: 'saga', icon: '🔄', compensation: true }
  },
  {
    id: 'data-prep',
    type: 'custom',
    position: { x: 400, y: 100 },
    data: { 
      label: '数据准备', 
      nodeType: 'data', 
      icon: '📊',
      artifacts: [
        { name: 'input-data', type: 'input', bucket: 'argo-artifacts', key: 'dataset/train.csv' },
        { name: 'processed-data', type: 'output', bucket: 'argo-artifacts', key: 'dataset/processed.csv' }
      ]
    }
  },
  {
    id: 'model-train',
    type: 'custom',
    position: { x: 550, y: 100 },
    data: { 
      label: '模型训练', 
      nodeType: 'model', 
      icon: '🤖',
      gpu: 1,
      artifacts: [
        { name: 'processed-data', type: 'input', bucket: 'argo-artifacts', key: 'dataset/processed.csv' },
        { name: 'model-output', type: 'output', bucket: 'algo-models', key: 'models/latest' }
      ]
    }
  },
  {
    id: 'human-approval',
    type: 'custom',
    position: { x: 700, y: 100 },
    data: { label: '人工审批', nodeType: 'humanTask', icon: '👤', assignee: 'admin@example.com', timeout: 86400 }
  },
  {
    id: 'signal-wait',
    type: 'custom',
    position: { x: 850, y: 100 },
    data: { label: '等待部署信号', nodeType: 'signal', icon: '📡', signalName: 'deploy_signal', timeout: 3600 }
  },
  {
    id: 'model-deploy',
    type: 'custom',
    position: { x: 1000, y: 100 },
    data: { label: '模型部署', nodeType: 'task', icon: '📋', taskName: 'deploy-model' }
  },
  {
    id: 'end-1',
    type: 'custom',
    position: { x: 1150, y: 100 },
    data: { label: '结束', nodeType: 'end', icon: '🏁' }
  }
];

const testEdges = [
  { id: 'e1', source: 'start-1', target: 'saga-1', type: 'smoothstep' },
  { id: 'e2', source: 'saga-1', target: 'data-prep', type: 'smoothstep' },
  { id: 'e3', source: 'data-prep', target: 'model-train', type: 'smoothstep' },
  { id: 'e4', source: 'model-train', target: 'human-approval', type: 'smoothstep' },
  { id: 'e5', source: 'human-approval', target: 'signal-wait', sourceHandle: 'approved', type: 'smoothstep', label: '通过' },
  { id: 'e6', source: 'human-approval', target: 'model-train', sourceHandle: 'rejected', type: 'smoothstep', label: '驳回' },
  { id: 'e7', source: 'signal-wait', target: 'model-deploy', type: 'smoothstep' },
  { id: 'e8', source: 'model-deploy', target: 'end-1', type: 'smoothstep' }
];

console.log('=== IR Schema ===');
const schema = compiler.getIRSchema();
console.log(JSON.stringify({ version: schema.version, title: schema.title }, null, 2));

console.log('\n=== Canvas to IR ===');
const ir = compiler.canvasToIR(testNodes, testEdges);
console.log(JSON.stringify(ir, null, 2));

console.log('\n=== IR Validation ===');
const validation = compiler.validateIRStructure(ir);
console.log('Valid:', validation.valid);
if (!validation.valid) {
  console.log('Errors:', validation.errors);
}

console.log('\n=== IR to Argo YAML ===');
try {
  const argoYaml = compiler.compile(testNodes, testEdges, 'argo');
  console.log(argoYaml);
} catch (error) {
  console.error('Compile error:', error.message);
}

console.log('\n=== IR to Temporal Code ===');
try {
  const temporalCode = compiler.compile(testNodes, testEdges, 'temporal');
  console.log(temporalCode.substring(0, 1500) + '...');
} catch (error) {
  console.error('Compile error:', error.message);
}

console.log('\n=== IR to eKuiper Rule ===');
try {
  const ekuiperRule = compiler.compile(testNodes, testEdges, 'ekuiper');
  console.log(ekuiperRule);
} catch (error) {
  console.error('Compile error:', error.message);
}

const edgeTestNodes = [
  {
    id: 'rule-group-1',
    type: 'custom',
    position: { x: 100, y: 100 },
    data: { 
      label: '视频分析规则组', 
      nodeType: 'ruleGroup', 
      icon: '📦',
      name: 'video-analysis-group',
      description: '视频流实时分析规则组',
      nodeSelector: 'edge-node-01',
      replicas: 2
    }
  },
  {
    id: 'rtsp-input',
    type: 'custom',
    position: { x: 150, y: 200 },
    data: { label: 'RTSP视频源', nodeType: 'rtsp', icon: '📹', topic: 'edge/rtsp/stream' }
  },
  {
    id: 'inference-1',
    type: 'custom',
    position: { x: 300, y: 200 },
    data: { label: 'AI推理', nodeType: 'inference', icon: '🤖', modelName: 'yolov5', confidence: 0.8 }
  },
  {
    id: 'filter-1',
    type: 'custom',
    position: { x: 450, y: 200 },
    data: { label: '数据过滤', nodeType: 'filter', icon: '🔍', condition: 'confidence > 0.85' }
  },
  {
    id: 'alert-1',
    type: 'custom',
    position: { x: 600, y: 200 },
    data: { label: 'MQTT告警', nodeType: 'alert', icon: '🚨', outputTopic: 'edge/alert' }
  }
];

const edgeTestEdges = [
  { id: 'e1', source: 'rule-group-1', target: 'rtsp-input', type: 'smoothstep' },
  { id: 'e2', source: 'rtsp-input', target: 'inference-1', type: 'smoothstep' },
  { id: 'e3', source: 'inference-1', target: 'filter-1', type: 'smoothstep' },
  { id: 'e4', source: 'filter-1', target: 'alert-1', type: 'smoothstep' }
];

console.log('\n=== IR to eKuiper RuleGroup CRD ===');
try {
  const ruleGroupCRD = compiler.compile(edgeTestNodes, edgeTestEdges, 'ekuiper');
  console.log(ruleGroupCRD);
} catch (error) {
  console.error('Compile error:', error.message);
}