const { load, dump } = require('js-yaml');
const { IR_SCHEMA, NODE_TYPE_MAP, validateIR } = require('./irSchema');

class WorkflowCompiler {
  constructor() {
    this.nodeTypeMap = NODE_TYPE_MAP;
    this.artifactRepository = {
      type: 's3',
      bucket: 'argo-artifacts',
      endpoint: 'minio:9000',
      insecure: true,
      accessKeySecret: { name: 'my-minio-secret', key: 'accesskey' },
      secretKeySecret: { name: 'my-minio-secret', key: 'secretkey' }
    };
  }

  canvasToIR(nodes, edges) {
    const ir = {
      version: '1.0.0',
      metadata: {
        createdAt: new Date().toISOString(),
        nodeCount: nodes.length,
        edgeCount: edges.length
      },
      nodes: [],
      edges: [],
      triggers: [],
      outputs: [],
      variables: [],
      secrets: []
    };

    const nodeMap = new Map();
    nodes.forEach(node => {
      const nodeIR = {
        id: node.id,
        type: this.nodeTypeMap[node.data.nodeType] || node.data.nodeType,
        name: node.data.label || node.id,
        properties: {
          ...(node.data || {}),
          nodeId: node.id,
          nodeLabel: node.data.label || node.id
        },
        position: { x: node.position.x, y: node.position.y }
      };
      nodeMap.set(node.id, nodeIR);
      ir.nodes.push(nodeIR);
    });

    edges.forEach(edge => {
      const sourceNode = nodeMap.get(edge.source);
      const targetNode = nodeMap.get(edge.target);
      
      ir.edges.push({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        label: edge.label,
        isDefault: edge.sourceHandle === 'default' || !edge.sourceHandle
      });
    });

    this.analyzeTriggers(ir, nodeMap);
    this.analyzeOutputs(ir, nodeMap);
    this.extractVariables(ir, nodeMap);

    return ir;
  }

  analyzeTriggers(ir, nodeMap) {
    const startNodes = ir.nodes.filter(n => n.type === 'Start');
    startNodes.forEach(startNode => {
      const outgoingEdges = ir.edges.filter(e => e.source === startNode.id);
      outgoingEdges.forEach(edge => {
        const targetNode = nodeMap.get(edge.target);
        if (targetNode) {
          ir.triggers.push({
            type: 'workflow_start',
            targetNodeId: targetNode.id,
            targetNodeName: targetNode.name
          });
        }
      });
    });

    const webhookNodes = ir.nodes.filter(n => n.type === 'Webhook');
    webhookNodes.forEach(node => {
      ir.triggers.push({
        type: 'webhook',
        endpoint: node.properties.endpoint || '/trigger',
        method: node.properties.method || 'POST',
        targetNodeId: node.id,
        targetNodeName: node.name
      });
    });
  }

  analyzeOutputs(ir, nodeMap) {
    const endNodes = ir.nodes.filter(n => n.type === 'End');
    endNodes.forEach(endNode => {
      const incomingEdges = ir.edges.filter(e => e.target === endNode.id);
      incomingEdges.forEach(edge => {
        const sourceNode = nodeMap.get(edge.source);
        if (sourceNode) {
          ir.outputs.push({
            sourceNodeId: sourceNode.id,
            sourceNodeName: sourceNode.name,
            outputType: sourceNode.properties.outputType || 'result'
          });
        }
      });
    });
  }

  extractVariables(ir, nodeMap) {
    ir.nodes.forEach(node => {
      if (node.properties.variables) {
        Object.keys(node.properties.variables).forEach(key => {
          const existingVar = ir.variables.find(v => v.name === key);
          if (!existingVar) {
            ir.variables.push({
              name: key,
              value: node.properties.variables[key],
              sourceNode: node.id
            });
          }
        });
      }
    });
  }

  irToArgoYAML(ir) {
    const workflow = {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'Workflow',
      metadata: {
        generateName: `flow-c-workflow-`,
        labels: {
          'flow-c/version': ir.version,
          'flow-c/node-count': ir.metadata.nodeCount.toString()
        },
        annotations: {
          'flow-c/generated-at': ir.metadata.createdAt
        }
      },
      spec: {
        entrypoint: 'main',
        arguments: {
          parameters: ir.variables.map(v => ({
            name: v.name,
            value: v.value
          }))
        },
        templates: [],
        artifactRepository: {
          s3: {
            bucket: 'argo-artifacts',
            endpoint: 'minio:9000',
            insecure: true,
            accessKeySecret: {
              name: 'my-minio-secret',
              key: 'accesskey'
            },
            secretKeySecret: {
              name: 'my-minio-secret',
              key: 'secretkey'
            }
          }
        }
      }
    };

    const templateMap = new Map();
    
    ir.nodes.forEach(node => {
      if (node.type === 'Start') return;
      if (node.type === 'End') return;

      const template = this.createArgoTemplate(node);
      templateMap.set(node.id, template.name);
      workflow.spec.templates.push(template);
    });

    const mainTemplate = this.createArgoMainTemplate(ir, templateMap);
    workflow.spec.templates.unshift(mainTemplate);

    return dump(workflow);
  }

