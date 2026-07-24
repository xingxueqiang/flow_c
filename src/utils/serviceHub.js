// 导入内置节点定义
import BUILTIN_NODES from './builtinNodes.js';

export const PLATFORM = {
  CLOUD: 'cloud',
  EDGE: 'edge',
  BOTH: 'both'
};

export const SERVICE_REGISTRY = [
  {
    id: 'start',
    name: '开始',
    icon: '🚀',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '工作流起始节点',
    schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    id: 'end',
    name: '结束',
    icon: '🏁',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '工作流结束节点',
    schema: {
      type: 'object',
      properties: {}
    }
  },
  {
    id: 'task',
    name: '任务',
    icon: '📋',
    platform: PLATFORM.CLOUD,
    category: 'data',
    description: '执行命令行任务',
    schema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        args: { type: 'array', items: { type: 'string' } },
        image: { type: 'string' }
      },
      required: ['command']
    }
  },
  {
    id: 'data',
    name: '数据处理',
    icon: '📊',
    platform: PLATFORM.CLOUD,
    category: 'data',
    description: '数据清洗与转换',
    schema: {
      type: 'object',
      properties: {
        inputPath: { type: 'string' },
        outputPath: { type: 'string' },
        transform: { type: 'string' }
      }
    }
  },
  {
    id: 'model',
    name: '模型训练',
    icon: '🤖',
    platform: PLATFORM.CLOUD,
    category: 'ml',
    description: '机器学习模型训练',
    schema: {
      type: 'object',
      properties: {
        modelName: { type: 'string' },
        epochs: { type: 'number' },
        batchSize: { type: 'number' },
        gpu: { type: 'boolean', default: false }
      },
      required: ['modelName']
    }
  },
  {
    id: 'http',
    name: 'HTTP请求',
    icon: '🌐',
    platform: PLATFORM.CLOUD,
    category: 'integration',
    description: '发送HTTP请求',
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
        headers: { type: 'object' },
        body: { type: 'object' }
      },
      required: ['url', 'method']
    }
  },
  {
    id: 'artifact',
    name: 'Artifact操作',
    icon: '📦',
    platform: PLATFORM.CLOUD,
    category: 'data',
    description: '读写MinIO/S3对象',
    schema: {
      type: 'object',
      properties: {
        bucket: { type: 'string' },
        key: { type: 'string' },
        operation: { type: 'string', enum: ['read', 'write', 'copy'] }
      },
      required: ['bucket', 'key', 'operation']
    }
  },
  {
    id: 'condition',
    name: '条件分支',
    icon: '🔀',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '条件判断分支',
    schema: {
      type: 'object',
      properties: {
        condition: { type: 'string' },
        trueLabel: { type: 'string', default: '是' },
        falseLabel: { type: 'string', default: '否' }
      },
      required: ['condition']
    }
  },
  {
    id: 'webhook',
    name: 'Webhook触发器',
    icon: '🔗',
    platform: PLATFORM.CLOUD,
    category: 'trigger',
    description: '接收外部Webhook事件',
    schema: {
      type: 'object',
      properties: {
        endpoint: { type: 'string' },
        method: { type: 'string', enum: ['POST', 'GET'] }
      },
      required: ['endpoint']
    }
  },
  {
    id: 'delay',
    name: '延迟',
    icon: '⏱️',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '等待指定时间',
    schema: {
      type: 'object',
      properties: {
        duration: { type: 'string' },
        unit: { type: 'string', enum: ['seconds', 'minutes', 'hours'] }
      },
      required: ['duration', 'unit']
    }
  },
  {
    id: 'humanTask',
    name: '人工审批',
    icon: '👤',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '人工审批节点(Temporal Signal)',
    schema: {
      type: 'object',
      properties: {
        assignee: { type: 'string' },
        timeout: { type: 'string' },
        notification: { type: 'boolean', default: true }
      },
      required: ['assignee']
    }
  },
  {
    id: 'signal',
    name: 'Signal等待',
    icon: '📡',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '等待外部信号(Temporal)',
    schema: {
      type: 'object',
      properties: {
        signalName: { type: 'string' },
        timeout: { type: 'string' }
      },
      required: ['signalName']
    }
  },
  {
    id: 'saga',
    name: 'Saga事务',
    icon: '🔄',
    platform: PLATFORM.CLOUD,
    category: 'control',
    description: '分布式事务，支持回滚',
    schema: {
      type: 'object',
      properties: {
        enableCompensation: { type: 'boolean', default: true }
      }
    }
  },
  {
    id: 'rtsp',
    name: 'RTSP视频源',
    icon: '📹',
    platform: PLATFORM.EDGE,
    category: 'input',
    description: '从RTSP流读取视频帧',
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        fps: { type: 'number', default: 30 },
        resolution: { type: 'string' }
      },
      required: ['url']
    }
  },
  {
    id: 'mqtt',
    name: 'MQTT订阅',
    icon: '📡',
    platform: PLATFORM.EDGE,
    category: 'input',
    description: '订阅MQTT主题',
    schema: {
      type: 'object',
      properties: {
        server: { type: 'string' },
        topic: { type: 'string' },
        qos: { type: 'number', enum: [0, 1, 2], default: 0 }
      },
      required: ['server', 'topic']
    }
  },
  {
    id: 'inference',
    name: '模型推理',
    icon: '🧠',
    platform: PLATFORM.EDGE,
    category: 'ml',
    description: '边缘端模型推理服务',
    schema: {
      type: 'object',
      properties: {
        modelName: { type: 'string', description: '模型名称' },
        modelVersion: { type: 'string', default: '1', description: '模型版本' },
        tritonUrl: { type: 'string', default: 'localhost:8001', description: 'Triton服务器地址' },
        inputField: { type: 'string', default: 'data', description: '输入字段名' },
        confidenceThreshold: { type: 'number', default: 0.5, description: '置信度阈值' }
      },
      required: ['modelName']
    }
  },
  {
    id: 'filter',
    name: '数据过滤',
    icon: '🔍',
    platform: PLATFORM.EDGE,
    category: 'data',
    description: 'SQL条件过滤',
    schema: {
      type: 'object',
      properties: {
        condition: { type: 'string' },
        operator: { type: 'string', enum: ['AND', 'OR'] }
      },
      required: ['condition']
    }
  },
  {
    id: 'alert',
    name: '告警通知',
    icon: '🚨',
    platform: PLATFORM.EDGE,
    category: 'output',
    description: '发送告警消息',
    schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['mqtt', 'http', 'email'] },
        target: { type: 'string' },
        severity: { type: 'string', enum: ['info', 'warning', 'error', 'critical'] }
      },
      required: ['type', 'target']
    }
  },
  {
    id: 'sink',
    name: '数据输出',
    icon: '💾',
    platform: PLATFORM.EDGE,
    category: 'output',
    description: '输出数据到目标',
    schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['mqtt', 'http', 'file', 'memory'] },
        config: { type: 'object' }
      },
      required: ['type']
    }
  },
  {
    id: 'cloudToEdge',
    name: '云→边',
    icon: '⬇️',
    platform: PLATFORM.BOTH,
    category: 'connector',
    description: '云端数据下发到边缘',
    schema: {
      type: 'object',
      properties: {
        targetNodes: { type: 'array', items: { type: 'string' } },
        syncMode: { type: 'string', enum: ['realtime', 'batch'] }
      }
    }
  },
  {
    id: 'edgeToCloud',
    name: '边→云',
    icon: '⬆️',
    platform: PLATFORM.BOTH,
    category: 'connector',
    description: '边缘数据上传到云端',
    schema: {
      type: 'object',
      properties: {
        uploadType: { type: 'string', enum: ['realtime', 'batch', 'on-demand'] },
        storageBucket: { type: 'string' }
      }
    }
  },
  {
    id: 's3',
    name: 'S3存储',
    icon: '☁️',
    platform: PLATFORM.BOTH,
    category: 'connector',
    description: '访问S3/MinIO存储',
    schema: {
      type: 'object',
      properties: {
        bucket: { type: 'string' },
        prefix: { type: 'string' }
      },
      required: ['bucket']
    }
  },
];

