export const nodeTemplates = {
  start: {
    label: '开始',
    icon: '🚀',
    category: 'cloud',
    defaultProps: {
      description: '工作流起点',
    },
    properties: [
      { key: 'description', label: '描述', type: 'text', default: '工作流起点' },
    ],
  },
  end: {
    label: '结束',
    icon: '🏁',
    category: 'cloud',
    defaultProps: {
      description: '工作流终点',
    },
    properties: [
      { key: 'description', label: '描述', type: 'text', default: '工作流终点' },
    ],
  },
  task: {
    label: '任务',
    icon: '📋',
    category: 'cloud',
    defaultProps: {
      taskName: '',
      timeout: 300,
      retryCount: 3,
    },
    properties: [
      { key: 'taskName', label: '任务名称', type: 'text', default: '' },
      { key: 'timeout', label: '超时时间(秒)', type: 'number', default: 300 },
      { key: 'retryCount', label: '重试次数', type: 'number', default: 3 },
    ],
  },
  condition: {
    label: '条件分支',
    icon: '🔀',
    category: 'cloud',
    defaultProps: {
      condition: '',
      trueBranch: '满足',
      falseBranch: '不满足',
    },
    properties: [
      { key: 'condition', label: '条件表达式', type: 'textarea', default: '' },
      { key: 'trueBranch', label: '满足分支', type: 'text', default: '满足' },
      { key: 'falseBranch', label: '不满足分支', type: 'text', default: '不满足' },
    ],
  },
  data: {
    label: '数据处理',
    icon: '📊',
    category: 'cloud',
    defaultProps: {
      dataSource: '',
      dataFormat: 'json',
    },
    properties: [
      { key: 'dataSource', label: '数据源', type: 'text', default: '' },
      { key: 'dataFormat', label: '数据格式', type: 'select', default: 'json', options: [
        { value: 'json', label: 'JSON' },
        { value: 'csv', label: 'CSV' },
        { value: 'parquet', label: 'Parquet' },
      ]},
    ],
  },
  model: {
    label: '模型训练',
    icon: '🤖',
    category: 'cloud',
    defaultProps: {
      modelName: '',
      modelVersion: '1.0.0',
      batchSize: 32,
      useGPU: false,
    },
    properties: [
      { key: 'modelName', label: '模型名称', type: 'text', default: '' },
      { key: 'modelVersion', label: '模型版本', type: 'text', default: '1.0.0' },
      { key: 'batchSize', label: '批处理大小', type: 'number', default: 32 },
      { key: 'useGPU', label: '使用GPU', type: 'checkbox', default: false },
    ],
  },
  http: {
    label: 'HTTP请求',
    icon: '🌐',
    category: 'cloud',
    defaultProps: {
      url: '',
      method: 'GET',
      headers: {},
    },
    properties: [
      { key: 'url', label: '目标URL', type: 'text', default: '' },
      { key: 'method', label: '请求方法', type: 'select', default: 'GET', options: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
        { value: 'PUT', label: 'PUT' },
        { value: 'DELETE', label: 'DELETE' },
      ]},
    ],
  },
  artifact: {
    label: 'Artifact操作',
    icon: '📦',
    category: 'cloud',
    defaultProps: {
      operation: 'upload',
      bucket: 'argo-artifacts',
      path: '',
    },
    properties: [
      { key: 'operation', label: '操作类型', type: 'select', default: 'upload', options: [
        { value: 'upload', label: '上传' },
        { value: 'download', label: '下载' },
        { value: 'delete', label: '删除' },
      ]},
      { key: 'bucket', label: '存储桶', type: 'text', default: 'argo-artifacts' },
      { key: 'path', label: '文件路径', type: 'text', default: '' },
    ],
  },
  webhook: {
    label: 'Webhook触发',
    icon: '🔔',
    category: 'cloud',
    defaultProps: {
      endpoint: '/trigger',
      method: 'POST',
    },
    properties: [
      { key: 'endpoint', label: '端点路径', type: 'text', default: '/trigger' },
      { key: 'method', label: '请求方法', type: 'select', default: 'POST', options: [
        { value: 'GET', label: 'GET' },
        { value: 'POST', label: 'POST' },
      ]},
    ],
  },
  delay: {
    label: '延时',
    icon: '⏱️',
    category: 'cloud',
    defaultProps: {
      duration: 60,
    },
    properties: [
      { key: 'duration', label: '延时时间(秒)', type: 'number', default: 60 },
    ],
  },
  humanTask: {
    label: '人工审批',
    icon: '👤',
    category: 'cloud',
    defaultProps: {
      assignee: '',
      timeout: 86400,
      notification: true,
    },
    properties: [
      { key: 'assignee', label: '审批人', type: 'text', default: '' },
      { key: 'timeout', label: '超时时间(秒)', type: 'number', default: 86400 },
      { key: 'notification', label: '发送通知', type: 'checkbox', default: true },
    ],
  },
  signal: {
    label: 'Signal等待',
    icon: '📡',
    category: 'cloud',
    defaultProps: {
      signalName: '',
      timeout: 3600,
    },
    properties: [
      { key: 'signalName', label: 'Signal名称', type: 'text', default: '' },
      { key: 'timeout', label: '超时时间(秒)', type: 'number', default: 3600 },
    ],
  },
  saga: {
    label: 'Saga事务',
    icon: '🔄',
    category: 'cloud',
    defaultProps: {
      compensation: true,
      timeout: 3600,
    },
    properties: [
      { key: 'compensation', label: '启用补偿', type: 'checkbox', default: true },
      { key: 'timeout', label: '超时时间(秒)', type: 'number', default: 3600 },
    ],
  },
  rtsp: {
    label: 'RTSP视频源',
    icon: '📹',
    category: 'edge',
    defaultProps: {
      url: '',
      frameRate: 30,
    },
    properties: [
      { key: 'url', label: 'RTSP URL', type: 'text', default: '' },
      { key: 'frameRate', label: '帧率', type: 'number', default: 30 },
    ],
  },
  mqtt: {
    label: 'MQTT订阅',
    icon: '📡',
    category: 'edge',
    defaultProps: {
      topic: '',
      qos: 1,
      server: 'tcp://emqx:1883',
    },
    properties: [
      { key: 'topic', label: '订阅主题', type: 'text', default: '' },
      { key: 'qos', label: 'QoS级别', type: 'select', default: '1', options: [
        { value: '0', label: '0 - 最多一次' },
        { value: '1', label: '1 - 至少一次' },
        { value: '2', label: '2 - 恰好一次' },
      ]},
      { key: 'server', label: 'MQTT服务器', type: 'text', default: 'tcp://emqx:1883' },
    ],
  },
  inference: {
    label: '模型推理',
    icon: '🧠',
    category: 'edge',
    defaultProps: {
      modelName: '',
      inputSize: 224,
    },
    properties: [
      { key: 'modelName', label: '模型名称', type: 'text', default: '' },
      { key: 'inputSize', label: '输入尺寸', type: 'number', default: 224 },
    ],
  },
  filter: {
    label: '数据过滤',
    icon: '🔍',
    category: 'edge',
    defaultProps: {
      condition: '',
    },
    properties: [
      { key: 'condition', label: '过滤条件', type: 'textarea', default: '' },
    ],
  },
  alert: {
    label: '告警通知',
    icon: '⚠️',
    category: 'edge',
    defaultProps: {
      level: 'warning',
      message: '',
    },
    properties: [
      { key: 'level', label: '告警级别', type: 'select', default: 'warning', options: [
        { value: 'info', label: '信息' },
        { value: 'warning', label: '警告' },
        { value: 'error', label: '错误' },
      ]},
      { key: 'message', label: '告警消息', type: 'text', default: '' },
    ],
  },
  sink: {
    label: '数据输出',
    icon: '💾',
    category: 'edge',
    defaultProps: {
      type: 'mqtt',
      topic: '',
    },
    properties: [
      { key: 'type', label: '输出类型', type: 'select', default: 'mqtt', options: [
        { value: 'mqtt', label: 'MQTT' },
        { value: 'http', label: 'HTTP' },
        { value: 'log', label: '日志' },
      ]},
      { key: 'topic', label: '输出主题/URL', type: 'text', default: '' },
    ],
  },
  cloudToEdge: {
    label: '云→边',
    icon: '⬇️',
    category: 'connector',
    defaultProps: {
      syncType: 'config',
    },
    properties: [
      { key: 'syncType', label: '同步类型', type: 'select', default: 'config', options: [
        { value: 'config', label: '配置同步' },
        { value: 'model', label: '模型下发' },
        { value: 'rule', label: '规则下发' },
      ]},
    ],
  },
  edgeToCloud: {
    label: '边→云',
    icon: '⬆️',
    category: 'connector',
    defaultProps: {
      syncType: 'event',
    },
    properties: [
      { key: 'syncType', label: '上报类型', type: 'select', default: 'event', options: [
        { value: 'event', label: '事件上报' },
        { value: 'data', label: '数据上传' },
        { value: 'status', label: '状态上报' },
      ]},
    ],
  },
  s3: {
    label: 'S3存储',
    icon: '☁️',
    category: 'connector',
    defaultProps: {
      bucket: 'edge-data',
      path: '',
    },
    properties: [
      { key: 'bucket', label: '存储桶', type: 'text', default: 'edge-data' },
      { key: 'path', label: '文件路径', type: 'text', default: '' },
    ],
  },
  ruleGroup: {
    label: '边缘规则组',
    icon: '📦',
    category: 'edge',
    isContainer: true,
    defaultProps: {
      name: '',
      description: '',
      nodeSelector: '',
      replicas: 1,
    },
    properties: [
      { key: 'name', label: '规则组名称', type: 'text', default: '' },
      { key: 'description', label: '描述', type: 'textarea', default: '' },
      { key: 'nodeSelector', label: '节点选择器', type: 'text', default: '' },
      { key: 'replicas', label: '副本数', type: 'number', default: 1 },
    ],
  },
  
  // ===== 内置通用节点 =====
  'data-fetch': {
    label: '数据读入',
    icon: '📥',
    category: 'cloud',
    defaultProps: {
      source: 'minio',
      path: '',
      format: 'json',
      uploadedFile: null,
    },
    properties: [
      { key: 'source', label: '数据源', type: 'select', default: 'minio', options: [
        { value: 'minio', label: 'MinIO' },
        { value: 's3', label: 'S3' },
        { value: 'http', label: 'HTTP' },
        { value: 'kafka', label: 'Kafka' },
        { value: 'mysql', label: 'MySQL' },
        { value: 'local', label: '本地文件' },
        { value: 'upload', label: '上传文件' },
      ]},
      { key: 'path', label: '数据路径', type: 'text', default: '', showWhen: { source: ['minio', 's3', 'http', 'kafka', 'mysql', 'local'] } },
      { key: 'uploadedFile', label: '上传文件', type: 'file', default: null, showWhen: { source: ['upload'] } },
      { key: 'format', label: '数据格式', type: 'select', default: 'json', options: [
        { value: 'json', label: 'JSON' },
        { value: 'csv', label: 'CSV' },
        { value: 'parquet', label: 'Parquet' },
        { value: 'image', label: '图像' },
      ]},
    ],
  },
  'feature-extract': {
    label: '特征提取',
    icon: '🔍',
    category: 'cloud',
    defaultProps: {
      featureType: 'image',
      method: 'cnn',
      dimension: 512,
    },
    properties: [
      { key: 'featureType', label: '特征类型', type: 'select', default: 'image', options: [
        { value: 'image', label: '图像' },
        { value: 'text', label: '文本' },
        { value: 'numeric', label: '数值' },
        { value: 'timeseries', label: '时序' },
      ]},
      { key: 'method', label: '提取方法', type: 'text', default: 'cnn' },
      { key: 'dimension', label: '特征维度', type: 'number', default: 512 },
    ],
  },
  'model-inference': {
    label: '模型推理',
    icon: '🤖',
    category: 'cloud',
    defaultProps: {
      type: 'triton',
      model: '',
      version: 'latest',
    },
    properties: [
      { key: 'type', label: '推理框架', type: 'select', default: 'triton', options: [
        { value: 'triton', label: 'Triton' },
        { value: 'onnxruntime', label: 'ONNX Runtime' },
        { value: 'sklearn', label: 'Sklearn' },
        { value: 'pytorch', label: 'PyTorch' },
        { value: 'tensorflow', label: 'TensorFlow' },
      ]},
      { key: 'model', label: '模型名称', type: 'text', default: '' },
      { key: 'version', label: '模型版本', type: 'text', default: 'latest' },
    ],
  },
  'llm-service': {
    label: 'LLM服务',
    icon: '🧠',
    category: 'cloud',
    defaultProps: {
      serviceType: 'siliconflow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: '',
      apiKeyEnv: '',
      prompt: '',
      model: 'Qwen/Qwen2.5-7B-Instruct',
      temperature: 0.7,
      maxTokens: 2048,
    },
    properties: [
      { key: 'serviceType', label: '服务提供商', type: 'select', default: 'siliconflow', options: [
        { value: 'openai', label: 'OpenAI' },
        { value: 'siliconflow', label: '硅基流动' },
        { value: 'deepseek', label: 'DeepSeek' },
        { value: 'zhipu', label: '智谱AI' },
        { value: 'local', label: '本地服务' },
        { value: 'custom', label: '自定义' },
      ]},
      { key: 'baseUrl', label: 'API Base URL', type: 'text', default: 'https://api.siliconflow.cn/v1', showWhen: { serviceType: ['openai', 'siliconflow', 'deepseek', 'zhipu', 'custom'] } },
      { key: 'apiKey', label: 'API Key', type: 'text', default: '', showWhen: { serviceType: ['openai', 'siliconflow', 'deepseek', 'zhipu', 'custom'] } },
      { key: 'apiKeyEnv', label: 'API Key 环境变量', type: 'text', default: '', showWhen: { serviceType: ['openai', 'siliconflow', 'deepseek', 'zhipu', 'custom'] } },
      { key: 'prompt', label: 'Prompt 提示词', type: 'textarea', default: '' },
      { key: 'model', label: '模型名称', type: 'text', default: 'Qwen/Qwen2.5-7B-Instruct' },
      { key: 'temperature', label: '温度', type: 'number', default: 0.7 },
      { key: 'maxTokens', label: '最大Token数', type: 'number', default: 2048 },
    ],
  },
  'data-sink': {
    label: '结果输出',
    icon: '📤',
    category: 'cloud',
    defaultProps: {
      destination: 'minio',
      path: '',
      format: 'json',
      url: '',
    },
    properties: [
      { key: 'destination', label: '输出目标', type: 'select', default: 'minio', options: [
        { value: 'minio', label: 'MinIO' },
        { value: 'kafka', label: 'Kafka' },
        { value: 'http', label: 'HTTP' },
        { value: 'webhook', label: 'Webhook' },
        { value: 'frontend', label: '前端界面' },
        { value: 'mysql', label: 'MySQL' },
      ]},
      { key: 'path', label: '输出路径', type: 'text', default: '', showWhen: { destination: ['minio', 'kafka', 'http', 'webhook', 'mysql'] } },
      { key: 'url', label: '前端结果接口（留空使用默认值）', type: 'text', default: '', showWhen: { destination: ['frontend'] } },
      { key: 'format', label: '输出格式', type: 'select', default: 'json', options: [
        { value: 'json', label: 'JSON' },
        { value: 'csv', label: 'CSV' },
      ]},
    ],
  },
}

export const initialNodes = [
  {
    id: 'start-1',
    type: 'custom',
    position: { x: 200, y: 50 },
    data: { label: '开始', nodeType: 'start', icon: '🚀', description: '工作流起点' },
  },
  {
    id: 'data-1',
    type: 'custom',
    position: { x: 200, y: 150 },
    data: { label: '数据准备', nodeType: 'data', icon: '📊', dataSource: 's3://dataset', dataFormat: 'json' },
  },
  {
    id: 'task-feature',
    type: 'custom',
    position: { x: 200, y: 250 },
    data: { label: '特征工程', nodeType: 'task', icon: '📋', taskName: '特征提取', timeout: 300 },
  },
  {
    id: 'model-1',
    type: 'custom',
    position: { x: 200, y: 350 },
    data: { label: '模型训练', nodeType: 'model', icon: '🤖', modelName: 'CNN Model', useGPU: true },
  },
  {
    id: 'condition-1',
    type: 'custom',
    position: { x: 200, y: 450 },
    data: { label: '人工审批', nodeType: 'condition', icon: '🔀', condition: 'accuracy > 0.9' },
  },
  {
    id: 'task-evaluate',
    type: 'custom',
    position: { x: 200, y: 550 },
    data: { label: '模型评估', nodeType: 'task', icon: '📋', taskName: '模型评估' },
  },
  {
    id: 'cloud-to-edge',
    type: 'custom',
    position: { x: 200, y: 650 },
    data: { label: '模型下发', nodeType: 'cloudToEdge', icon: '⬇️', syncType: 'model' },
  },
  {
    id: 'rtsp-1',
    type: 'custom',
    position: { x: 500, y: 50 },
    data: { label: 'RTSP输入', nodeType: 'rtsp', icon: '📹', url: 'rtsp://camera/stream', frameRate: 30 },
  },
  {
    id: 'task-preprocess',
    type: 'custom',
    position: { x: 500, y: 150 },
    data: { label: '预处理', nodeType: 'task', icon: '📋', taskName: '图像预处理' },
  },
  {
    id: 'inference-1',
    type: 'custom',
    position: { x: 500, y: 250 },
    data: { label: '推理', nodeType: 'inference', icon: '🧠', modelName: 'yolov5' },
  },
  {
    id: 'filter-1',
    type: 'custom',
    position: { x: 500, y: 350 },
    data: { label: '目标过滤', nodeType: 'filter', icon: '🔍', condition: 'confidence > 0.8' },
  },
  {
    id: 'sink-mqtt',
    type: 'custom',
    position: { x: 400, y: 450 },
    data: { label: 'MQTT告警', nodeType: 'sink', icon: '💾', type: 'mqtt', topic: 'edge/alarm' },
  },
  {
    id: 'sink-http',
    type: 'custom',
    position: { x: 600, y: 450 },
    data: { label: 'HTTP上报', nodeType: 'sink', icon: '💾', type: 'http', topic: '/api/report' },
  },
  {
    id: 'edge-to-cloud',
    type: 'custom',
    position: { x: 500, y: 550 },
    data: { label: '状态上报', nodeType: 'edgeToCloud', icon: '⬆️', syncType: 'status' },
  },
  {
    id: 'end-1',
    type: 'custom',
    position: { x: 500, y: 650 },
    data: { label: '结束', nodeType: 'end', icon: '🏁', description: '工作流终点' },
  },
]

