const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { NODE_TYPE_MAP } = require('./irSchema');

const UI_RESULTS_URL = 'http://localhost:8080/v1/ui-results';

class WorkflowTestRunner {
  constructor() {
    this.nodeTypeMap = NODE_TYPE_MAP;
  }

  async run({ nodes, edges, workflowName = 'untitled-workflow' }) {
    if (!Array.isArray(nodes) || nodes.length === 0) {
      throw new Error('测试运行失败：当前画布没有节点');
    }

    const nodeMap = new Map(nodes.map((node) => [node.id, node]));
    const orderedNodeIds = this.topologicalSort(nodes, edges);
    const context = {
      workflowName,
      outputs: new Map(),
      logs: [],
      executedNodes: []
    };

    for (const nodeId of orderedNodeIds) {
      const node = nodeMap.get(nodeId);
      if (!node) continue;

      const runtimeType = this.nodeTypeMap[node.data?.nodeType] || node.data?.nodeType;
      if (runtimeType === 'Start' || runtimeType === 'End') {
        context.executedNodes.push({ nodeId, nodeType: runtimeType, status: 'skipped' });
        continue;
      }

      const inputData = this.collectInputData(nodeId, edges, context);
      const result = await this.executeNode(node, runtimeType, inputData, context);

      context.outputs.set(nodeId, result);
      context.executedNodes.push({
        nodeId,
        nodeLabel: node.data?.label || node.id,
        nodeType: runtimeType,
        status: 'success'
      });
    }

    const finalOutput = this.getFinalOutput(nodes, context);
    return {
      success: true,
      workflowName,
      finalOutput,
      logs: context.logs,
      executedNodes: context.executedNodes
    };
  }

  topologicalSort(nodes, edges) {
    const inDegree = new Map();
    const graph = new Map();

    nodes.forEach((node) => {
      inDegree.set(node.id, 0);
      graph.set(node.id, []);
    });

    edges.forEach((edge) => {
      if (!graph.has(edge.source) || !graph.has(edge.target)) return;
      graph.get(edge.source).push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
    });

    const queue = nodes.filter((node) => (inDegree.get(node.id) || 0) === 0).map((node) => node.id);
    const ordered = [];

    while (queue.length > 0) {
      const current = queue.shift();
      ordered.push(current);

      const neighbors = graph.get(current) || [];
      neighbors.forEach((neighbor) => {
        const nextInDegree = (inDegree.get(neighbor) || 0) - 1;
        inDegree.set(neighbor, nextInDegree);
        if (nextInDegree === 0) {
          queue.push(neighbor);
        }
      });
    }

    if (ordered.length !== nodes.length) {
      throw new Error('测试运行失败：当前画布存在环路，无法按顺序执行');
    }

    return ordered;
  }

  collectInputData(nodeId, edges, context) {
    const incoming = edges.filter((edge) => edge.target === nodeId);
    if (incoming.length === 0) return null;

    const upstreamResults = incoming
      .map((edge) => context.outputs.get(edge.source))
      .filter((item) => item !== undefined);

    if (upstreamResults.length === 0) return null;
    if (upstreamResults.length === 1) return upstreamResults[0];
    return upstreamResults;
  }

  async executeNode(node, runtimeType, inputData, context) {
    switch (runtimeType) {
      case 'DataFetch':
        return this.executeDataFetch(node, context);
      case 'FeatureExtract':
        return this.executeFeatureExtract(node, inputData, context);
      case 'ModelInference':
        return this.executeModelInference(node, inputData, context);
      case 'LLMService':
        return this.executeLLMService(node, inputData, context);
      case 'DataSink':
        return this.executeDataSink(node, inputData, context);
      default:
        throw new Error(`测试运行暂不支持节点类型: ${node.data?.nodeType || runtimeType}`);
    }
  }

  executeDataFetch(node, context) {
    const data = node.data || {};
    const source = data.source || 'minio';

    if (source === 'upload') {
      const uploadedFile = data.uploadedFile;
      if (!uploadedFile?.content) {
        throw new Error(`节点「${data.label || node.id}」缺少上传文件内容`);
      }

      const parsed = this.parseUploadedContent(uploadedFile.content, uploadedFile.type, data.format);
      context.logs.push(`数据读入(${data.label || node.id}) 已读取上传文件: ${uploadedFile.name}`);
      return parsed;
    }

    if (source === 'local') {
      const filePath = data.path;
      if (!filePath) {
        throw new Error(`节点「${data.label || node.id}」未填写本地文件路径`);
      }

      const raw = fs.readFileSync(path.resolve(filePath), 'utf-8');
      context.logs.push(`数据读入(${data.label || node.id}) 已读取本地文件: ${filePath}`);
      return this.tryParseJson(raw);
    }

    throw new Error(`测试运行当前仅支持“上传文件”和“本地文件”两种数据输入，当前为: ${source}`);
  }

  executeFeatureExtract(node, inputData, context) {
    const payload = inputData ?? {};
    context.logs.push(`特征提取(${node.data?.label || node.id}) 使用模拟特征提取结果`);
    return {
      featureType: node.data?.featureType || 'text',
      method: node.data?.method || 'default',
      inputPreview: this.toPreview(payload),
      features: payload
    };
  }

  executeModelInference(node, inputData, context) {
    context.logs.push(`模型推理(${node.data?.label || node.id}) 使用模拟推理结果`);
    return {
      model: node.data?.modelName || node.data?.model || 'mock-model',
      prediction: inputData,
      score: 0.99
    };
  }