export const CATEGORIES = [
  { id: 'cloud', name: '云端', icon: '☁️', color: '#3b82f6' },
  { id: 'edge', name: '边缘', icon: '📱', color: '#22c55e' },
  { id: 'connector', name: '通用', icon: '🔗', color: '#f59e0b' }
];

// 将内置节点添加到服务注册表（BUILTIN_NODES已在文件顶部导入）
Object.values(BUILTIN_NODES).forEach(node => {
  SERVICE_REGISTRY.push(node);
});

export const CLOUD_ONLY_TYPES = SERVICE_REGISTRY
  .filter(s => s.platform === PLATFORM.CLOUD)
  .map(s => s.id);

export const EDGE_ONLY_TYPES = SERVICE_REGISTRY
  .filter(s => s.platform === PLATFORM.EDGE)
  .map(s => s.id);

export const BOTH_PLATFORM_TYPES = SERVICE_REGISTRY
  .filter(s => s.platform === PLATFORM.BOTH)
  .map(s => s.id);

export const validateNodePlacement = (nodeType, targetZone) => {
  const service = SERVICE_REGISTRY.find(s => s.id === nodeType);
  if (!service) return { valid: true, message: '' };

  if (targetZone === 'cloud') {
    if (service.platform === PLATFORM.EDGE) {
      return {
        valid: false,
        message: `「${service.name}」是边缘算子，不能放置到云端DAG区`
      };
    }
  } else if (targetZone === 'edge') {
    if (service.platform === PLATFORM.CLOUD) {
      return {
        valid: false,
        message: `「${service.name}」是云端算子，不能放置到边缘规则组`
      };
    }
  }

  return { valid: true, message: '' };
};

export const getServiceById = (id) => {
  return SERVICE_REGISTRY.find(s => s.id === id);
};

export const getServicesByPlatform = (platform) => {
  return SERVICE_REGISTRY.filter(s => s.platform === platform || s.platform === PLATFORM.BOTH);
};

export const getServicesByCategory = (category) => {
  return SERVICE_REGISTRY.filter(s => s.category === category);
};