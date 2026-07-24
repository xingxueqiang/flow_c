/**
 * 工作流管理页面（独立页面）
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import './WorkflowPage.css'

const WORKFLOW_STORAGE_KEY = 'workflows'

function WorkflowPage() {
  const navigate = useNavigate()
  const [workflows, setWorkflows] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  
  useEffect(() => {
    loadWorkflows()
  }, [])
  
  const loadWorkflows = () => {
    try {
      const saved = localStorage.getItem(WORKFLOW_STORAGE_KEY)
      if (saved) {
        setWorkflows(JSON.parse(saved))
      }
    } catch (e) {
      console.error('加载工作流失败:', e)
    }
  }
  
  const saveWorkflows = (newWorkflows) => {
    localStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(newWorkflows))
    setWorkflows(newWorkflows)
  }
  
  // 导入工作流
  const handleImport = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.yaml,.yml,.json'
    input.onchange = (e) => {
      const file = e.target.files?.[0]
      if (file) {
        const reader = new FileReader()
        reader.onload = (event) => {
          try {
            const content = event.target.result
            const isJson = file.name.endsWith('.json')
            const workflowData = isJson ? JSON.parse(content) : parseYAML(content)
            
            const workflow = {
              id: `workflow-${Date.now()}`,
              name: workflowData.name || file.name.replace(/\.[^.]+$/, ''),
              ...workflowData,
              createdAt: new Date().toISOString(),
              status: 'created',
            }
            
            const newWorkflows = [...workflows, workflow]
            saveWorkflows(newWorkflows)
            alert('导入成功！')
          } catch (err) {
            alert('导入失败：文件格式错误')
          }
        }
        reader.readAsText(file)
      }
    }
    input.click()
  }
  
  // 简单的YAML解析
  const parseYAML = (yaml) => {
    // 这里简化处理，实际应使用yaml库
    const lines = yaml.split('\n')
    const result = { nodes: [], edges: [] }
    // ... 解析逻辑
    return result
  }
  
  // 导出工作流
  const handleExport = (workflow, format) => {
    const savedWorkflow = localStorage.getItem(`workflow-${workflow.name}`)
    let content, filename, type
    
    if (format === 'json') {
      content = savedWorkflow || JSON.stringify(workflow, null, 2)
      filename = `${workflow.name}.json`
      type = 'application/json'
    } else {
      content = savedWorkflow || JSON.stringify(workflow, null, 2)
      filename = `${workflow.name}.yaml`
      type = 'text/yaml'
    }
    
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }
  
  // 加载工作流到编辑器
  const handleLoad = (workflow) => {
    navigate('/', { state: { workflow, action: 'load' } })
  }
  
  // 删除工作流
  const handleDelete = (workflow) => {
    if (!confirm(`确定要删除工作流 "${workflow.name}" 吗？`)) return
    
    localStorage.removeItem(`workflow-${workflow.name}`)
    const newWorkflows = workflows.filter(w => w.id !== workflow.id)
    saveWorkflows(newWorkflows)
  }
  
  // 启动工作流
  const handleStart = (workflow) => {
    const newWorkflows = workflows.map(w => 
      w.id === workflow.id 
        ? { ...w, status: 'running', lastRunTime: new Date().toLocaleString() }
        : w
    )
    saveWorkflows(newWorkflows)
    alert(`工作流 ${workflow.name} 已启动`)
  }
  
  // 停止工作流
  const handleStop = (workflow) => {
    const newWorkflows = workflows.map(w => 
      w.id === workflow.id 
        ? { ...w, status: 'stopped' }
        : w
    )
    saveWorkflows(newWorkflows)
    alert(`工作流 ${workflow.name} 已停止`)
  }
  
  // 过滤工作流列表
  const filteredWorkflows = workflows.filter(w => {
    const matchSearch = w.name.toLowerCase().includes(searchTerm.toLowerCase())
    const matchStatus = filterStatus === 'all' || w.status === filterStatus
    return matchSearch && matchStatus
  })
  
  const getStatusStyle = (status) => {
    switch (status) {
      case 'running': return { className: 'status-running', label: '运行中' }
      case 'completed': return { className: 'status-completed', label: '已完成' }
      case 'failed': return { className: 'status-failed', label: '失败' }
      default: return { className: 'status-created', label: '已创建' }
    }
  }
  
  return (
    <div className="workflow-page">
      <header className="page-header">
        <div className="header-left">
          <button className="back-btn" onClick={() => navigate('/')}>
            ← 返回编辑器
          </button>
          <h1>📂 工作流管理</h1>
        </div>
        <div className="header-right">
          <button className="btn btn-primary" onClick={handleImport}>
            📥 导入工作流
          </button>
        </div>
      </header>
      
      <div className="page-toolbar">
        <div className="search-box">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="搜索工作流..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <div className="filter-group">
          <select 
            value={filterStatus} 
            onChange={(e) => setFilterStatus(e.target.value)}
            className="filter-select"
          >
            <option value="all">全部状态</option>
            <option value="created">已创建</option>
            <option value="running">运行中</option>
            <option value="completed">已完成</option>
            <option value="failed">失败</option>
          </select>
        </div>
        
        <div className="stats">
          <span className="stat-item">
            总计: <strong>{workflows.length}</strong>
          </span>
          <span className="stat-item">
            运行中: <strong>{workflows.filter(w => w.status === 'running').length}</strong>
          </span>
        </div>
      </div>
      
      <div className="page-content">
        {filteredWorkflows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📂</div>
            <p>暂无工作流</p>
            <button className="btn btn-secondary" onClick={handleImport}>
              导入第一个工作流
            </button>
          </div>
        ) : (
          <div className="workflow-list">
            {filteredWorkflows.map(workflow => {
              const status = getStatusStyle(workflow.status)
              return (
                <div key={workflow.id} className="workflow-list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">
                      <span className="workflow-name">{workflow.name}</span>
                    </div>

                    <div className="list-row-meta">
                      {workflow.canvasName && (
                        <span className="info-chip info-chip-source" title={workflow.canvasName}>
                          来源 {workflow.canvasName}
                        </span>
                      )}
                      <span className="info-chip">
                        创建于 {new Date(workflow.createdAt).toLocaleDateString()}
                      </span>
                      <span className="info-chip">
                        {workflow.nodes?.length || 0} 节点
                      </span>
                      {workflow.lastRunTime && (
                        <span className="info-chip" title={workflow.lastRunTime}>
                          最后运行 {workflow.lastRunTime}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="list-row-actions">
                    <button className="btn btn-sm btn-success" onClick={() => handleStart(workflow)}>
                      启动
                    </button>
                    <button className="btn btn-sm btn-secondary" onClick={() => handleStop(workflow)}>
                      停止
                    </button>
                    <button className="btn btn-sm btn-primary" onClick={() => handleLoad(workflow)}>
                      加载
                    </button>
                    <button className="btn btn-sm btn-secondary" onClick={() => handleExport(workflow, 'json')}>
                      JSON
                    </button>
                    <button className="btn btn-sm btn-secondary" onClick={() => handleExport(workflow, 'yaml')}>
                      YAML
                    </button>
                    <button className="btn btn-sm btn-danger" onClick={() => handleDelete(workflow)}>
                      删除
                    </button>
                  </div>

                  <div className="list-row-status">
                    <span className={`status-badge ${status.className}`}>
                      {status.label}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkflowPage
