/**
 * FastAPI节点模板生成器
 * 用于快速创建基于FastAPI的服务节点
 */

const FastAPINodeTemplates = {
  // 基础FastAPI节点模板
  baseTemplate: {
    container: {
      image: 'python:3.11-slim',
      command: ['python', '-m', 'fastapi_runner'],
      env: [
        { name: 'FASTAPI_URL', value: '{{inputs.parameters.endpoint}}' },
        { name: 'FASTAPI_METHOD', value: '{{inputs.parameters.method}}' },
        { name: 'FASTAPI_TIMEOUT', value: '{{inputs.parameters.timeout}}' }
      ]
    },
    inputs: {
      parameters: [
        { name: 'endpoint', value: '' },
        { name: 'method', value: 'POST' },
        { name: 'timeout', value: '30' }
      ],
      artifacts: [
        { name: 'request-body', path: '/inputs/request.json' }
      ]
    },
    outputs: {
      parameters: [
        { name: 'status', valueFrom: { path: '/outputs/status.txt' } },
        { name: 'result', valueFrom: { path: '/outputs/result.json' } }
      ],
      artifacts: [
        { name: 'response', path: '/outputs/response.json' }
      ]
    }
  },

  // GPU支持的FastAPI节点模板
  gpuTemplate: {
    container: {
      image: 'python:3.11-slim',
      command: ['python', '-m', 'fastapi_runner'],
      resources: {
        limits: { 'nvidia.com/gpu': 1 },
        requests: { memory: '2Gi', cpu: '1' }
      }
    }
  },

  // 服务发现配置
  serviceDiscovery: {
    // 自动从K8s Service发现FastAPI服务
    autoDiscover: true,
    namespace: 'default',
    labelSelector: 'app=fastapi-service'
  }
};

/**
 * 生成FastAPI节点的Argo Task定义
 * @param {Object} node - IR节点
 * @param {Object} options - 配置选项
 */
function generateFastAPITask(node, options = {}) {
  const {
    serviceName = node.properties?.serviceName || 'default-service',
    endpoint = node.properties?.endpoint || '/api/v1/process',
    method = node.properties?.method || 'POST',
    timeout = node.properties?.timeout || 30,
    retries = node.properties?.retries || 3,
    requestBody = node.properties?.requestBody || {}
  } = options;

  const serviceUrl = `http://${serviceName}:8000${endpoint}`;

  return {
    name: node.id,
    template: 'fastapi-http-template',
    arguments: {
      parameters: [
        { name: 'url', value: serviceUrl },
        { name: 'method', value: method },
        { name: 'timeout', value: String(timeout) },
        { name: 'retries', value: String(retries) }
      ],
      artifacts: [
        {
          name: 'request-body',
          raw: { data: JSON.stringify(requestBody) }
        }
      ]
    }
  };
}

/**
 * 生成FastAPI节点的Argo Template
 */
function generateFastAPITemplate(nodeType, properties = {}) {
  return {
    name: 'fastapi-http-template',
    inputs: {
      parameters: [
        { name: 'url' },
        { name: 'method', value: 'POST' },
        { name: 'timeout', value: '30' },
        { name: 'retries', value: '3' }
      ],
      artifacts: [
        { name: 'request-body', path: '/inputs/request.json', optional: true }
      ]
    },
    outputs: {
      parameters: [
        { 
          name: 'response-body',
          valueFrom: { path: '/outputs/response.json' }
        },
        {
          name: 'status-code',
          valueFrom: { path: '/outputs/status.txt' }
        }
      ],
      artifacts: [
        { name: 'response', path: '/outputs/response.json' }
      ]
    },
    script: {
      image: 'python:3.11-slim',
      command: ['python'],
      source: `
import httpx
import json
import sys
import os

url = "{{inputs.parameters.url}}"
method = "{{inputs.parameters.method}}"
timeout = float("{{inputs.parameters.timeout}}")
retries = int("{{inputs.parameters.retries}}")

# 读取请求体
request_body = None
if os.path.exists("/inputs/request.json"):
    with open("/inputs/request.json", "r") as f:
        request_body = json.load(f)

# 发送请求（带重试）
for attempt in range(retries):
    try:
        client = httpx.Client(timeout=timeout)
        if method == "GET":
            response = client.get(url)
        elif method == "POST":
            response = client.post(url, json=request_body)
        elif method == "PUT":
            response = client.put(url, json=request_body)
        elif method == "DELETE":
            response = client.delete(url)
        
        # 写入输出
        with open("/outputs/status.txt", "w") as f:
            f.write(str(response.status_code))
        
        with open("/outputs/response.json", "w") as f:
            f.write(response.text)
        
        print(f"Request succeeded: {response.status_code}")
        sys.exit(0)
    except Exception as e:
        print(f"Attempt {attempt + 1} failed: {e}")
        if attempt == retries - 1:
            sys.exit(1)
`
    },
    retryStrategy: {
      limit: '{{inputs.parameters.retries}}',
      backoff: {
        duration: '5s',
        factor: 2,
        maxDuration: '1m'
      }
    }
  };
}

/**
 * FastAPI服务节点注册模板
 * 用于快速注册新的FastAPI服务节点
 */
function createFastAPINodeConfig(config) {
  return {
    id: config.id,
    name: config.name,
    icon: config.icon || '🐍',
    platform: 'cloud',
    category: config.category || 'integration',
    description: config.description || 'FastAPI服务调用',
    schema: {
      type: 'object',
      properties: {
        serviceName: {
          type: 'string',
          description: 'FastAPI服务名称（K8s Service）',
          default: config.defaultService
        },
        endpoint: {
          type: 'string',
          description: 'API端点路径',
          default: config.defaultEndpoint || '/api/v1/process'
        },
        method: {
          type: 'string',
          enum: ['GET', 'POST', 'PUT', 'DELETE'],
          default: 'POST'
        },
        timeout: {
          type: 'number',
          default: 30,
          description: '请求超时时间（秒）'
        },
        retries: {
          type: 'number',
          default: 3,
          description: '失败重试次数'
        },
        ...config.extraProperties
      },
      required: ['serviceName', 'endpoint']
    }
  };
}

module.exports = {
  FastAPINodeTemplates,
  generateFastAPITask,
  generateFastAPITemplate,
  createFastAPINodeConfig
};