  createArgoTemplate(node) {
    const templateName = node.id.toLowerCase().replace(/[^a-z0-9]/g, '-');

    // ===== 内置通用节点处理 =====
    const builtinNodeTypes = ['DataFetch', 'FeatureExtract', 'ModelInference', 'DataSink', 'LLMService'];
    if (builtinNodeTypes.includes(node.type)) {
      return this.createBuiltinNodeTemplate(node, templateName);
    }

    if (node.type === 'Condition') {
      return {
        name: templateName,
        dag: {
          tasks: [
            {
              name: 'condition-check',
              template: 'condition-check-template',
              arguments: {
                parameters: [
                  { name: 'condition', value: node.properties.expression }
                ]
              }
            }
          ]
        }
      };
    }

    if (node.type === 'Delay') {
      return {
        name: templateName,
        suspend: {
          duration: node.properties.duration || '1m'
        }
      };
    }

    const template = {
      name: templateName,
      container: {
        image: node.properties.image || 'python:3.9',
        command: ['python', '-c'],
        args: [this.generateCommand(node)],
        resources: {
          limits: {
            cpu: node.properties.cpu || '1',
            memory: node.properties.memory || '512Mi'
          },
          requests: {
            cpu: node.properties.cpuRequest || '100m',
            memory: node.properties.memoryRequest || '256Mi'
          }
        }
      }
    };

    if (node.properties.gpu && node.properties.gpu > 0) {
      template.container.resources.limits['nvidia.com/gpu'] = node.properties.gpu.toString();
      template.container.resources.requests['nvidia.com/gpu'] = node.properties.gpu.toString();
    }

    if (node.properties.env) {
      template.container.env = Object.entries(node.properties.env).map(([key, value]) => ({
        name: key,
        value: value.toString()
      }));
    }

    const inputArtifacts = [];
    const outputArtifacts = [];

    if (node.artifacts) {
      node.artifacts.forEach((artifact, index) => {
        const artifactName = artifact.name || `artifact-${index}`;
        
        if (artifact.type === 'input' || artifact.type === 'inputOutput') {
          inputArtifacts.push({
            name: artifactName,
            path: artifact.path || `/tmp/${artifactName}`,
            s3: {
              bucket: artifact.bucket || 'argo-artifacts',
              key: artifact.key || `${ir.metadata.workflowName || 'workflow'}/${artifactName}`,
              endpoint: 'minio:9000',
              insecure: true
            }
          });
        }
        
        if (artifact.type === 'output' || artifact.type === 'inputOutput') {
          outputArtifacts.push({
            name: artifactName,
            path: artifact.path || `/tmp/${artifactName}`,
            s3: {
              bucket: artifact.bucket || 'argo-artifacts',
              key: artifact.key || `${ir.metadata.workflowName || 'workflow'}/${artifactName}-output`,
              endpoint: 'minio:9000',
              insecure: true
            }
          });
        }
      });
    }

    if (node.properties.artifacts) {
      node.properties.artifacts.forEach((artifact, index) => {
        const artifactName = artifact.name || `artifact-${index}`;
        
        if (!inputArtifacts.find(a => a.name === artifactName)) {
          inputArtifacts.push({
            name: artifactName,
            path: artifact.path || `/tmp/${artifactName}`,
            s3: {
              bucket: artifact.bucket || 'argo-artifacts',
              key: artifact.key,
              endpoint: 'minio:9000',
              insecure: true
            }
          });
        }
      });
    }

    if (inputArtifacts.length > 0) {
      template.inputs = { artifacts: inputArtifacts };
    }
    
    if (outputArtifacts.length > 0) {
      template.outputs = { artifacts: outputArtifacts };
    }

    return template;
  }

  generateCommand(node) {
    switch (node.type) {
      case 'ModelTraining':
        return `print('Training model: ${node.name}'); import time; time.sleep(5); print('Training completed')`;
      case 'DataProcessing':
        return `print('Processing data from: ${node.properties.dataSource || 'default'}'); import time; time.sleep(3); print('Data processing completed')`;
      case 'Task':
        return node.properties.command || "print('Task executed')";
      case 'HTTP':
        return `import requests; r = requests.request('${node.properties.method || 'GET'}', '${node.properties.url || 'http://localhost'}'); print(r.text)`;
      case 'Artifact':
        return `print('Artifact operation: ${node.properties.operation || 'upload'}'); import time; time.sleep(2); print('Artifact operation completed')`;
      default:
        return `print('Executing ${node.type}: ${node.name}')`;
    }
  }

  /**
   * 创建内置通用节点的Argo模板
   * 支持数据读入、特征提取、模型推理、结果输出四种内置节点
   */
  createBuiltinNodeTemplate(node, templateName) {
    const props = node.properties || {};
    const image = props.image || 'flow-c/builtin-node:latest';

    // 根据节点类型选择脚本和参数
    let scriptName;
    let args;

    switch (node.type) {
      case 'DataFetch':
        // 数据读入节点
        scriptName = 'data_fetch.py';
        args = this.buildDataFetchArgs(props);
        break;

      case 'FeatureExtract':
        // 特征提取节点
        scriptName = 'feature_extract.py';
        args = this.buildFeatureExtractArgs(props);
        break;

      case 'ModelInference':
        // 模型推理节点
        scriptName = 'model_inference.py';
        args = this.buildModelInferenceArgs(props);
        break;

      case 'DataSink':
        // 结果输出节点
        scriptName = 'data_sink.py';
        args = this.buildDataSinkArgs(props);
        break;

      case 'LLMService':
        // LLM大模型服务节点
        scriptName = 'llm_inference.py';
        args = this.buildLLMServiceArgs(props);
        break;

      default:
        throw new Error(`Unknown builtin node type: ${node.type}`);
    }

    const template = {
      name: templateName,
      container: {
        image: image,
        command: ['python', scriptName],
        args: args,
        resources: {
          limits: {
            cpu: props.cpu || '500m',
            memory: props.memory || '512Mi'
          },
          requests: {
            cpu: props.cpuRequest || '100m',
            memory: props.memoryRequest || '256Mi'
          }
        }
      }
    };

    // GPU支持
    if (props.gpuEnabled || props.gpu > 0) {
      template.container.resources.limits['nvidia.com/gpu'] = (props.gpu || 1).toString();
      template.container.resources.requests['nvidia.com/gpu'] = (props.gpu || 1).toString();
    }

    // 环境变量
    if (props.env) {
      template.container.env = Object.entries(props.env).map(([key, value]) => ({
        name: key,
        value: value.toString()
      }));
    }

    // Secrets引用
    if (props.credentialsSecret) {
      template.container.env.push({
        name: 'CREDENTIALS_SECRET',
        valueFrom: {
          secretKeyRef: {
            name: props.credentialsSecret.name,
            key: props.credentialsSecret.key
          }
        }
      });
    }

    return template;
  }

  /**
   * 构建数据读入节点参数
   */
  buildDataFetchArgs(props) {
    const args = [];

    // 必填参数
    args.push('--source', props.source || 'minio');
    args.push('--path', props.path || '');

    // 可选参数
    if (props.format) args.push('--format', props.format);
    args.push('--output', props.outputPath || '/outputs/data.json');

    // 配置参数
    if (props.config) {
      const configJson = JSON.stringify(props.config);
      args.push('--config', configJson);
    }

    // 自定义脚本
    if (props.customScript) {
      args.push('--custom-script', props.customScript);
      if (props.customFunction) args.push('--custom-function', props.customFunction);
    }

    return args;
  }

  /**
   * 构建特征提取节点参数
   */
  buildFeatureExtractArgs(props) {
    const args = [];

    // 必填参数
    args.push('--type', props.featureType || 'image');
    args.push('--input', props.inputPath || '/inputs/data.json');
    args.push('--output', props.outputPath || '/outputs/features.json');

    // 可选参数
    if (props.method) args.push('--method', props.method);
    if (props.dimension) args.push('--dimension', props.dimension.toString());

    // 配置参数
    if (props.config) {
      const configJson = JSON.stringify(props.config);
      args.push('--config', configJson);
    }

    // 自定义脚本
    if (props.customScript) {
      args.push('--custom-script', props.customScript);
      if (props.customFunction) args.push('--custom-function', props.customFunction);
    }

    return args;
  }

