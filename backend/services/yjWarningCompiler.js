const { load, dump } = require('js-yaml');
const { IR_SCHEMA, NODE_TYPE_MAP, validateIR } = require('./irSchema');

/**
 * 预警分析服务工作流编译器
 * 将IR转换为Argo Workflow YAML，支持并行执行优化
 */
class YjWarningCompiler {
  constructor() {
    this.containerImages = {
      'YjFaceExtract': 'yj-face-extract:v1',
      'YjCompanionFace': 'yj-companion-face:v1',
      'YjSceneAnalysis': 'yj-scene-analysis:v1',
      'YjOcrAnalysis': 'yj-ocr-analysis:v1',
      'YjSmallImageAnalysis': 'yj-small-image-analysis:v1',
      'YjFeatureBuilder': 'yj-feature-builder:v1',
      'YjTrajectoryAnalysis': 'yj-trajectory-analysis:v1',
      'YjCompanionAnalysis': 'yj-companion-analysis:v1',
      'YjWarningAssess': 'yj-warning-assess:v1',
      'YjRecordBuilder': 'yj-record-builder:v1',
      'YjResultPersist': 'yj-result-persist:v1'
    };

    this.llmPrompts = {
      sceneAnalysis: `
你是一个专业的视频监控场景分析助手。请分析以下图片内容，按要求输出结果。

输入：包含人脸大图的图片

输出要求（严格遵守）：
1. scene_context：场景描述（不超过20字），优先敏感场景（如政府门口、车站、公安局等）
2. posture_or_condition：姿态或状态描述（不超过20字）
3. carried_objects：随身物品描述（不超过20字）
4. companion_context：是否有同行人（true/false）

输出格式（JSON格式）：
{
    "scene_context": "文字内容",
    "posture_or_condition": "文字内容",
    "carried_objects": "文字内容",
    "companion_context": true/false
}`,
      ocrAnalysis: `
你是一个专业的OCR文字识别助手。请识别以下图片中的所有文字内容。

输出格式（JSON格式）：
{
    "raw_detections": ["文字1", "文字2"],
    "watermark_text": ["水印文字1"],
    "scene_text": ["场景文字1", "场景文字2"]
}`,
      smallImageAnalysis: `
你是一个专业的视频监控人物分析助手。请分析以下人脸小图。

输出格式（JSON格式）：
{
    "face_occlusion": "文字内容",
    "facial_expression": true/false
}`,
      warningAssess: `
你是一个专业的安全监控分析助手。请分析监控人员的轨迹信息和现场数据，判断是否存在潜在异常行为。

输出格式（JSON格式）：
{
    "risk_level": "medium",
    "summary": "异常行为分析结果",
    "evidence": ["证据1", "证据2"],
    "recommendations": ["建议1", "建议2"]
}`
    };

    this.artifactRepository = {
      type: 's3',
      bucket: 'yj-warning-artifacts',
      endpoint: 'minio:9000',
      insecure: true,
      accessKeySecret: { name: 'yj-minio-secret', key: 'accesskey' },
      secretKeySecret: { name: 'yj-minio-secret', key: 'secretkey' }
    };
  }

  /**
   * 分析IR节点依赖关系，确定并行执行机会
   */
  analyzeDependencies(ir) {
    const nodeMap = new Map();
    ir.nodes.forEach(n => nodeMap.set(n.id, n));

    const dependencies = new Map();
    ir.edges.forEach(e => {
      if (!dependencies.has(e.target)) {
        dependencies.set(e.target, []);
      }
      dependencies.get(e.target).push(e.source);
    });

    // 找出可以并行执行的节点（场景分析、OCR分析、小图分析）
    const parallelGroup = ['YjSceneAnalysis', 'YjOcrAnalysis', 'YjSmallImageAnalysis'];
    
    return {
      nodeMap,
      dependencies,
      parallelGroup,
      canParallelize: ir.nodes.filter(n => parallelGroup.includes(n.type)).length >= 2
    };
  }

  /**
   * 为节点生成Argo Task定义
   */
  generateTaskDefinition(node, analysis) {
    const image = this.containerImages[node.type] || 'yj-base:v1';
    const taskDef = {
      name: node.id,
      template: this.generateTemplateRef(node.type),
      arguments: {
        parameters: [],
        artifacts: []
      }
    };

    // 添加参数
    if (node.properties) {
      Object.entries(node.properties).forEach(([key, value]) => {
        taskDef.arguments.parameters.push({
          name: key,
          value: typeof value === 'object' ? JSON.stringify(value) : String(value)
        });
      });
    }

    // 添加依赖关系
    if (analysis.dependencies.has(node.id)) {
      const deps = analysis.dependencies.get(node.id);
      taskDef.dependencies = deps;

      // 添加Artifact输入（来自上游节点）
      deps.forEach(depId => {
        const depNode = analysis.nodeMap.get(depId);
        if (depNode && depNode.type !== 'Start' && depNode.type !== 'YjKafkaTrigger') {
          taskDef.arguments.artifacts.push({
            name: `input-from-${depId}`,
            from: `{{tasks.${depId}.outputs.artifacts.result}}`
          });
        }
      });
    }

    return taskDef;
  }

