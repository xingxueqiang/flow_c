/**
 * 内置通用节点定义
 * 
 * 这些节点是框架预定义的通用节点，用户可以直接引用而无需自己实现
 * 包括：数据读入、特征生成、模型服务、结果输出
 */

// 内置节点分类（合并到云端分类）
export const BUILTIN_CATEGORY = 'cloud';

// 内置节点定义
export const BUILTIN_NODES = {
  
  // ==================== 数据读入节点 ====================
  'data-fetch': {
    id: 'data-fetch',
    name: '数据读入',
    icon: '📥',
    category: BUILTIN_CATEGORY,
    platform: 'cloud',
    description: '从MinIO/S3/HTTP/Kafka/MySQL等数据源读取数据',
    
    // 标准接口定义
    interface: {
      inputs: {
        config: { type: 'object', description: '数据源配置' }
      },
      outputs: {
        data: { type: 'artifact', description: '读取的数据内容' },
        metadata: { type: 'object', description: '数据元信息' }
      }
    },
    
    // 参数Schema
    schema: {
      type: 'object',
      properties: {
        // 数据源类型
        source: {
          type: 'string',
          enum: ['minio', 's3', 'http', 'kafka', 'mysql', 'mongodb', 'local', 'custom'],
          default: 'minio',
          description: '数据源类型'
        },
        
        // 数据路径
        path: {
          type: 'string',
          description: '数据路径（MinIO对象路径/HTTP URL/Kafka Topic等）'
        },
        
        // 数据格式
        format: {
          type: 'string',
          enum: ['json', 'csv', 'parquet', 'image', 'video', 'binary', 'custom'],
          default: 'json',
          description: '数据格式'
        },
        
        // 数据源配置（根据source不同）
        sourceConfig: {
          type: 'object',
          properties: {
            // MinIO/S3配置
            endpoint: { type: 'string' },
            bucket: { type: 'string' },
            credentials: {
              type: 'object',
              properties: {
                accessKey: { type: 'string' },
                secretKey: { type: 'string' }
              }
            },
            
            // HTTP配置
            url: { type: 'string' },
            method: { type: 'string', enum: ['GET', 'POST'] },
            headers: { type: 'object' },
            body: { type: 'object' },
            
            // Kafka配置
            topic: { type: 'string' },
            broker: { type: 'string' },
            consumerGroup: { type: 'string' },
            
            // MySQL配置
            host: { type: 'string' },
            port: { type: 'number' },
            database: { type: 'string' },
            table: { type: 'string' },
            query: { type: 'string' }
          }
        },
        
        // 格式配置
        formatConfig: {
          type: 'object',
          properties: {
            encoding: { type: 'string', default: 'utf-8' },
            delimiter: { type: 'string', default: ',' },
            hasHeader: { type: 'boolean', default: true }
          }
        },
        
        // 自定义插件配置
        custom: {
          type: 'object',
          properties: {
            script: { type: 'string', description: '自定义脚本路径' },
            function: { type: 'string', default: 'fetch_data' },
            params: { type: 'object' }
          }
        }
      },
      required: ['source']
    },
    
    // 默认配置
    defaults: {
      source: 'minio',
      format: 'json'
    }
  },
  
  // ==================== 特征生成节点 ====================
  'feature-extract': {
    id: 'feature-extract',
    name: '特征提取',
    icon: '🔍',
    category: BUILTIN_CATEGORY,
    platform: 'cloud',
    description: '从数据中提取特征（图像/文本/数值/时序）',
    
    interface: {
      inputs: {
        data: { type: 'artifact', description: '输入数据' }
      },
      outputs: {
        features: { type: 'artifact', description: '提取的特征' },
        featureDim: { type: 'number', description: '特征维度' },
        featureType: { type: 'string', description: '特征类型' }
      }
    },
    
    schema: {
      type: 'object',
      properties: {
        // 特征类型
        type: {
          type: 'string',
          enum: ['image', 'text', 'numeric', 'time-series', 'multimodal', 'custom'],
          default: 'image',
          description: '特征类型'
        },
        
        // 特征方法
        method: {
          type: 'string',
          description: '特征提取方法（如cnn、bert、pca等）'
        },
        
        // 特征维度
        dimension: {
          type: 'number',
          description: '输出特征维度'
        },
        
        // 特征配置
        featureConfig: {
          type: 'object',
          properties: {
            // 图像特征
            model: { type: 'string', description: '预训练模型（resnet50/vgg16/vit/clip）' },
            pretrained: { type: 'boolean', default: true },
            
            // 文本特征
            textModel: { type: 'string', description: '文本模型（bert/roberta/sentence-transformer）' },
            
            // 数值特征
            normalize: { type: 'boolean', default: true },
            pcaComponents: { type: 'number' }
          }
        },
        
        // 预处理配置
        preprocessing: {
          type: 'object',
          properties: {
            normalize: { type: 'boolean', default: true },
            augmentation: { type: 'boolean', default: false },
            resize: { type: 'array', items: { type: 'number' } }
          }
        },
        
        // 自定义插件
        custom: {
          type: 'object',
          properties: {
            script: { type: 'string' },
            function: { type: 'string', default: 'extract_features' },
            params: { type: 'object' }
          }
        }
      },
      required: ['type']
    }
  },
  
  // ==================== 模型服务节点 ====================
  'model-inference': {
    id: 'model-inference',
    name: '模型推理',
    icon: '🤖',
    category: BUILTIN_CATEGORY,
    platform: 'cloud',
    description: '调用模型进行推理（Triton/ONNX/Sklearn/自定义算法）',
    
    interface: {
      inputs: {
        features: { type: 'artifact', description: '输入特征' }
      },
      outputs: {
        predictions: { type: 'artifact', description: '推理结果' },
        confidence: { type: 'number', description: '置信度' },
        modelInfo: { type: 'object', description: '模型信息' }
      }
    },
    
    schema: {
      type: 'object',
      properties: {
        // 推理类型
        type: {
          type: 'string',
          enum: ['triton', 'onnxruntime', 'sklearn', 'pytorch', 'tensorflow', 'custom'],
          default: 'triton',
          description: '推理框架类型'
        },
        
        // 模型名称
        model: {
          type: 'string',
          description: '模型名称'
        },
        
        // 模型版本
        version: {
          type: 'string',
          default: 'latest',
          description: '模型版本'
        },
        
        // Triton配置
        tritonConfig: {
          type: 'object',
          properties: {
            server: { type: 'string', default: 'triton:8000' },
            model: { type: 'string' },
            version: { type: 'string' },
            backend: { type: 'string', enum: ['onnxruntime', 'tensorflow', 'pytorch', 'tensorrt'] }
          }
        },
        
        // ONNX Runtime配置
        onnxConfig: {
          type: 'object',
          properties: {
            modelPath: { type: 'string' },
            deviceId: { type: 'number', default: 0 },
            optimizationLevel: { type: 'string', enum: ['all', 'basic', 'none'] }
          }
        },
        
        // Sklearn算法配置
        sklearnConfig: {
          type: 'object',
          properties: {
            algorithm: {
              type: 'string',
              enum: ['knn', 'svm', 'random_forest', 'xgboost', 'logistic_regression'],
              description: '算法类型'
            },
            modelPath: { type: 'string' },
            params: {
              type: 'object',
              properties: {
                n_neighbors: { type: 'number', default: 5 },
                metric: { type: 'string', default: 'euclidean' },
                kernel: { type: 'string', default: 'rbf' },
                n_estimators: { type: 'number', default: 100 }
              }
            }
          }
        },
        
        // 自定义插件
        custom: {
          type: 'object',
          properties: {
            script: { type: 'string' },
            function: { type: 'string', default: 'inference' },
            params: { type: 'object' }
          }
        }
      },
      required: ['type', 'model']
    }
  },
  
  // ==================== LLM大模型服务节点 ====================
  'llm-service': {
    id: 'llm-service',
    name: 'LLM服务',
    icon: '🧠',
    category: BUILTIN_CATEGORY,
    platform: 'cloud',
    description: '调用大语言模型服务（OpenAI兼容协议/自建服务）',
    
    interface: {
      inputs: {
        prompt: { type: 'string', description: '输入提示文本' },
        images: { type: 'array', description: '图片（base64或路径）' }
      },
      outputs: {
        response: { type: 'string', description: '模型响应' },
        usage: { type: 'object', description: 'Token使用统计' }
      }
    },
    
    schema: {
      type: 'object',
      properties: {
        // 服务类型
        serviceType: {
          type: 'string',
          enum: ['openai', 'siliconflow', 'deepseek', 'zhipu', 'local', 'custom'],
          default: 'openai',
          description: '服务提供商类型'
        },
        
        // API配置（OpenAI兼容协议）
        apiConfig: {
          type: 'object',
          properties: {
            baseUrl: { 
              type: 'string', 
              description: 'API基础URL（如: https://api.siliconflow.cn/v1）'
            },
            apiKey: { 
              type: 'string', 
              description: 'API密钥（支持环境变量引用）'
            },
            apiKeySecret: {
              type: 'object',
              description: '从K8s Secret引用API Key',
              properties: {
                name: { type: 'string', description: 'Secret名称' },
                key: { type: 'string', description: 'Secret键名' }
              }
            }
          }
        },
        
        // 直连服务配置（ip+port）
        directConfig: {
          type: 'object',
          properties: {
            host: { type: 'string', description: '服务地址（IP或域名）' },
            port: { type: 'number', default: 8000, description: '服务端口' },
            protocol: { type: 'string', enum: ['http', 'https'], default: 'http' }
          }
        },
        
        // 模型配置
        modelConfig: {
          type: 'object',
          properties: {
            model: { 
              type: 'string', 
              description: '模型名称（如: Qwen/Qwen2.5-7B-Instruct）'
            },
            temperature: { type: 'number', default: 0.7, minimum: 0, maximum: 2 },
            maxTokens: { type: 'number', default: 2048, description: '最大输出token数' },
            topP: { type: 'number', default: 1.0 },
            frequencyPenalty: { type: 'number', default: 0 },
            presencePenalty: { type: 'number', default: 0 }
          }
        },
        
        // 预设服务配置
        presets: {
          type: 'object',
          description: '预设服务配置',
          properties: {
            // 硅基流动
            siliconflow: {
              type: 'object',
              properties: {
                apiKey: { type: 'string' },
                model: { type: 'string', default: 'Qwen/Qwen2.5-7B-Instruct' }
              }
            },
            // DeepSeek
            deepseek: {
              type: 'object',
              properties: {
                apiKey: { type: 'string' },
                model: { type: 'string', default: 'deepseek-chat' }
              }
            },
            // 智谱AI
            zhipu: {
              type: 'object',
              properties: {
                apiKey: { type: 'string' },
                model: { type: 'string', default: 'glm-4' }
              }
            },
            // 本地服务
            local: {
              type: 'object',
              properties: {
                host: { type: 'string', default: 'localhost' },
                port: { type: 'number', default: 8000 },
                model: { type: 'string' }
              }
            }
          }
        },
        
        // 请求配置
        requestConfig: {
          type: 'object',
          properties: {
            timeout: { type: 'number', default: 60, description: '超时时间（秒）' },
            retryTimes: { type: 'number', default: 3, description: '重试次数' },
            retryDelay: { type: 'number', default: 1, description: '重试间隔（秒）' }
          }
        },
        
        // 多模态配置
        multimodal: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', default: false },
            imageDetail: { type: 'string', enum: ['low', 'high', 'auto'], default: 'auto' }
          }
        }
      },
      required: ['serviceType']
    },
    
    // 预设服务模板
    presets: {
      siliconflow: {
        baseUrl: 'https://api.siliconflow.cn/v1',
        models: [
          'Qwen/Qwen2.5-7B-Instruct',
          'Qwen/Qwen2.5-72B-Instruct',
          'deepseek-ai/DeepSeek-V2.5',
          'THUDM/glm-4-9b-chat'
        ]
      },
      deepseek: {
        baseUrl: 'https://api.deepseek.com/v1',
        models: ['deepseek-chat', 'deepseek-coder']
      },
      zhipu: {
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        models: ['glm-4', 'glm-4-flash', 'glm-4v']
      },
      local: {
        baseUrlTemplate: 'http://{host}:{port}/v1'
      }
    }
  },
  
  // ==================== 结果输出节点 ====================
  'data-sink': {
    id: 'data-sink',
    name: '结果输出',
    icon: '📤',
    category: BUILTIN_CATEGORY,
    platform: 'cloud',
    description: '输出结果到MinIO/Kafka/HTTP/数据库等目标',
    
    interface: {
      inputs: {
        results: { type: 'artifact', description: '输入结果' }
      },
      outputs: {
        status: { type: 'string', description: '输出状态' },
        destination: { type: 'string', description: '输出目标' }
      }
    },
    
    schema: {
      type: 'object',
      properties: {
        // 输出目标
        destination: {
          type: 'string',
          enum: ['minio', 'kafka', 'http', 'webhook', 'frontend', 'mysql', 'mongodb', 'custom'],
          default: 'minio',
          description: '输出目标类型'
        },
        
        // 输出路径
        path: {
          type: 'string',
          description: '输出路径'
        },
        
        // 输出格式
        format: {
          type: 'string',
          enum: ['json', 'csv', 'xml', 'custom'],
          default: 'json',
          description: '输出格式'
        },
        
        // MinIO配置
        minioConfig: {
          type: 'object',
          properties: {
            endpoint: { type: 'string' },
            bucket: { type: 'string' },
            object: { type: 'string' }
          }
        },
        
        // Kafka配置
        kafkaConfig: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            broker: { type: 'string' },
            keyField: { type: 'string' }
          }
        },
        
        // HTTP配置
        httpConfig: {
          type: 'object',
          properties: {
            url: { type: 'string' },
            method: { type: 'string', enum: ['POST', 'PUT'] },
            headers: { type: 'object' },
            retryTimes: { type: 'number', default: 3 }
          }
        },
        
        // Webhook配置
        webhookConfig: {
          type: 'object',
          properties: {
            url: { type: 'string' },
            retryTimes: { type: 'number', default: 3 },
            backoff: { type: 'string', enum: ['linear', 'exponential'] }
          }
        },

        frontendConfig: {
          type: 'object',
          properties: {
            url: { type: 'string', description: '前端结果接口地址' }
          }
        },
        
        // 格式配置
        formatConfig: {
          type: 'object',
          properties: {
            template: { type: 'string' },
            fields: { type: 'array', items: { type: 'string' } },
            prettyPrint: { type: 'boolean', default: true }
          }
        },
        
        // 自定义插件
        custom: {
          type: 'object',
          properties: {
            script: { type: 'string' },
            function: { type: 'string', default: 'output_results' },
            params: { type: 'object' }
          }
        }
      },
      required: ['destination']
    }
  }
};

// 获取内置节点列表
export function getBuiltinNodeList() {
  return Object.keys(BUILTIN_NODES);
}

// 获取内置节点定义
export function getBuiltinNode(nodeId) {
  return BUILTIN_NODES[nodeId] || null;
}

// 检查是否为内置节点
export function isBuiltinNode(nodeId) {
  return nodeId in BUILTIN_NODES;
}

// 获取内置节点的默认配置
export function getBuiltinNodeDefaults(nodeId) {
  const node = BUILTIN_NODES[nodeId];
  return node ? node.defaults || {} : {};
}

export default BUILTIN_NODES;
