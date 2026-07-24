/**
 * 任务模板解析器
 * 
 * 解析 templates/task-templates/ 目录下的 YAML 模板文件
 * 支持用户通过引用模板快速创建任务
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

// 模板目录路径
const TEMPLATES_DIR = path.join(__dirname, '..', 'templates', 'task-templates');

/**
 * 获取所有可用模板列表
 */
export function listTemplates() {
  const templates = [];
  
  try {
    const files = fs.readdirSync(TEMPLATES_DIR);
    
    files.forEach(file => {
      if (file.endsWith('.yaml') || file.endsWith('.yml')) {
        const templatePath = path.join(TEMPLATES_DIR, file);
        const content = fs.readFileSync(templatePath, 'utf-8');
        const template = yaml.load(content);
        
        templates.push({
          name: template.name,
          description: template.description,
          version: template.version,
          file: file,
          stages: template.flow?.length || 0,
          userNodes: template.flow?.filter(s => s.type === 'user').length || 0
        });
      }
    });
  } catch (error) {
    console.error('读取模板目录失败:', error.message);
  }
  
  return templates;
}

/**
 * 获取指定模板的详细信息
 */
export function getTemplate(templateName) {
  const templatePath = path.join(TEMPLATES_DIR, `${templateName}.yaml`);
  
  try {
    if (!fs.existsSync(templatePath)) {
      throw new Error(`模板不存在: ${templateName}`);
    }
    
    const content = fs.readFileSync(templatePath, 'utf-8');
    return yaml.load(content);
  } catch (error) {
    console.error('读取模板失败:', error.message);
    return null;
  }
}

/**
 * 解析用户任务配置，合并模板
 */
export function parseTaskConfig(taskConfig) {
  const { template: templateName, businessLogic, flow: userFlow, params, trigger } = taskConfig;
  
  // 如果没有指定模板，直接返回用户配置
  if (!templateName) {
    return taskConfig;
  }
  
  // 加载模板
  const template = getTemplate(templateName);
  if (!template) {
    throw new Error(`模板加载失败: ${templateName}`);
  }
  
  // 合并配置
  const mergedConfig = {
    id: taskConfig.id,
    name: taskConfig.name || template.name,
    description: taskConfig.description || template.description,
    
    // 合并流程定义
    flow: mergeFlow(template.flow, userFlow, businessLogic),
    
    // 合并参数（用户参数覆盖模板默认值）
    params: {
      ...template.defaultParams,
      ...params
    },
    
    // 合并触发配置
    trigger: trigger || template.defaultTrigger,
    
    // 资源配置
    resources: template.defaultResources
  };
  
  return mergedConfig;
}

/**
 * 合并流程定义
 */
function mergeFlow(templateFlow, userFlow, businessLogic) {
  const mergedFlow = [];
  
  templateFlow.forEach(stage => {
    // 复制模板阶段
    const mergedStage = { ...stage };
    
    // 如果是用户自定义节点（placeholder），填充业务逻辑
    if (stage.type === 'user' && stage.placeholder) {
      // 从用户配置中查找覆盖
      const userOverride = userFlow?.find(s => s.name === stage.name);
      
      if (userOverride) {
        // 用户覆盖配置
        mergedStage.config = { ...stage.config, ...userOverride.config };
        mergedStage.placeholder = false;
      }
      
      // 填充业务逻辑脚本
      if (businessLogic) {
        // 根据节点名称匹配业务逻辑
        if (stage.name === 'business-processing' || stage.name === 'postprocessing') {
          mergedStage.script = businessLogic.script || businessLogic.postprocessing?.script;
          mergedStage.function = businessLogic.function || businessLogic.postprocessing?.function || 'process';
        } else if (stage.name === 'preprocessing') {
          mergedStage.script = businessLogic.preprocessing?.script;
          mergedStage.function = businessLogic.preprocessing?.function || 'preprocess';
        }
        mergedStage.placeholder = false;
      }
    } else if (stage.type === 'builtin') {
      // 内置节点：检查用户是否有覆盖配置
      const userOverride = userFlow?.find(s => s.name === stage.name);
      if (userOverride?.config) {
        mergedStage.config = { ...stage.config, ...userOverride.config };
      }
    }
    
    mergedFlow.push(mergedStage);
  });
  
  return mergedFlow;
}

/**
 * 生成 Argo Workflow DAG 定义
 */
export function generateArgoWorkflow(taskConfig) {
  const config = parseTaskConfig(taskConfig);
  
  const workflow = {
    apiVersion: 'argoproj.io/v1alpha1',
    kind: 'WorkflowTemplate',
    metadata: {
      name: config.id,
      namespace: 'argo'
    },
    spec: {
      entrypoint: 'main-workflow',
      templates: generateTemplates(config)
    }
  };
  
  return workflow;
}

/**
 * 生成模板定义
 */
function generateTemplates(config) {
  const templates = [];
  
  // 主工作流 DAG
  const mainDag = {
    name: 'main-workflow',
    dag: {
      tasks: config.flow.map(stage => ({
        name: stage.name,
        template: `${stage.name}-template`,
        dependencies: stage.dependencies || [],
        arguments: {
          parameters: Object.entries(stage.config || {}).map(([key, value]) => ({
            name: key,
            value: typeof value === 'object' ? JSON.stringify(value) : String(value)
          }))
        }
      }))
    }
  };
  templates.push(mainDag);
  
  // 各阶段模板
  config.flow.forEach(stage => {
    templates.push(generateStageTemplate(stage));
  });
  
  return templates;
}

/**
 * 生成阶段模板
 */
function generateStageTemplate(stage) {
  const template = {
    name: `${stage.name}-template`,
    inputs: {
      parameters: Object.keys(stage.config || {}).map(key => ({ name: key }))
    },
    outputs: {}
  };
  
  if (stage.type === 'builtin') {
    // 内置节点：使用预定义容器
    template.container = {
      image: `builtin-${stage.ref}:v1`,
      command: ['python', `/builtin/${stage.ref}.py`],
      args: Object.keys(stage.config || {}).map(key => `--${key}`, '{{inputs.parameters.${key}}}').join(' ')
    };
  } else if (stage.type === 'user') {
    // 用户自定义节点：使用用户脚本
    template.container = {
      image: 'python:3.11-slim',
      command: ['python', stage.script || 'main.py'],
      args: Object.keys(stage.config || {}).map(key => `--${key}`, '{{inputs.parameters.${key}}}').join(' ')
    };
  }
  
  // 添加输出定义
  if (stage.outputs) {
    template.outputs.artifacts = stage.outputs
      .filter(o => o.type === 'artifact')
      .map(o => ({ name: o.name, path: o.path }));
    
    template.outputs.parameters = stage.outputs
      .filter(o => o.type === 'parameter')
      .map(o => ({
        name: o.name,
        valueFrom: { jsonPath: o.jsonPath }
      }));
  }
  
  return template;
}

export default {
  listTemplates,
  getTemplate,
  parseTaskConfig,
  generateArgoWorkflow
};