  async executeLLMService(node, inputData, context) {
    const data = node.data || {};
    const prompt = this.resolvePrompt(data.prompt, inputData);
    if (!prompt) {
      throw new Error(`节点「${data.label || node.id}」缺少 Prompt 提示词`);
    }

    const provider = data.serviceType || 'siliconflow';
    const baseUrl = data.baseUrl || this.getDefaultBaseUrl(provider);
    const apiKey = data.apiKey || process.env[data.apiKeyEnv || ''];
    const model = data.model || 'Qwen/Qwen2.5-7B-Instruct';

    if (!baseUrl) {
      throw new Error(`节点「${data.label || node.id}」缺少 API Base URL`);
    }
    if (!apiKey) {
      throw new Error(`节点「${data.label || node.id}」缺少 API Key`);
    }

    const messages = [];
    if (data.systemPrompt) {
      messages.push({ role: 'system', content: data.systemPrompt });
    }
    messages.push({ role: 'user', content: this.buildUserContent(prompt, inputData) });

    const response = await axios.post(`${baseUrl}/chat/completions`, {
        model,
        messages,
        temperature: data.temperature ?? 0.7,
        max_tokens: data.maxTokens ?? 2048
      }, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        }
      });

    const result = response.data;

    const content = result?.choices?.[0]?.message?.content ?? '';
    context.logs.push(`LLM服务(${data.label || node.id}) 调用成功，模型: ${model}`);

    return {
      provider,
      model,
      prompt,
      response: content,
      raw: result
    };
  }

  async executeDataSink(node, inputData, context) {
    const data = node.data || {};
    const destination = data.destination || 'minio';

    if (destination !== 'frontend') {
      throw new Error(`测试运行当前仅支持“前端界面”结果输出，当前为: ${destination}`);
    }

    const payload = {
      destination: 'frontend',
      nodeId: node.id,
      label: data.label || node.id,
      path: data.path || '',
      data: inputData
    };

    await axios.post(data.url || UI_RESULTS_URL, payload, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    context.logs.push(`结果输出(${data.label || node.id}) 已写入前端结果预览`);
    return inputData;
  }

  parseUploadedContent(content, mimeType, format) {
    const raw = this.decodeDataUrl(content);

    if (format === 'json' || mimeType?.includes('json')) {
      return this.tryParseJson(raw.toString('utf-8'));
    }

    if (format === 'csv' || mimeType?.includes('csv') || mimeType?.includes('text')) {
      return raw.toString('utf-8');
    }

    return {
      mimeType,
      size: raw.length,
      base64: raw.toString('base64')
    };
  }

  decodeDataUrl(dataUrl) {
    const matches = dataUrl.match(/^data:([A-Za-z0-9/+.-]+);base64,(.+)$/);
    if (!matches) {
      return Buffer.from(dataUrl, 'utf-8');
    }
    return Buffer.from(matches[2], 'base64');
  }

  tryParseJson(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      return text;
    }
  }

  resolvePrompt(promptTemplate, inputData) {
    const basePrompt = promptTemplate || '';
    if (!inputData) return basePrompt;

    if (this.isImagePayload(inputData)) {
      return basePrompt.trim();
    }

    if (basePrompt.includes('{{input}}')) {
      return basePrompt.replace(/\{\{input\}\}/g, this.toPromptString(inputData));
    }

    if (!basePrompt.trim()) {
      return this.toPromptString(inputData);
    }

    return `${basePrompt}\n\n输入数据:\n${this.toPromptString(inputData)}`;
  }

  toPromptString(inputData) {
    return typeof inputData === 'string' ? inputData : JSON.stringify(inputData, null, 2);
  }

  buildUserContent(prompt, inputData) {
    if (!this.isImagePayload(inputData)) {
      return prompt;
    }

    return [
      {
        type: 'text',
        text: prompt || '请分析这张图片。'
      },
      {
        type: 'image_url',
        image_url: {
          url: `data:${inputData.mimeType};base64,${inputData.base64}`
        }
      }
    ];
  }

  isImagePayload(inputData) {
    return Boolean(
      inputData &&
      typeof inputData === 'object' &&
      inputData.mimeType &&
      inputData.base64 &&
      String(inputData.mimeType).startsWith('image/')
    );
  }

  toPreview(inputData) {
    const raw = this.toPromptString(inputData);
    return raw.length > 200 ? `${raw.slice(0, 200)}...` : raw;
  }

  getFinalOutput(nodes, context) {
    const sinkNode = nodes.find((node) => node.data?.nodeType === 'data-sink');
    if (sinkNode) {
      return context.outputs.get(sinkNode.id) ?? null;
    }

    const lastNode = [...nodes].reverse().find((node) => {
      const runtimeType = this.nodeTypeMap[node.data?.nodeType] || node.data?.nodeType;
      return runtimeType !== 'Start' && runtimeType !== 'End';
    });
    return lastNode ? context.outputs.get(lastNode.id) ?? null : null;
  }

  getDefaultBaseUrl(provider) {
    const defaults = {
      openai: 'https://api.openai.com/v1',
      siliconflow: 'https://api.siliconflow.cn/v1',
      deepseek: 'https://api.deepseek.com/v1',
      zhipu: 'https://open.bigmodel.cn/api/paas/v4',
      local: 'http://localhost:8000/v1'
    };
    return defaults[provider] || '';
  }
}

module.exports = new WorkflowTestRunner();
