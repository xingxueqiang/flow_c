/**
 * 自定义算子管理API
 * 
 * 功能：
 * - 创建/保存自定义算子
 * - 在线编写代码
 * - 构建Docker镜像
 * - 发布到服务注册表
 */

const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');

const CUSTOM_NODES_DIR = path.join(__dirname, '..', 'custom-nodes');
const DOCKER_DIR = path.join(__dirname, '..', '..', 'docker');

// 确保目录存在
async function ensureDirs() {
  await fs.mkdir(CUSTOM_NODES_DIR, { recursive: true });
  await fs.mkdir(path.join(DOCKER_DIR, 'custom'), { recursive: true });
}

// 获取所有自定义算子
async function listCustomNodes() {
  await ensureDirs();
  const files = await fs.readdir(CUSTOM_NODES_DIR);
  const nodes = [];
  
  for (const file of files) {
    if (file.endsWith('.json')) {
      const content = await fs.readFile(path.join(CUSTOM_NODES_DIR, file), 'utf-8');
      nodes.push(JSON.parse(content));
    }
  }
  
  return nodes.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

// 获取单个自定义算子
async function getCustomNode(nodeId) {
  const filePath = path.join(CUSTOM_NODES_DIR, `${nodeId}.json`);
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content);
  } catch (err) {
    return null;
  }
}

// 保存自定义算子
async function saveCustomNode(node) {
  await ensureDirs();
  
  const nodeId = node.id || generateNodeId(node.name);
  const now = new Date().toISOString();
  
  const nodeData = {
    id: nodeId,
    name: node.name,
    icon: node.icon || '🔧',
    platform: node.platform || 'cloud',
    category: node.category || 'data',
    description: node.description || '',
    schema: node.schema || { type: 'object', properties: {} },
    code: node.code || getDefaultCode(nodeId),
    requirements: node.requirements || [],
    dockerConfig: node.dockerConfig || {},
    createdAt: node.createdAt || now,
    updatedAt: now,
    status: node.status || 'draft',  // draft | building | built | published
  };
  
  const filePath = path.join(CUSTOM_NODES_DIR, `${nodeId}.json`);
  await fs.writeFile(filePath, JSON.stringify(nodeData, null, 2));
  
  // 同时保存Python代码文件
  const scriptPath = path.join(DOCKER_DIR, 'custom', `${nodeId}.py`);
  await fs.writeFile(scriptPath, nodeData.code);
  
  return nodeData;
}

// 删除自定义算子
async function deleteCustomNode(nodeId) {
  const filePath = path.join(CUSTOM_NODES_DIR, `${nodeId}.json`);
  const scriptPath = path.join(DOCKER_DIR, 'custom', `${nodeId}.py`);
  
  try {
    await fs.unlink(filePath);
    await fs.unlink(scriptPath);
    return true;
  } catch (err) {
    return false;
  }
}

// 构建Docker镜像
async function buildDockerImage(nodeId) {
  const node = await getCustomNode(nodeId);
  if (!node) {
    throw new Error('节点不存在');
  }
  
  const dockerDir = path.join(DOCKER_DIR, 'custom');
  const dockerfile = generateDockerfile(node);
  const requirements = node.requirements.join('\n');
  
  // 写入Dockerfile和requirements.txt
  await fs.writeFile(path.join(dockerDir, 'Dockerfile'), dockerfile);
  await fs.writeFile(path.join(dockerDir, 'requirements.txt'), requirements);
  
  // 执行docker build
  return new Promise((resolve, reject) => {
    const imageName = `flow-custom-${nodeId}:latest`;
    const buildProcess = spawn('docker', [
      'build',
      '-t', imageName,
      '-f', path.join(dockerDir, 'Dockerfile'),
      dockerDir
    ]);
    
    let output = '';
    buildProcess.stdout.on('data', (data) => output += data.toString());
    buildProcess.stderr.on('data', (data) => output += data.toString());
    
    buildProcess.on('close', (code) => {
      if (code === 0) {
        // 更新节点状态
        node.status = 'built';
        node.image = imageName;
        node.updatedAt = new Date().toISOString();
        saveCustomNode(node);
        resolve({ success: true, output, image: imageName });
      } else {
        reject(new Error(`构建失败: ${output}`));
      }
    });
    
    buildProcess.on('error', (err) => {
      reject(new Error(`无法执行docker命令: ${err.message}`));
    });
  });
}