  /**
   * 构建模型推理节点参数
   */
  buildModelInferenceArgs(props) {
    const args = [];

    // 必填参数
    args.push('--type', props.inferenceType || 'triton');
    args.push('--model', props.modelName || '');
    args.push('--input', props.inputPath || '/inputs/features.json');
    args.push('--output', props.outputPath || '/outputs/predictions.json');

    // 可选参数
    if (props.version) args.push('--version', props.version);

    // 配置参数
    const config = {
      server: props.tritonUrl || props.serverUrl,
      algorithm: props.algorithm,
      modelPath: props.modelPath,
      params: props.params,
      ...props.config
    };
    args.push('--config', JSON.stringify(config));

    // 自定义脚本
    if (props.customScript) {
      args.push('--custom-script', props.customScript);
      if (props.customFunction) args.push('--custom-function', props.customFunction);
    }

    return args;
  }

  /**
   * 构建结果输出节点参数
   */
  buildDataSinkArgs(props) {
    const args = [];
    const destination = props.destination || 'minio';

    // 必填参数
    args.push('--destination', destination);
    args.push('--input', props.inputPath || '/inputs/result.json');

    // 可选参数
    if (props.outputPath) args.push('--path', props.outputPath);
    if (props.format) args.push('--format', props.format);

    // 配置参数
    const config = {
      bucket: props.bucket,
      object: props.objectKey,
      url: destination === 'frontend'
        ? (props.url || 'http://host.docker.internal:8080/v1/ui-results')
        : props.url,
      nodeId: props.nodeId,
      label: props.label || props.nodeLabel,
      method: props.method,
      headers: props.headers,
      topic: props.topic,
      broker: props.broker,
      table: props.table,
      host: props.host,
      port: props.port,
      database: props.database,
      user: props.user,
      password: props.password,
      retryTimes: props.retryTimes,
      timeout: props.timeout,
      ...props.config
    };
    args.push('--config', JSON.stringify(config));

    // 自定义脚本
    if (props.customScript) {
      args.push('--custom-script', props.customScript);
      if (props.customFunction) args.push('--custom-function', props.customFunction);
    }

    return args;
  }

  /**
   * 构建LLM服务节点参数
   */
  buildLLMServiceArgs(props) {
    const args = [];
    const apiBaseUrl = props.baseUrl || props.apiConfig?.baseUrl;
    const apiKey = props.apiKey || props.apiConfig?.apiKey;
    const apiKeyEnv = props.apiKeyEnv || props.apiConfig?.apiKeyEnv;
    const model = props.modelConfig?.model || props.model || 'Qwen/Qwen2.5-7B-Instruct';
    const temperature = props.modelConfig?.temperature ?? props.temperature ?? 0.7;
    const maxTokens = props.modelConfig?.maxTokens ?? props.maxTokens ?? 2048;
    const topP = props.modelConfig?.topP ?? props.topP ?? 1.0;
    const frequencyPenalty = props.modelConfig?.frequencyPenalty ?? props.frequencyPenalty ?? 0;
    const presencePenalty = props.modelConfig?.presencePenalty ?? props.presencePenalty ?? 0;

    // 服务提供商
    args.push('--provider', props.serviceType || 'siliconflow');

    // API配置
    if (apiBaseUrl) args.push('--base-url', apiBaseUrl);
    if (apiKey) args.push('--api-key', apiKey);
    if (apiKeyEnv) args.push('--api-key-env', apiKeyEnv);

    // 直连服务配置
    if (props.directConfig) {
      args.push('--host', props.directConfig.host || 'localhost');
      args.push('--port', (props.directConfig.port || 8000).toString());
      args.push('--protocol', props.directConfig.protocol || 'http');
    }

    // 预设服务配置
    if (props.presets) {
      const presetType = props.serviceType;
      if (props.presets[presetType]) {
        const preset = props.presets[presetType];
        if (preset.apiKey) args.push('--api-key', preset.apiKey);
        if (preset.model) args.push('--model', preset.model);
        if (preset.host) args.push('--host', preset.host);
        if (preset.port) args.push('--port', preset.port.toString());
      }
    }

    // 模型配置
    args.push('--model', model);
    args.push('--temperature', temperature.toString());
    args.push('--max-tokens', maxTokens.toString());
    args.push('--top-p', topP.toString());
    args.push('--frequency-penalty', frequencyPenalty.toString());
    args.push('--presence-penalty', presencePenalty.toString());

    // 输入输出
    args.push('--prompt', props.prompt || '');
    if (props.systemPrompt) args.push('--system-prompt', props.systemPrompt);
    args.push('--input', props.inputPath || '/inputs/prompt.json');
    args.push('--output', props.outputPath || '/outputs/response.json');

    // 多模态配置
    if (props.multimodal && props.multimodal.enabled) {
      if (props.image) args.push('--image', props.image);
      if (props.imageBase64) args.push('--image-base64', props.imageBase64);
      args.push('--image-detail', props.multimodal.imageDetail || 'auto');
    }

    // 请求配置
    if (props.requestConfig) {
      args.push('--timeout', (props.requestConfig.timeout || 60).toString());
      args.push('--retry-times', (props.requestConfig.retryTimes || 3).toString());
      args.push('--retry-delay', (props.requestConfig.retryDelay || 1).toString());
    }

    return args;
  }

  createArgoMainTemplate(ir, templateMap) {
    const steps = [];
    const visited = new Set();
    
    const buildSteps = (nodeId, stepList, parentArtifacts = []) => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);

      const node = ir.nodes.find(n => n.id === nodeId);
      if (!node || node.type === 'Start' || node.type === 'End') return;

      const templateName = templateMap.get(nodeId);
      if (templateName) {
        const step = {
          name: templateName,
          template: templateName
        };

        const stepArguments = {};
        
        if (node.properties.arguments) {
          stepArguments.parameters = Object.entries(node.properties.arguments).map(([key, value]) => ({
            name: key,
            value: value.toString()
          }));
        }

        const inputArtifacts = [];
        
        if (parentArtifacts.length > 0) {
          parentArtifacts.forEach(artifact => {
            inputArtifacts.push({
              name: artifact.name,
              from: artifact.from,
              path: artifact.path
            });
          });
        }

        const nodeOutputArtifacts = node.artifacts?.filter(a => a.type === 'output' || a.type === 'inputOutput') || [];
        const stepArtifacts = [];
        nodeOutputArtifacts.forEach(artifact => {
          stepArtifacts.push({
            name: artifact.name,
            path: artifact.path || `/tmp/${artifact.name}`,
            s3: {
              bucket: artifact.bucket || 'argo-artifacts',
              key: artifact.key || `${ir.metadata.workflowName || 'workflow'}/${templateName}/${artifact.name}`
            }
          });
        });

        if (inputArtifacts.length > 0) {
          stepArguments.artifacts = inputArtifacts;
        }
        
        if (stepArtifacts.length > 0) {
          step.outputs = { artifacts: stepArtifacts };
        }

        if (Object.keys(stepArguments).length > 0) {
          step.arguments = stepArguments;
        }

        stepList.push(step);
      }