  /**
   * 生成Template引用名
   */
  generateTemplateRef(nodeType) {
    return `${nodeType.toLowerCase()}-template`;
  }

  /**
   * 为每种节点类型生成Argo Template
   */
  generateTemplates(ir) {
    const templates = [];
    const usedTypes = new Set(ir.nodes.map(n => n.type));

    // 基础入口模板
    templates.push({
      name: 'main-workflow',
      dag: {
        tasks: []
      }
    });

    // 为每个使用的节点类型生成模板
    usedTypes.forEach(nodeType => {
      templates.push(this.generateTemplateForType(nodeType));
    });

    return templates;
  }

  /**
   * 根据节点类型生成具体Template
   */
  generateTemplateForType(nodeType) {
    const baseTemplate = {
      name: this.generateTemplateRef(nodeType),
      inputs: {
        parameters: [],
        artifacts: []
      },
      outputs: {
        parameters: [],
        artifacts: []
      }
    };

    switch (nodeType) {
      case 'YjFaceExtract':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_face_extract'],
            args: [
              '--confidence', '{{inputs.parameters.confidenceThreshold}}',
              '--gpu', '{{inputs.parameters.gpuEnabled}}',
              '--feature-dim', '{{inputs.parameters.featureDim}}'
            ],
            resources: {
              limits: { 'nvidia.com/gpu': '{{inputs.parameters.gpuEnabled}}' === 'true' ? 1 : 0 }
            }
          },
          outputs: {
            artifacts: [{
              name: 'result',
              path: '/outputs/face-result.json'
            }]
          }
        };

