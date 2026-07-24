const IR_SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Flow-C IR Schema',
  description: 'Intermediate Representation Schema for Flow-C Workflow Compiler',
  type: 'object',
  version: '1.0.0',
  properties: {
    version: {
      type: 'string',
      pattern: '^\\d+\\.\\d+\\.\\d+$',
      description: 'IR version'
    },
    metadata: {
      type: 'object',
      properties: {
        createdAt: { type: 'string', format: 'date-time' },
        nodeCount: { type: 'integer', minimum: 0 },
        edgeCount: { type: 'integer', minimum: 0 },
        workflowName: { type: 'string' }
      },
      required: ['createdAt', 'nodeCount', 'edgeCount']
    },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: {
            type: 'string',
            enum: ['Start', 'End', 'Task', 'ModelTraining', 'DataProcessing',
                   'Condition', 'HTTP', 'MQTT', 'SQL', 'EdgeRule', 'Loop',
                   'Delay', 'Artifact', 'Webhook', 'Sink', 'Filter', 'Alert',
                   'HumanTask', 'Signal', 'Saga', 'RuleGroup',
                   // 内置通用节点类型
                   'DataFetch', 'FeatureExtract', 'ModelInference', 'DataSink', 'LLMService',
                   // 预警分析节点类型
                   'YjFaceExtract', 'YjCompanionFace', 'YjSceneAnalysis',
                   'YjOcrAnalysis', 'YjSmallImageAnalysis', 'YjFeatureBuilder',
                   'YjTrajectoryAnalysis', 'YjCompanionAnalysis', 'YjWarningAssess',
                   'YjRecordBuilder', 'YjResultPersist', 'YjKafkaTrigger', 'YjAlertOutput']
          },
          name: { type: 'string' },
          properties: { type: 'object' },
          position: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' }
            },
            required: ['x', 'y']
          },
          artifacts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                type: { type: 'string', enum: ['input', 'output', 'inputOutput'] },
                bucket: { type: 'string' },
                path: { type: 'string' },
                key: { type: 'string' },
                format: { type: 'string', enum: ['json', 'csv', 'parquet', 'binary'] },
                from: { type: 'string' }
              },
              required: ['name', 'type']
            }
          }
        },
        required: ['id', 'type', 'name', 'position']
      }
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          source: { type: 'string' },
          target: { type: 'string' },
          sourceHandle: { type: 'string' },
          targetHandle: { type: 'string' },
          label: { type: 'string' },
          isDefault: { type: 'boolean' },
          artifacts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                fromNode: { type: 'string' },
                fromArtifact: { type: 'string' },
                toNode: { type: 'string' },
                toArtifact: { type: 'string' }
              },
              required: ['name']
            }
          }
        },
        required: ['id', 'source', 'target']
      }
    },
    triggers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: ['webhook', 'cron', 'mqtt', 'workflow_start'] },
          endpoint: { type: 'string' },
          method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
          schedule: { type: 'string' },
          topic: { type: 'string' },
          targetNodeId: { type: 'string' },
          targetNodeName: { type: 'string' }
        },
        required: ['id', 'type']
      }
    },
    outputs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          sourceNodeId: { type: 'string' },
          sourceNodeName: { type: 'string' },
          outputType: { type: 'string', enum: ['result', 'artifact', 'log'] },
          artifactName: { type: 'string' },
          bucket: { type: 'string' },
          path: { type: 'string' }
        },
        required: ['id', 'sourceNodeId', 'outputType']
      }
    },
    variables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          value: {},
          type: { type: 'string', enum: ['string', 'number', 'boolean', 'json', 'duration'] },
          sourceNode: { type: 'string' },
          isSecret: { type: 'boolean', default: false }
        },
        required: ['name', 'value']
      }
    },
    secrets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          valueFrom: {
            type: 'object',
            properties: {
              secretKeyRef: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  key: { type: 'string' }
                },
                required: ['name', 'key']
              }
            },
            required: ['secretKeyRef']
          }
        },
        required: ['name']
      }
    },
    artifactRepository: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['s3', 'gcs', 'azure'] },
        bucket: { type: 'string' },
        endpoint: { type: 'string' },
        insecure: { type: 'boolean', default: false },
        accessKeySecret: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            key: { type: 'string' }
          },
          required: ['name', 'key']
        },
        secretKeySecret: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            key: { type: 'string' }
          },
          required: ['name', 'key']
        }
      },
      required: ['type', 'bucket']
    }
  },
  required: ['version', 'metadata', 'nodes', 'edges']
};

const NODE_TYPE_MAP = {
  start: 'Start',
  end: 'End',
  task: 'Task',
  model: 'ModelTraining',
  data: 'DataProcessing',
  condition: 'Condition',
  http: 'HTTP',
  mqtt: 'MQTT',
  sql: 'SQL',
  edge: 'EdgeRule',
  loop: 'Loop',
  delay: 'Delay',
  artifact: 'Artifact',
  webhook: 'Webhook',
  sink: 'Sink',
  filter: 'Filter',
  alert: 'Alert',
  rtsp: 'MQTT',
  inference: 'ModelTraining',
  cloudToEdge: 'Sink',
  edgeToCloud: 'HTTP',
  s3: 'Artifact',
  humanTask: 'HumanTask',
  signal: 'Signal',
  saga: 'Saga',
  ruleGroup: 'RuleGroup',
  
  // 内置通用节点映射
  'data-fetch': 'DataFetch',
  'feature-extract': 'FeatureExtract',
  'model-inference': 'ModelInference',
  'data-sink': 'DataSink',
  'llm-service': 'LLMService',
  
  // 预警分析节点映射
  'yj-face-extract': 'YjFaceExtract',
  'yj-companion-face': 'YjCompanionFace',
  'yj-scene-analysis': 'YjSceneAnalysis',
  'yj-ocr-analysis': 'YjOcrAnalysis',
  'yj-small-image-analysis': 'YjSmallImageAnalysis',
  'yj-feature-builder': 'YjFeatureBuilder',
  'yj-trajectory-analysis': 'YjTrajectoryAnalysis',
  'yj-companion-analysis': 'YjCompanionAnalysis',
  'yj-warning-assess': 'YjWarningAssess',
  'yj-record-builder': 'YjRecordBuilder',
  'yj-result-persist': 'YjResultPersist',
  'yj-kafka-trigger': 'YjKafkaTrigger',
  'yj-alert-output': 'YjAlertOutput'
};

const validateIR = (ir) => {
  const errors = [];
  
  if (!ir.version) errors.push('IR version is required');
  if (!ir.metadata) errors.push('IR metadata is required');
  if (!ir.nodes || !Array.isArray(ir.nodes)) errors.push('IR nodes must be an array');
  if (!ir.edges || !Array.isArray(ir.edges)) errors.push('IR edges must be an array');
  
  ir.nodes?.forEach((node, index) => {
    if (!node.id) errors.push(`Node at index ${index} missing id`);
    if (!node.type) errors.push(`Node ${node.id} missing type`);
    if (!node.name) errors.push(`Node ${node.id} missing name`);
  });
  
  ir.edges?.forEach((edge, index) => {
    if (!edge.source) errors.push(`Edge at index ${index} missing source`);
    if (!edge.target) errors.push(`Edge at index ${index} missing target`);
  });
  
  return {
    valid: errors.length === 0,
    errors
  };
};

module.exports = {
  IR_SCHEMA,
  NODE_TYPE_MAP,
  validateIR
};