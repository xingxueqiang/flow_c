/**
 * 自定义节点创建对话框
 * 
 * 功能：
 * - 创建新的自定义节点
 * - 在线编写Python代码
 * - 配置参数schema
 * - 保存、构建、发布
 */
import { useState, useEffect } from 'react'
import CodeEditor from './CodeEditor'
import './CustomNodeDialog.css'

const DEFAULT_CODE = `#!/usr/bin/env python3
"""
自定义节点
"""
import argparse
import json
import sys
from pathlib import Path

def parse_args():
    parser = argparse.ArgumentParser(description='自定义节点')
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
    
    data = json.loads(input_path.read_text())
    config = json.loads(args.config)
    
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
    """
    # TODO: 实现你的业务逻辑
    threshold = config.get('threshold', 0.5)
    
    if isinstance(data, list):
        filtered = [item for item in data if item.get('score', 0) > threshold]
        return {
            'total': len(data),
            'filtered': len(filtered),
            'data': filtered
        }
    else:
        return {'input': data, 'processed': True}

if __name__ == '__main__':
    main()
`

const PLATFORM_OPTIONS = [
  { value: 'cloud', label: '云端', icon: '☁️' },
  { value: 'edge', label: '边缘', icon: '📱' },
]

const CATEGORY_OPTIONS = [
  { value: 'data', label: '数据处理', icon: '📊' },
  { value: 'ml', label: '机器学习', icon: '🤖' },
  { value: 'control', label: '流程控制', icon: '🔀' },
  { value: 'integration', label: '系统集成', icon: '🔗' },
  { value: 'output', label: '输出', icon: '📤' },
]