      case 'YjSceneAnalysis':
      case 'YjOcrAnalysis':
      case 'YjSmallImageAnalysis':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_llm_analysis'],
            args: [
              '--endpoint', '{{inputs.parameters.llmEndpoint}}',
              '--model', '{{inputs.parameters.model}}',
              '--timeout', '{{inputs.parameters.timeout}}',
              '--prompt-type', nodeType.replace('Yj', '').toLowerCase()
            ],
            env: [{
              name: 'LLM_API_KEY',
              valueFrom: { secretKeyRef: { name: 'yj-llm-secret', key: 'api-key' } }
            }]
          },
          outputs: {
            artifacts: [{
              name: 'result',
              path: '/outputs/analysis-result.json'
            }]
          }
        };

      case 'YjFeatureBuilder':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_feature_builder'],
            args: [
              '--schema-version', '{{inputs.parameters.schemaVersion}}'
            ]
          },
          inputs: {
            artifacts: [
              { name: 'scene-result', path: '/inputs/scene.json' },
              { name: 'ocr-result', path: '/inputs/ocr.json' },
              { name: 'small-image-result', path: '/inputs/small-image.json' }
            ]
          },
          outputs: {
            artifacts: [{
              name: 'result',
              path: '/outputs/feature-document.json'
            }]
          }
        };

      case 'YjTrajectoryAnalysis':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_trajectory_analysis'],
            args: [
              '--mysql-endpoint', '{{inputs.parameters.mysqlEndpoint}}',
              '--person-id', '{{inputs.parameters.personId}}'
            ]
          },
          outputs: {
            artifacts: [{
              name: 'result',
              path: '/outputs/trajectory-context.json'
            }]
          }
        };

      case 'YjCompanionAnalysis':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_companion_analysis'],
            args: [
              '--cluster-k', '{{inputs.parameters.clusterK}}',
              '--threshold', '{{inputs.parameters.clusterThreshold}}',
              '--min-images', '{{inputs.parameters.minDistinctImages}}'
            ]
          },
          outputs: {
            artifacts: [{
              name: 'result',
              path: '/outputs/companion-analysis.json'
            }]
          }
        };

      case 'YjWarningAssess':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_warning_assess'],
            args: [
              '--endpoint', '{{inputs.parameters.llmEndpoint}}',
              '--model', '{{inputs.parameters.model}}',
              '--threshold', '{{inputs.parameters.riskThreshold}}'
            ],
            env: [{
              name: 'LLM_API_KEY',
              valueFrom: { secretKeyRef: { name: 'yj-llm-secret', key: 'api-key' } }
            }]
          },
          outputs: {
            parameters: [{
              name: 'riskLevel',
              valueFrom: { path: '/outputs/risk-level.txt' }
            }],
            artifacts: [{
              name: 'result',
              path: '/outputs/warning-result.json'
            }]
          }
        };

      case 'YjResultPersist':
        return {
          ...baseTemplate,
          container: {
            image: this.containerImages[nodeType],
            command: ['python', '-m', 'yj_result_persist'],
            args: [
              '--storage-root', '{{inputs.parameters.storageRoot}}',
              '--minio-bucket', '{{inputs.parameters.minioBucket}}'
            ]
          }
        };

      case 'YjKafkaTrigger':
        // Kafka触发器是EventSource，不是Workflow Task
        return null;

      default:
        return {
          ...baseTemplate,
          container: {
            image: 'yj-base:v1',
            command: ['echo', 'Unknown node type']
          }
        };
    }
  }

  /**
   * 将IR转换为Argo Workflow YAML
   */
  irToArgoWorkflow(ir, workflowName = 'yj-warning-analysis') {
    const validation = validateIR(ir);
    if (!validation.valid) {
      throw new Error(`IR validation failed: ${validation.errors.join(', ')}`);
    }

    const analysis = this.analyzeDependencies(ir);
    const templates = this.generateTemplates(ir);

    // 构建DAG任务列表
    const dagTasks = [];
    ir.nodes.forEach(node => {
      if (node.type !== 'Start' && node.type !== 'YjKafkaTrigger') {
        const task = this.generateTaskDefinition(node, analysis);
        dagTasks.push(task);
      }
    });

    // 构建Workflow定义
    const workflow = {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'Workflow',
      metadata: {
        generateName: `${workflowName}-`,
        labels: {
          'yj-warning/version': ir.version || '1.0.0',
          'yj-warning/node-count': String(ir.nodes.length),
          'yj-warning/parallel-enabled': String(analysis.canParallelize)
        },
        annotations: {
          'yj-warning/description': '预警分析工作流'
        }
      },
      spec: {
        entrypoint: 'main-workflow',
        artifactRepositoryRef: {
          configMap: 'yj-artifact-repositories',
          key: 'minio'
        },
        parallelism: 10, // 允许并行执行
        podGC: {
          strategy: 'OnWorkflowSuccess'
        },
        templates: templates.filter(t => t !== null)
      }
    };

    // 设置DAG任务
    workflow.spec.templates[0].dag.tasks = dagTasks;

    return dump(workflow, { lineWidth: -1 });
  }

  /**
   * 生成EventSource配置（Kafka触发）
   */
  generateKafkaEventSource(config = {}) {
    const eventSource = {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'EventSource',
      metadata: {
        name: 'yj-warning-kafka',
        namespace: config.namespace || 'default'
      },
      spec: {
        kafka: {
          yj-warning-trigger: {
            url: config.kafkaBrokers || 'kafka-service:9092',
            topic: config.topic || 'yj-warning-events',
            partition: '0',
            config: `group.id = ${config.consumerGroup || 'yj-warning-consumer-group'}
auto.offset.reset = earliest
enable.auto.commit = true`,
            connectionBackoff: {
              duration: '10s',
              steps: 5,
              factor: 2,
              jitter: 0.2
            }
          }
        }
      }
    };

    return dump(eventSource, { lineWidth: -1 });
  }

  /**
   * 生成Sensor配置（触发Workflow）
   */
  generateSensor(workflowName = 'yj-warning-analysis', config = {}) {
    const sensor = {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'Sensor',
      metadata: {
        name: 'yj-warning-sensor',
        namespace: config.namespace || 'default'
      },
      spec: {
        dependencies: [{
          name: 'kafka-dep',
          eventSourceName: 'yj-warning-kafka',
          eventName: 'yj-warning-trigger',
          filters: {
            data: [{
              path: 'body.person_id',
              type: 'string',
              value: '*' // 匹配所有person_id
            }]
          }
        }],
        triggers: [{
          template: {
            name: 'trigger-workflow',
            k8s: {
              operation: 'create',
              source: {
                resource: {
                  apiVersion: 'argoproj.io/v1alpha1',
                  kind: 'Workflow',
                  metadata: {
                    generateName: `${workflowName}-`
                  },
                  spec: {
                    entrypoint: 'main-workflow',
                    workflowTemplateRef: {
                      name: workflowName
                    }
                  }
                }
              },
              parameters: [{
                src: {
                  dependencyName: 'kafka-dep',
                  dataTemplate: '{"personId": "{{.Input.body.person_id}}", "requestId": "{{.Input.body.request_id}}"}'
                },
                dest: 'spec.arguments.parameters.0.value'
              }]
            }
          }
        }]
      }
    };

    return dump(sensor, { lineWidth: -1 });
  }

  /**
   * 生成WorkflowTemplate（可复用的工作流模板）
   */
  generateWorkflowTemplate(ir, name = 'yj-warning-analysis') {
    const workflowYaml = this.irToArgoWorkflow(ir, name);
    const workflow = load(workflowYaml);

    const template = {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'WorkflowTemplate',
      metadata: {
        name: name,
        namespace: 'default'
      },
      spec: {
        ...workflow.spec,
        workflowMetadata: {
          labels: workflow.metadata.labels,
          annotations: workflow.metadata.annotations
        }
      }
    };

    return dump(template, { lineWidth: -1 });
  }
}

module.exports = { YjWarningCompiler };