export const initialEdges = [
  { id: 'e1', source: 'start-1', target: 'data-1', type: 'smoothstep' },
  { id: 'e2', source: 'data-1', target: 'task-feature', type: 'smoothstep' },
  { id: 'e3', source: 'task-feature', target: 'model-1', type: 'smoothstep' },
  { id: 'e4', source: 'model-1', target: 'condition-1', type: 'smoothstep' },
  { id: 'e5', source: 'condition-1', target: 'task-evaluate', sourceHandle: 'true', type: 'smoothstep', label: '通过' },
  { id: 'e6', source: 'condition-1', target: 'end-1', sourceHandle: 'false', type: 'smoothstep', label: '不通过' },
  { id: 'e7', source: 'task-evaluate', target: 'cloud-to-edge', type: 'smoothstep' },
  { id: 'e8', source: 'cloud-to-edge', target: 'rtsp-1', type: 'smoothstep' },
  { id: 'e9', source: 'rtsp-1', target: 'task-preprocess', type: 'smoothstep' },
  { id: 'e10', source: 'task-preprocess', target: 'inference-1', type: 'smoothstep' },
  { id: 'e11', source: 'inference-1', target: 'filter-1', type: 'smoothstep' },
  { id: 'e12', source: 'filter-1', target: 'sink-mqtt', type: 'smoothstep' },
  { id: 'e13', source: 'filter-1', target: 'sink-http', type: 'smoothstep' },
  { id: 'e14', source: 'sink-mqtt', target: 'edge-to-cloud', type: 'smoothstep' },
  { id: 'e15', source: 'sink-http', target: 'edge-to-cloud', type: 'smoothstep' },
  { id: 'e16', source: 'edge-to-cloud', target: 'end-1', type: 'smoothstep' },
]

export const workflowVariables = [
  { name: 'workflowName', value: 'training-pipeline', type: 'string' },
  { name: 'outputBucket', value: 'algo-models', type: 'string' },
  { name: 'timeout', value: '30m', type: 'duration' },
]

export const triggers = [
  { id: 'trigger-1', type: 'cron', schedule: '0 0 * * *', description: '每日凌晨执行' },
  { id: 'trigger-2', type: 'webhook', endpoint: '/api/train', method: 'POST', description: 'HTTP触发训练' },
]