function CustomNodeDialog({ isOpen, onClose, onSave, editingNode, token }) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('🔧')
  const [platform, setPlatform] = useState('cloud')
  const [category, setCategory] = useState('data')
  const [description, setDescription] = useState('')
  const [code, setCode] = useState(DEFAULT_CODE)
  const [requirements, setRequirements] = useState('')
  const [saving, setSaving] = useState(false)
  const [building, setBuilding] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [nodeId, setNodeId] = useState(null)
  const [status, setStatus] = useState('draft')
  const [params, setParams] = useState([])
  const [activeTab, setActiveTab] = useState(0)
  
  // 编辑模式时加载节点数据
  useEffect(() => {
    if (editingNode) {
      setName(editingNode.name || '')
      setIcon(editingNode.icon || '🔧')
      setPlatform(editingNode.platform || 'cloud')
      setCategory(editingNode.category || 'data')
      setDescription(editingNode.description || '')
      setCode(editingNode.code || DEFAULT_CODE)
      setRequirements(editingNode.requirements?.join('\n') || '')
      setNodeId(editingNode.id)
      setStatus(editingNode.status || 'draft')
      // 加载参数
      if (editingNode.schema?.properties) {
        const paramList = Object.entries(editingNode.schema.properties).map(([key, prop]) => ({
          key,
          label: prop.description || key,
          type: prop.type || 'string',
          default: prop.default || '',
          required: editingNode.schema.required?.includes(key) || false,
        }))
        setParams(paramList)
      }
    } else {
      // 新建模式
      resetForm()
    }
  }, [editingNode, isOpen])
  
  const resetForm = () => {
    setName('')
    setIcon('🔧')
    setPlatform('cloud')
    setCategory('data')
    setDescription('')
    setCode(DEFAULT_CODE)
    setRequirements('')
    setNodeId(null)
    setStatus('draft')
    setParams([])
  }
  
  // 添加参数
  const addParam = () => {
    setParams([...params, { key: '', label: '', type: 'string', default: '', required: false }])
  }
  
  // 更新参数
  const updateParam = (index, field, value) => {
    const newParams = [...params]
    newParams[index][field] = value
    setParams(newParams)
  }
  
  // 删除参数
  const removeParam = (index) => {
    setParams(params.filter((_, i) => i !== index))
  }
  
  // 构建schema
  const buildSchema = () => {
    const properties = {}
    const required = []
    
    params.forEach(param => {
      if (param.key) {
        properties[param.key] = {
          type: param.type,
          description: param.label,
          default: param.default,
        }
        if (param.required) {
          required.push(param.key)
        }
      }
    })
    
    return {
      type: 'object',
      properties,
      required: required.length > 0 ? required : undefined,
    }
  }
  
  // 保存节点
  const handleSave = async () => {
    if (!name.trim()) {
      alert('请输入算子名称')
      return
    }
    
    setSaving(true)
    
    try {
      const nodeData = {
        id: nodeId,
        name: name.trim(),
        icon,
        platform,
        category,
        description: description.trim(),
        schema: buildSchema(),
        code,
        requirements: requirements.split('\n').filter(r => r.trim()),
      }
      
      // 调用API保存
      const response = await fetch('/v1/custom-nodes', {
        method: nodeId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(nodeData),
      })
      
      const result = await response.json()
      
      if (result.success) {
        setNodeId(result.node.id)
        setStatus(result.node.status)
        onSave(result.node)
        alert('保存成功')
      } else {
        throw new Error(result.error)
      }
    } catch (err) {
      alert(`保存失败: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }
  
  // 构建镜像
  const handleBuild = async () => {
    if (!nodeId) {
      alert('请先保存算子')
      return
    }
    
    setBuilding(true)
    
    try {
      const response = await fetch(`/v1/custom-nodes/${nodeId}/build`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      
      const result = await response.json()
      
      if (result.success) {
        setStatus('built')
        alert(`镜像构建成功: ${result.image}`)
      } else {
        throw new Error(result.error)
      }
    } catch (err) {
      alert(`构建失败: ${err.message}`)
    } finally {
      setBuilding(false)
    }
  }
  
  // 发布算子
  const handlePublish = async () => {
    if (status !== 'built') {
      alert('请先构建镜像')
      return
    }
    
    setPublishing(true)
    
    try {
      const response = await fetch(`/v1/custom-nodes/${nodeId}/publish`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      
      const result = await response.json()
      
      if (result.success) {
        setStatus('published')
        onSave(result.node)
        alert('发布成功，算子已添加到组件库')
        onClose()
      } else {
        throw new Error(result.error)
      }
    } catch (err) {
      alert(`发布失败: ${err.message}`)
    } finally {
      setPublishing(false)
    }
  }
  
  if (!isOpen) return null
  
  return (
    <div className="custom-node-dialog-overlay">
      <div className="custom-node-dialog">
        <div className="dialog-header">
          <h2>{editingNode ? '编辑自定义节点' : '创建自定义节点'}</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="dialog-tabs">
          <button 
            className={`tab ${activeTab === 0 ? 'active' : ''}`}
            onClick={() => setActiveTab(0)}
          >
            基本信息
          </button>
          <button 
            className={`tab ${activeTab === 1 ? 'active' : ''}`}
            onClick={() => setActiveTab(1)}
          >
            参数配置
          </button>
          <button 
            className={`tab ${activeTab === 2 ? 'active' : ''}`}
            onClick={() => setActiveTab(2)}
          >
            代码编写
          </button>
          <button 
            className={`tab ${activeTab === 3 ? 'active' : ''}`}
            onClick={() => setActiveTab(3)}
          >
            依赖管理
          </button>
        </div>
        
        <div className="dialog-content">
          {/* 基本信息 */}
          <div className={`tab-content ${activeTab === 0 ? 'active' : ''}`}>
            <div className="form-group">
              <label>算子名称 *</label>
              <input 
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：数据清洗、特征筛选..."
              />
            </div>
            
            <div className="form-row">
              <div className="form-group">
                <label>图标</label>
                <input 
                  type="text"
                  value={icon}
                  onChange={(e) => setIcon(e.target.value)}
                  placeholder="emoji图标"
                  maxLength={2}
                />
              </div>
              
              <div className="form-group">
                <label>平台</label>
                <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {PLATFORM_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.icon} {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              
              <div className="form-group">
                <label>分类</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORY_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.icon} {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            
            <div className="form-group">
              <label>描述</label>
              <textarea 
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="算子功能描述..."
                rows={3}
              />
            </div>
            
            <div className="status-badge">
              状态: 
              <span className={`status status-${status}`}>
                {status === 'draft' ? '草稿' : 
                 status === 'building' ? '构建中' : 
                 status === 'built' ? '已构建' : 
                 status === 'published' ? '已发布' : status}
              </span>
            </div>
          </div>
          
          {/* 参数配置 */}
          <div className={`tab-content ${activeTab === 1 ? 'active' : ''}`}>
            <div className="params-header">
              <h3>配置参数</h3>
              <button className="add-btn" onClick={addParam}>+ 添加参数</button>
            </div>
            
            <div className="params-list">
              {params.map((param, index) => (
                <div key={index} className="param-item">
                  <input 
                    type="text"
                    value={param.key}
                    onChange={(e) => updateParam(index, 'key', e.target.value)}
                    placeholder="参数名"
                    className="param-key"
                  />
                  <input 
                    type="text"
                    value={param.label}
                    onChange={(e) => updateParam(index, 'label', e.target.value)}
                    placeholder="显示名称"
                    className="param-label"
                  />
                  <select 
                    value={param.type}
                    onChange={(e) => updateParam(index, 'type', e.target.value)}
                    className="param-type"
                  >
                    <option value="string">字符串</option>
                    <option value="number">数值</option>
                    <option value="boolean">布尔</option>
                    <option value="array">数组</option>
                    <option value="object">对象</option>
                  </select>
                  <input 
                    type="text"
                    value={param.default}
                    onChange={(e) => updateParam(index, 'default', e.target.value)}
                    placeholder="默认值"
                    className="param-default"
                  />
                  <label className="param-required">
                    <input 
                      type="checkbox"
                      checked={param.required}
                      onChange={(e) => updateParam(index, 'required', e.target.checked)}
                    />
                    必填
                  </label>
                  <button className="remove-btn" onClick={() => removeParam(index)}>×</button>
                </div>
              ))}
              
              {params.length === 0 && (
                <div className="params-empty">
                  暂无参数配置，点击上方按钮添加
                </div>
              )}
            </div>
          </div>
          
          {/* 代码编写 */}
          <div className={`tab-content ${activeTab === 2 ? 'active' : ''}`}>
            <div className="code-section">
              <div className="code-header">
                <h3>Python 代码</h3>
                <div className="code-tips">
                  <span>💡 输入参数通过 --input 传入，配置参数通过 --config JSON传入</span>
                </div>
              </div>
              
              <CodeEditor 
                value={code}
                onChange={setCode}
                language="python"
                height="500px"
              />
            </div>
          </div>
          
          {/* 依赖管理 */}
          <div className={`tab-content ${activeTab === 3 ? 'active' : ''}`}>
            <div className="form-group">
              <label>Python依赖包</label>
              <textarea 
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="每行一个依赖包，如：&#10;numpy>=1.20.0&#10;pandas&#10;requests"
                rows={10}
              />
              <div className="requirements-hint">
                <p>💡 支持以下格式：</p>
                <ul>
                  <li>包名：requests</li>
                  <li>带版本：numpy&gt;=1.20.0</li>
                  <li>带范围：pandas&gt;=1.0,&lt;2.0</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
        
        <div className="dialog-footer">
          <div className="footer-left">
            {nodeId && <span className="node-id">ID: {nodeId}</span>}
          </div>
          
          <div className="footer-right">
            <button className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            
            <button 
              className="btn btn-primary" 
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? '保存中...' : '保存'}
            </button>
            
            {nodeId && (
              <button 
                className="btn btn-warning" 
                onClick={handleBuild}
                disabled={building || status === 'building'}
              >
                {building ? '构建中...' : '构建镜像'}
              </button>
            )}
            
            {status === 'built' && (
              <button 
                className="btn btn-success" 
                onClick={handlePublish}
                disabled={publishing}
              >
                {publishing ? '发布中...' : '发布到组件库'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default CustomNodeDialog