// 发布到服务注册表
async function publishNode(nodeId) {
  const node = await getCustomNode(nodeId);
  if (!node || node.status !== 'built') {
    throw new Error('节点未构建或不存在');
  }
  
  // 更新节点状态
  node.status = 'published';
  node.updatedAt = new Date().toISOString();
  await saveCustomNode(node);
  
  return node;
}

// 生成节点ID
function generateNodeId(name) {
  const baseId = name.toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 30);
  const timestamp = Date.now().toString(36);
  return `custom-${baseId}-${timestamp}`;
}

// 生成默认代码模板
function getDefaultCode(nodeId) {
  return `#!/usr/bin/env python3
"""
自定义算子: ${nodeId}
创建时间: ${new Date().toISOString()}
"""
import argparse
import json
import sys
from pathlib import Path

def parse_args():
    parser = argparse.ArgumentParser(description='${nodeId} 自定义算子')
    parser.add_argument('--input', required=True, help='输入数据路径')
    parser.add_argument('--output', required=True, help='输出数据路径')
    parser.add_argument('--config', default='{}', help='配置参数JSON')
    return parser.parse_args()

def main():
    args = parse_args()
    
    # 读取输入数据
    input_path = Path(args.input)
    if not input_path.exists():
        print(f"错误: 输入文件不存在 {input_path}", file=sys.stderr)
        sys.exit(1)
    
    try:
        data = json.loads(input_path.read_text())
    except Exception as e:
        print(f"错误: 无法解析输入数据: {e}", file=sys.stderr)
        sys.exit(1)
    
    # 解析配置
    try:
        config = json.loads(args.config)
    except Exception as e:
        print(f"错误: 无法解析配置: {e}", file=sys.stderr)
        config = {}
    
    # ===== 在这里实现你的自定义逻辑 =====
    result = process(data, config)
    # ===== 自定义逻辑结束 =====
    
    # 写入输出
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    
    print(f"处理完成: {output_path}")

def process(data, config):
    """
    自定义数据处理逻辑
    
    Args:
        data: 输入数据（dict或list）
        config: 配置参数
    
    Returns:
        处理后的结果
    """
    # TODO: 实现你的业务逻辑
    # 示例：简单的数据过滤
    threshold = config.get('threshold', 0.5)
    
    if isinstance(data, list):
        filtered = [item for item in data if item.get('score', 0) > threshold]
        return {
            'total': len(data),
            'filtered': len(filtered),
            'threshold': threshold,
            'data': filtered
        }
    elif isinstance(data, dict):
        # 处理字典数据
        result = data.copy()
        result['processed'] = True
        result['config'] = config
        return result
    else:
        return {'input': data, 'processed': True}

if __name__ == '__main__':
    main()
`;
}

// 生成Dockerfile
function generateDockerfile(node) {
  const hasRequirements = node.requirements && node.requirements.length > 0;
  
  return `# 自定义算子: ${node.id}
FROM python:3.10-slim

# 安装uv（Python包管理器）
RUN curl -LsSf https://astral.sh/uv/install.sh | sh
ENV PATH="/root/.local/bin:$PATH"

# 配置国内镜像源
ENV UV_INDEX_URL="https://mirrors.aliyun.com/pypi/simple/"

WORKDIR /app

# 复制Python脚本
COPY ${node.id}.py /app/main.py

# 安装依赖（如果有）
${hasRequirements ? `COPY requirements.txt /app/requirements.txt
RUN uv pip install --system --no-cache -r requirements.txt` : '# 无额外依赖'}

# 设置入口点
ENTRYPOINT ["python", "/app/main.py"]
`;
}

module.exports = {
  listCustomNodes,
  getCustomNode,
  saveCustomNode,
  deleteCustomNode,
  buildDockerImage,
  publishNode,
  ensureDirs,
};