      const outgoingEdges = ir.edges.filter(e => e.source === nodeId);
      const nodeOutputArtifactNames = (node.artifacts?.filter(a => a.type === 'output' || a.type === 'inputOutput') || []).map(a => a.name);
      
      if (outgoingEdges.length === 1) {
        const nextNodeId = outgoingEdges[0].target;
        const edgeArtifacts = outgoingEdges[0].artifacts || [];
        const artifactsToPass = nodeOutputArtifactNames.map(name => ({
          name,
          from: `{{steps.${templateName}.outputs.artifacts.${name}}}`,
          path: `/tmp/${name}`
        }));
        buildSteps(nextNodeId, stepList, artifactsToPass);
      } else if (outgoingEdges.length > 1) {
        const parallelSteps = [];
        outgoingEdges.forEach(edge => {
          const branchSteps = [];
          const edgeArtifacts = edge.artifacts || [];
          const artifactsToPass = nodeOutputArtifactNames.map(name => ({
            name,
            from: `{{steps.${templateName}.outputs.artifacts.${name}}}`,
            path: `/tmp/${name}`
          }));
          buildSteps(edge.target, branchSteps, artifactsToPass);
          if (branchSteps.length > 0) {
            parallelSteps.push(branchSteps);
          }
        });
        if (parallelSteps.length > 0) {
          stepList.push({
            name: 'parallel',
            parallel: parallelSteps
          });
        }
      }
    };

    const startNode = ir.nodes.find(n => n.type === 'Start');
    if (startNode) {
      const outgoingEdges = ir.edges.filter(e => e.source === startNode.id);
      outgoingEdges.forEach(edge => {
        buildSteps(edge.target, steps);
      });
    } else {
      const firstNode = ir.nodes.find(n => n.type !== 'End');
      if (firstNode) {
        buildSteps(firstNode.id, steps);
      }
    }

    return {
      name: 'main',
      steps: [steps]
    };
  }

  irToTemporalCode(ir) {
    let code = `import { NativeConnection, Worker } from '@temporalio/worker';\n`;
    code += `import { WorkflowClient } from '@temporalio/client';\n`;
    code += `import { defineWorkflow, defineActivity, sleep } from '@temporalio/workflow';\n`;
    code += `import * as wf from '@temporalio/workflow';\n\n`;

    const activities = ir.nodes
      .filter(n => n.type !== 'Start' && n.type !== 'End' && n.type !== 'Condition')
      .map(node => this.generateTemporalActivity(node));
    
    code += activities.join('\n');
    code += this.generateTemporalWorkflow(ir);
    code += this.generateTemporalWorker(ir);

    return code;
  }

  generateTemporalActivity(node) {
    const activityName = node.id.replace(/[^a-z0-9]/gi, '_');
    let code = `export async function ${activityName}(input) {\n`;

    switch (node.type) {
      case 'ModelTraining':
        code += `  console.log('Training model: ${node.name}');\n`;
        code += `  console.log('GPU Enabled: ${node.properties.gpu ? 'Yes' : 'No'}');\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, ${node.properties.duration || 5000}));\n`;
        code += `  return { status: 'completed', modelName: '${node.name}' };\n`;
        break;
      case 'DataProcessing':
        code += `  console.log('Processing data from: ${node.properties.dataSource || 'default'}');\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, ${node.properties.duration || 2000}));\n`;
        code += `  return { status: 'completed', recordsProcessed: 1000 };\n`;
        break;
      case 'Delay':
        code += `  const duration = ${node.properties.duration || '60'};\n`;
        code += `  console.log('Waiting for', duration, 'seconds');\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, duration * 1000));\n`;
        code += `  return { status: 'completed' };\n`;
        break;
      case 'HTTP':
        code += `  const axios = require('axios');\n`;
        code += `  const response = await axios.${node.properties.method?.toLowerCase() || 'get'}(\n`;
        code += `    '${node.properties.url || 'http://localhost'}',\n`;
        code += `    ${node.properties.body ? JSON.stringify(node.properties.body) : '{}'}\n`;
        code += `  );\n`;
        code += `  return response.data;\n`;
        break;
      case 'Artifact':
        code += `  console.log('${node.properties.operation || 'Uploading'} artifact: ${node.properties.path}');\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 1000));\n`;
        code += `  return { status: 'completed', path: '${node.properties.path || 'artifact/path'}' };\n`;
        break;
      case 'HumanTask':
        code += `  console.log('Creating human task: ${node.name}');\n`;
        code += `  console.log('Assignee: ${node.properties.assignee || 'Unassigned'}');\n`;
        code += `  const task = {\n`;
        code += `    id: 'task-' + Date.now(),\n`;
        code += `    name: '${node.name}',\n`;
        code += `    assignee: '${node.properties.assignee || ''}',\n`;
        code += `    status: 'pending',\n`;
        code += `    createdAt: new Date().toISOString()\n`;
        code += `  };\n`;
        code += `  console.log('Human task created, waiting for approval...');\n`;
        code += `  return task;\n`;
        break;
      case 'Saga':
        code += `  console.log('Starting Saga transaction: ${node.name}');\n`;
        code += `  return { status: 'started', sagaId: 'saga-' + Date.now() };\n`;
        break;

      // ===== 内置通用节点 =====
      case 'DataFetch':
        code += `  console.log('Data Fetch: ${node.name}');\n`;
        code += `  console.log('Source: ${node.properties.source || 'minio'}');\n`;
        code += `  console.log('Path: ${node.properties.path || ''}');\n`;
        code += `  // 模拟数据读取\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 1000));\n`;
        code += `  const fetchData = {\n`;
        code += `    source: '${node.properties.source || 'minio'}',\n`;
        code += `    path: '${node.properties.path || ''}',\n`;
        code += `    format: '${node.properties.format || 'json'}',\n`;
        code += `    records: 100\n`;
        code += `  };\n`;
        code += `  return { status: 'success', data: fetchData };\n`;
        break;

      case 'FeatureExtract':
        code += `  console.log('Feature Extract: ${node.name}');\n`;
        code += `  console.log('Type: ${node.properties.featureType || 'image'}');\n`;
        code += `  console.log('Method: ${node.properties.method || 'cnn'}');\n`;
        code += `  const dimension = ${node.properties.dimension || 512};\n`;
        code += `  // 模拟特征提取\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 2000));\n`;
        code += `  const features = Array(dimension).fill(0).map(() => Math.random());\n`;
        code += `  return { status: 'success', features, dimension };\n`;
        break;

      case 'ModelInference':
        code += `  console.log('Model Inference: ${node.name}');\n`;
        code += `  console.log('Type: ${node.properties.inferenceType || 'triton'}');\n`;
        code += `  console.log('Model: ${node.properties.modelName || ''}');\n`;
        code += `  // 模拟模型推理\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 500));\n`;
        code += `  const predictions = [0.1, 0.3, 0.5, 0.2];\n`;
        code += `  const confidence = Math.max(...predictions);\n`;
        code += `  return { status: 'success', predictions, confidence, model: '${node.properties.modelName}' };\n`;
        break;

      case 'DataSink':
        code += `  console.log('Data Sink: ${node.name}');\n`;
        code += `  console.log('Destination: ${node.properties.destination || 'minio'}');\n`;
        code += `  // 模拟数据输出\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 500));\n`;
        code += `  return { status: 'success', destination: '${node.properties.destination}' };\n`;
        break;

      case 'LLMService':
        code += `  console.log('LLM Service: ${node.name}');\n`;
        code += `  console.log('Provider: ${node.properties.serviceType || 'siliconflow'}');\n`;
        code += `  console.log('Model: ${node.properties.modelConfig?.model || node.properties.model || 'unknown'}');\n`;
        code += `  // 模拟LLM调用\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 2000));\n`;
        code += `  const llmResponse = {\n`;
        code += `    response: '这是模拟的LLM响应内容',\n`;
        code += `    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },\n`;
        code += `    model: '${node.properties.modelConfig?.model || node.properties.model}',\n`;
        code += `    provider: '${node.properties.serviceType}'\n`;
        code += `  };\n`;
        code += `  return { status: 'success', ...llmResponse };\n`;
        break;

      default:
        code += `  console.log('Executing ${node.type}: ${node.name}');\n`;
        code += `  await new Promise(resolve => setTimeout(resolve, 1000));\n`;
        code += `  return { status: 'completed' };\n`;
    }

    code += `}\n\n`;
    return code;
  }

  generateTemporalWorkflow(ir) {
    const activityNames = ir.nodes
      .filter(n => n.type !== 'Start' && n.type !== 'End' && n.type !== 'Condition' && n.type !== 'Signal')
      .map(n => n.id.replace(/[^a-z0-9]/gi, '_'));

    const sagaNodes = ir.nodes.filter(n => n.type === 'Saga');
    const humanTaskNodes = ir.nodes.filter(n => n.type === 'HumanTask');
    const signalNodes = ir.nodes.filter(n => n.type === 'Signal');

    let code = `const ${ir.metadata.nodeCount > 0 ? 'workflow' : 'emptyWorkflow'} = defineWorkflow(async () => {\n`;
    code += `  console.log('Workflow started at:', new Date().toISOString());\n\n`;

    if (humanTaskNodes.length > 0 || signalNodes.length > 0) {
      code += `  const signalResults = {};\n`;
      code += `  const signalDefinitions = {};\n\n`;
      
      signalNodes.forEach(signalNode => {
        const signalName = signalNode.properties.signalName || signalNode.id;
        code += `  signalDefinitions['${signalName}'] = wf.defineSignal('${signalName}');\n`;
      });
      
      humanTaskNodes.forEach(humanTaskNode => {
        const signalName = `approval_${humanTaskNode.id}`;
        code += `  signalDefinitions['${signalName}'] = wf.defineSignal('${signalName}');\n`;
      });
      
      code += `\n`;
    }

    if (sagaNodes.length > 0) {
      code += `  const sagaCompensations = [];\n`;
      code += `  const sagaStatus = { completed: [], failed: [] };\n\n`;
    }

    const visited = new Set();
    const sagaCompensationStack = [];
    
    const generateWorkflowLogic = (nodeId, inSaga = false) => {
      if (visited.has(nodeId)) return '';
      visited.add(nodeId);

      const node = ir.nodes.find(n => n.id === nodeId);
      if (!node || node.type === 'Start' || node.type === 'End') return '';

      let logic = '';

      if (node.type === 'Condition') {
        logic += `  if (${node.properties.expression || 'true'}) {\n`;
        const trueEdges = ir.edges.filter(e => e.source === nodeId && e.sourceHandle === 'true');
        if (trueEdges.length > 0) {
          logic += generateWorkflowLogic(trueEdges[0].target, inSaga);
        }
        logic += `  } else {\n`;
        const falseEdges = ir.edges.filter(e => e.source === nodeId && e.sourceHandle === 'false');
        if (falseEdges.length > 0) {
          logic += generateWorkflowLogic(falseEdges[0].target, inSaga);
        }
        logic += `  }\n\n`;
        return logic;
      }

      if (node.type === 'HumanTask') {
        const signalName = `approval_${node.id}`;
        logic += `  console.log('Waiting for human approval: ${node.name}');\n`;
        logic += `  const ${node.id}Approval = await Promise.race([\n`;
        logic += `    wf.waitForSignal(signalDefinitions['${signalName}']),\n`;
        logic += `    (async () => {\n`;
        logic += `      await wf.sleep('${node.properties.timeout || 86400} seconds');\n`;
        logic += `      return { status: 'timeout', reason: 'Approval timeout' };\n`;
        logic += `    })()\n`;
        logic += `  ]);\n`;
        logic += `  console.log('Approval result:', ${node.id}Approval);\n\n`;
        
        const approvedEdges = ir.edges.filter(e => e.source === nodeId && e.sourceHandle === 'approved');
        const rejectedEdges = ir.edges.filter(e => e.source === nodeId && e.sourceHandle === 'rejected');
        
        logic += `  if (${node.id}Approval.status === 'approved') {\n`;
        if (approvedEdges.length > 0) {
          logic += generateWorkflowLogic(approvedEdges[0].target, inSaga);
        }
        logic += `  } else {\n`;
        if (rejectedEdges.length > 0) {
          logic += generateWorkflowLogic(rejectedEdges[0].target, inSaga);
        } else {
          logic += `    throw new Error('Approval rejected or timed out');\n`;
        }
        logic += `  }\n\n`;
        return logic;
      }

      if (node.type === 'Signal') {
        const signalName = node.properties.signalName || node.id;
        logic += `  console.log('Waiting for signal: ${signalName}');\n`;
        logic += `  signalResults['${signalName}'] = await Promise.race([\n`;
        logic += `    wf.waitForSignal(signalDefinitions['${signalName}']),\n`;
        logic += `    (async () => {\n`;
        logic += `      await wf.sleep('${node.properties.timeout || 3600} seconds');\n`;
        logic += `      return { status: 'timeout' };\n`;
        logic += `    })()\n`;
        logic += `  ]);\n`;
        logic += `  console.log('Signal received:', signalResults['${signalName}']);\n\n`;
        
        const outgoingEdges = ir.edges.filter(e => e.source === nodeId);
        if (outgoingEdges.length > 0) {
          logic += generateWorkflowLogic(outgoingEdges[0].target, inSaga);
        }
        return logic;
      }

      if (node.type === 'Saga') {
        logic += `  console.log('Starting Saga transaction: ${node.name}');\n`;
        logic += `  const sagaStart = Date.now();\n\n`;
        
        const sagaChildren = [];
        const collectSagaChildren = (currentId) => {
          const childEdges = ir.edges.filter(e => e.source === currentId);
          childEdges.forEach(edge => {
            const childNode = ir.nodes.find(n => n.id === edge.target);
            if (childNode && childNode.type !== 'End' && !sagaChildren.includes(childNode.id)) {
              sagaChildren.push(childNode.id);
              collectSagaChildren(childNode.id);
            }
          });
        };
        collectSagaChildren(nodeId);
        
        sagaChildren.forEach(childId => {
          sagaCompensationStack.push(childId);
        });
        
        logic += `  try {\n`;
        
        const outgoingEdges = ir.edges.filter(e => e.source === nodeId);
        if (outgoingEdges.length > 0) {
          logic += `    ${generateWorkflowLogic(outgoingEdges[0].target, true).split('\n').map(line => '    ' + line).join('\n')}`;
        }
        
        logic += `    sagaStatus.completed.push('${node.name}');\n`;
        logic += `    console.log('Saga completed successfully:', ${node.name});\n`;
        logic += `  } catch (error) {\n`;
        logic += `    console.log('Saga failed, starting compensation:', error.message);\n`;
        logic += `    sagaStatus.failed.push('${node.name}');\n`;
        
        logic += `    for (const step of sagaCompensationStack.reverse()) {\n`;
        logic += `      try {\n`;
        logic += `        console.log('Compensating step:', step);\n`;
        logic += `        await wf.executeActivity(\n`;
        logic += `          compensate_${node.id},\n`;
        logic += `          { step, error: error.message },\n`;
        logic += `          { scheduleToCloseTimeout: '5 minutes' }\n`;
        logic += `        );\n`;
        logic += `      } catch (compError) {\n`;
        logic += `        console.log('Compensation failed for step:', step, compError.message);\n`;
        logic += `      }\n`;
        logic += `    }\n`;
        logic += `    throw error;\n`;
        logic += `  }\n\n`;
        
        return logic;
      }

      const activityName = node.id.replace(/[^a-z0-9]/gi, '_');
      
      if (inSaga) {
        logic += `  sagaCompensations.push({ step: '${node.name}', activity: '${activityName}' });\n`;
      }
      
      logic += `  const ${activityName}Result = await wf.executeActivity(\n`;
      logic += `    ${activityName},\n`;
      logic += `    ${JSON.stringify(node.properties.input || {})},\n`;
      logic += `    { \n`;
      logic += `      scheduleToCloseTimeout: '${node.properties.timeout || '30 minutes'}',\n`;
      logic += `      retry: { maximumAttempts: ${node.properties.retries || 3} }\n`;
      logic += `    }\n`;
      logic += `  );\n`;
      logic += `  console.log('${node.name} completed:', ${activityName}Result);\n\n`;

      const outgoingEdges = ir.edges.filter(e => e.source === nodeId);
      if (outgoingEdges.length === 1) {
        logic += generateWorkflowLogic(outgoingEdges[0].target, inSaga);
      } else if (outgoingEdges.length > 1) {
        logic += `  const parallelResults = await Promise.all([\n`;
        outgoingEdges.forEach(edge => {
          const nextNode = ir.nodes.find(n => n.id === edge.target);
          if (nextNode && nextNode.type !== 'End' && nextNode.type !== 'Condition') {
            const nextActivityName = nextNode.id.replace(/[^a-z0-9]/gi, '_');
            logic += `    wf.executeActivity(${nextActivityName}, ${JSON.stringify(nextNode.properties.input || {})}, { scheduleToCloseTimeout: '30 minutes' }),\n`;
          }
        });
        logic += `  ]);\n`;
        logic += `  console.log('Parallel execution completed:', parallelResults);\n\n`;
      }

      return logic;
    };

    const startNode = ir.nodes.find(n => n.type === 'Start');
    if (startNode) {
      const outgoingEdges = ir.edges.filter(e => e.source === startNode.id);
      outgoingEdges.forEach(edge => {
        code += generateWorkflowLogic(edge.target);
      });
    }

    code += `  console.log('Workflow completed at:', new Date().toISOString());\n`;
    if (sagaNodes.length > 0) {
      code += `  return { status: 'completed', sagaStatus };\n`;
    } else {
      code += `  return { status: 'completed' };\n`;
    }
    code += `});\n\n`;

    code += `export async function executeWorkflow(input) {\n`;
    code += `  const client = new WorkflowClient({\n`;
    code += `    connection: await NativeConnection.connect({ address: 'localhost:7233' })\n`;
    code += `  });\n`;
    code += `  const handle = await client.start(workflow, {\n`;
    code += `    taskQueue: 'flow-c-queue',\n`;
    code += `    workflowId: 'flow-c-workflow-' + Date.now(),\n`;
    code += `    args: [input]\n`;
    code += `  });\n`;
    code += `  console.log('Workflow started with ID:', handle.workflowId);\n`;
    code += `  return await handle.result();\n`;
    code += `}\n\n`;

    return code;
  }

  generateTemporalWorker(ir) {
    const activityNames = ir.nodes
      .filter(n => n.type !== 'Start' && n.type !== 'End' && n.type !== 'Condition')
      .map(n => n.id.replace(/[^a-z0-9]/gi, '_'));

    let code = `export async function startWorker() {\n`;
    code += `  const connection = await NativeConnection.connect({ \n`;
    code += `    address: process.env.TEMPORAL_ADDRESS || 'localhost:7233'\n`;
    code += `  });\n`;
    code += `  const worker = await Worker.create({\n`;
    code += `    connection,\n`;
    code += `    taskQueue: 'flow-c-queue',\n`;
    code += `    workflows: [workflow],\n`;
    code += `    activities: { ${activityNames.join(', ')} },\n`;
    code += `    maxConcurrentTaskExecutionSize: 10\n`;
    code += `  });\n`;
    code += `  console.log('Worker started on task queue: flow-c-queue');\n`;
    code += `  await worker.run();\n`;
    code += `}\n\n`;
    code += `if (require.main === module) {\n`;
    code += `  startWorker().catch(err => {\n`;
    code += `    console.error('Worker failed:', err);\n`;
    code += `    process.exit(1);\n`;
    code += `  });\n`;
    code += `}\n`;

    return code;
  }

  irToEKuiperRule(ir) {
    const ruleGroups = ir.nodes.filter(n => n.type === 'RuleGroup');
    
    if (ruleGroups.length > 0) {
      return this.generateEKuiperRuleGroupCRD(ir);
    }

    const edgeNodes = ir.nodes.filter(n => 
      ['MQTT', 'HTTP', 'SQL', 'EdgeRule', 'DataProcessing', 'Filter', 'Alert', 'model-inference'].includes(n.type) || 
      n.properties.isEdge === true
    );

    if (edgeNodes.length === 0) {
      return JSON.stringify({
        error: 'No edge nodes found in workflow'
      }, null, 2);
    }

    const rules = edgeNodes.map(node => ({
      id: `rule-${node.id}`,
      name: node.name,
      sql: this.generateEKuiperSQL(node),
      actions: this.generateEKuiperActions(node),
      options: {
        isEventTime: node.properties.isEventTime || false,
        interval: node.properties.interval || '0',
        parallel: node.properties.parallel || false
      }
    }));

    return JSON.stringify({
      version: '1.0',
      created: ir.metadata.createdAt,
      rules: rules
    }, null, 2);
  }

  generateEKuiperRuleGroupCRD(ir) {
    const ruleGroups = ir.nodes.filter(n => n.type === 'RuleGroup');
    
    const crds = ruleGroups.map(group => {
      const groupEdges = ir.edges.filter(e => e.source === group.id);
      const childNodes = groupEdges.map(e => ir.nodes.find(n => n.id === e.target)).filter(Boolean);
      
      const rules = childNodes.map(node => ({
        id: `rule-${node.id}`,
        name: node.name,
        sql: this.generateEKuiperSQL(node),
        actions: this.generateEKuiperActions(node),
        options: {
          isEventTime: node.properties.isEventTime || false,
          interval: node.properties.interval || '0',
          parallel: node.properties.parallel || false
        }
      }));

      const inputs = [];
      const outputs = [];
      
      childNodes.forEach(node => {
        if (['MQTT', 'HTTP', 'rtsp'].includes(node.type.toLowerCase())) {
          inputs.push({
            id: `input-${node.id}`,
            type: node.type.toLowerCase(),
            topic: node.properties.topic || '',
            server: node.properties.mqttServer || 'tcp://emqx.flow-c.svc.cluster.local:1883'
          });
        }
        
        if (node.properties.outputTopic || node.properties.forwardToCloud || node.properties.sinkType) {
          outputs.push({
            id: `output-${node.id}`,
            type: node.properties.sinkType || 'mqtt',
            topic: node.properties.outputTopic || '',
            endpoint: node.properties.cloudEndpoint || ''
          });
        }
      });

      return {
        apiVersion: 'ekuiper.org/v1alpha1',
        kind: 'RuleGroup',
        metadata: {
          name: group.properties.name || group.id,
          namespace: 'flow-c',
          labels: {
            app: 'flow-c-edge',
            'app.kubernetes.io/name': group.properties.name || group.id
          }
        },
        spec: {
          selector: {
            matchLabels: {
              'edge.ekuiper.org/node': group.properties.nodeSelector || 'edge'
            }
          },
          replicas: group.properties.replicas || 1,
          rules: rules,
          inputs: inputs.length > 0 ? inputs : undefined,
          outputs: outputs.length > 0 ? outputs : undefined,
          resources: {
            limits: {
              memory: '256Mi',
              cpu: '500m'
            },
            requests: {
              memory: '128Mi',
              cpu: '100m'
            }
          },
          image: 'lfedge/ekuiper:latest',
          imagePullPolicy: 'IfNotPresent',
          serviceAccountName: 'ekuiper-operator',
          env: [
            {
              name: 'EKUIPER__BASIC__CONSOLELOG',
              value: 'true'
            },
            {
              name: 'EKUIPER__CONNECTORS__MQTT__DEFAULT__SERVER',
              value: 'tcp://emqx.flow-c.svc.cluster.local:1883'
            }
          ],
          dataVolume: {
            emptyDir: {}
          }
        }
      };
    });

    return JSON.stringify(crds.length === 1 ? crds[0] : crds, null, 2);
  }

  generateEKuiperSQL(node) {
    const nodeId = node.id.replace(/[^a-z0-9]/gi, '_');
    
    switch (node.type) {
      case 'MQTT':
      case 'rtsp':
        return `SELECT * FROM mqtt_${nodeId} WHERE topic = '${node.properties.topic || 'edge/data'}'`;
      case 'HTTP':
        return `SELECT * FROM http_${nodeId} WHERE method = '${node.properties.method || 'POST'}'`;
      case 'SQL':
        return node.properties.sql || 'SELECT * FROM stream';
      case 'DataProcessing': {
        const fields = node.properties.fields || ['*'];
        const source = node.properties.dataSource || 'stream';
        const condition = node.properties.condition ? ` WHERE ${node.properties.condition}` : '';
        return `SELECT ${fields.join(', ')} FROM ${source}${condition}`;
      }
      case 'Filter':
      case 'filter': {
        const condition = node.properties.condition || 'true';
        return `SELECT * FROM ${nodeId}_input WHERE ${condition}`;
      }
      case 'Alert':
      case 'alert':
        return `SELECT * FROM ${nodeId}_input`;
      case 'ModelTraining':
      case 'inference': {
        const modelName = node.properties.modelName || 'default_model';
        const confidence = node.properties.confidence || 0.5;
        return `SELECT *, infer('${modelName}', data) as result FROM ${nodeId}_input WHERE confidence > ${confidence}`;
      }
      case 'model-inference': {
        const modelName = node.properties.modelName || 'default_model';
        const tritonUrl = node.properties.tritonUrl || 'localhost:8001';
        const inputField = node.properties.inputField || 'data';
        const version = node.properties.version || '';
        const versionClause = version ? `, '${version}'` : '';
        
        return `SELECT *, triton_infer('${modelName}'${versionClause}, ${inputField}, '${tritonUrl}') as inference_result FROM ${nodeId}_input`;
      }
      default:
        return `SELECT * FROM edge_stream_${nodeId}`;
    }
  }

  generateEKuiperActions(node) {
    const actions = [];
    
    if (node.properties.outputTopic) {
      actions.push({
        id: 'mqtt-output',
        type: 'mqtt',
        properties: {
          server: node.properties.mqttServer || 'tcp://emqx.flow-c.svc.cluster.local:1883',
          topic: node.properties.outputTopic,
          qos: node.properties.qos || 1,
          retain: node.properties.retain || false
        }
      });
    }

    if (node.properties.forwardToCloud) {
      actions.push({
        id: 'cloud-forward',
        type: 'rest',
        properties: {
          url: node.properties.cloudEndpoint || 'http://argo-events-controller.flow-c.svc.cluster.local:12000/train',
          method: node.properties.method || 'POST',
          headers: { 'Content-Type': 'application/json' },
          timeout: node.properties.timeout || '5000'
        }
      });
    }

    if (node.properties.sinkType === 's3') {
      actions.push({
        id: 's3-output',
        type: 's3',
        properties: {
          bucket: node.properties.s3Bucket || 'edge-data',
          endpoint: node.properties.s3Endpoint || 'http://minio:9000',
          path: node.properties.s3Path || '/data',
          format: node.properties.format || 'json'
        }
      });
    }

    return actions.length > 0 ? actions : [{
      id: 'log',
      type: 'log',
      properties: {}
    }];
  }

  compile(nodes, edges, targetFormat) {
    const ir = this.canvasToIR(nodes, edges);
    
    const validation = validateIR(ir);
    if (!validation.valid) {
      throw new Error(`IR validation failed: ${validation.errors.join(', ')}`);
    }
    
    switch (targetFormat) {
      case 'argo':
        return this.irToArgoYAML(ir);
      case 'temporal':
        return this.irToTemporalCode(ir);
      case 'ekuiper':
        return this.irToEKuiperRule(ir);
      case 'ir':
        return JSON.stringify(ir, null, 2);
      default:
        throw new Error(`Unsupported format: ${targetFormat}`);
    }
  }

  getIRSchema() {
    return IR_SCHEMA;
  }

  validateIRStructure(ir) {
    return validateIR(ir);
  }

  /**
   * 智能混合编译
   * 根据节点类型自动选择执行引擎，生成混合部署包
   */
  compileHybrid(nodes, edges) {
    const ir = this.canvasToIR(nodes, edges);
    
    const validation = validateIR(ir);
    if (!validation.valid) {
      throw new Error(`IR validation failed: ${validation.errors.join(', ')}`);
    }
    
    // 分析节点分布
    const analysis = this.analyzeNodes(ir.nodes);
    
    // 生成混合部署包
    const deploymentPackage = {
      version: '1.0.0',
      createdAt: new Date().toISOString(),
      analysis: analysis,
      deployments: {}
    };
    
    // 云端工作流（Argo + Temporal）
    if (analysis.cloudNodes.length > 0) {
      const cloudIR = this.filterIRByNodes(ir, analysis.cloudNodes);
      
      // Argo工作流
      if (analysis.argoNodes.length > 0) {
        deploymentPackage.deployments.argo = {
          format: 'yaml',
          content: this.irToArgoYAML(cloudIR),
          description: '云端批处理和模型训练任务',
          nodes: analysis.argoNodes.map(n => n.id)
        };
      }
      
      // Temporal工作流（人工审批、长时间任务）
      if (analysis.temporalNodes.length > 0) {
        deploymentPackage.deployments.temporal = {
          format: 'javascript',
          content: this.irToTemporalCode(cloudIR),
          description: '人工审批和长时间运行任务',
          nodes: analysis.temporalNodes.map(n => n.id)
        };
      }
    }
    
    // 边缘规则（eKuiper）
    if (analysis.edgeNodes.length > 0) {
      const edgeIR = this.filterIRByNodes(ir, analysis.edgeNodes);
      deploymentPackage.deployments.ekuiper = {
        format: 'json',
        content: this.irToEKuiperRule(edgeIR),
        description: '边缘实时推理和流处理',
        nodes: analysis.edgeNodes.map(n => n.id)
      };
    }
    
    // 云边协同桥接配置
    if (analysis.cloudNodes.length > 0 && analysis.edgeNodes.length > 0) {
      deploymentPackage.deployments.bridge = this.generateBridgeConfig(ir, analysis);
    }
    
    return deploymentPackage;
  }

  /**
   * 分析节点分布，自动识别执行引擎
   */
  analyzeNodes(nodes) {
    const analysis = {
      cloudNodes: [],
      edgeNodes: [],
      argoNodes: [],
      temporalNodes: [],
      ekuiperNodes: []
    };
    
    // 节点类型到执行引擎的映射
    const engineMap = {
      // Argo专用节点（批处理、训练）
      argo: ['Task', 'ModelTraining', 'DataProcessing', 'Artifact', 'HTTP'],
      
      // Temporal专用节点（长时间、人工干预）
      temporal: ['HumanTask', 'Signal', 'Saga', 'Delay'],
      
      // eKuiper专用节点（边缘流处理）
      ekuiper: ['EdgeRule', 'Filter', 'Alert', 'Sink'],
      
      // 通用节点（根据区域判断）
      common: ['Start', 'End', 'Condition', 'Loop', 'Webhook']
    };
    
    nodes.forEach(node => {
      const type = node.type;
      
      // 判断是云端还是边缘节点
      // 边缘节点：根据类型或属性判断
      const isEdgeNode = engineMap.ekuiper.includes(type) || 
                         node.properties?.platform === 'edge' ||
                         node.properties?.zone === 'edge';
      
      if (isEdgeNode) {
        analysis.edgeNodes.push(node);
        analysis.ekuiperNodes.push(node);
      } else {
        // 云端节点
        analysis.cloudNodes.push(node);
        
        // 进一步判断是Argo还是Temporal
        if (engineMap.temporal.includes(type)) {
          analysis.temporalNodes.push(node);
        } else {
          // 默认云端任务使用Argo
          analysis.argoNodes.push(node);
        }
      }
    });
    
    return analysis;
  }

  /**
   * 根据节点列表过滤IR
   */
  filterIRByNodes(ir, targetNodes) {
    const nodeIds = new Set(targetNodes.map(n => n.id));
    
    return {
      ...ir,
      nodes: ir.nodes.filter(n => nodeIds.has(n.id)),
      edges: ir.edges.filter(e => 
        nodeIds.has(e.source) && nodeIds.has(e.target)
      )
    };
  }

  /**
   * 生成云边协同桥接配置
   */
  generateBridgeConfig(ir, analysis) {
    const bridgeConfig = {
      format: 'yaml',
      description: '云边协同桥接配置',
      content: {
        version: '1.0.0',
        bridges: []
      }
    };
    
    // 查找从云端到边缘的连线
    const cloudNodeIds = new Set(analysis.cloudNodes.map(n => n.id));
    const edgeNodeIds = new Set(analysis.edgeNodes.map(n => n.id));
    
    ir.edges.forEach(edge => {
      // 云端 → 边缘：模型下发
      if (cloudNodeIds.has(edge.source) && edgeNodeIds.has(edge.target)) {
        bridgeConfig.content.bridges.push({
          type: 'model-sync',
          from: 'cloud',
          to: 'edge',
          sourceNode: edge.source,
          targetNode: edge.target,
          protocol: 'mqtt',
          topic: `cloud/model/${edge.source}`
        });
      }
      
      // 边缘 → 云端：状态上报
      if (edgeNodeIds.has(edge.source) && cloudNodeIds.has(edge.target)) {
        bridgeConfig.content.bridges.push({
          type: 'status-report',
          from: 'edge',
          to: 'cloud',
          sourceNode: edge.source,
          targetNode: edge.target,
          protocol: 'mqtt',
          topic: `edge/status/${edge.source}`
        });
      }
    });
    
    return bridgeConfig;
  }
}

module.exports = WorkflowCompiler;
