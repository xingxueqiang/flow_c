import { useState, useEffect, useMemo } from 'react'

function WorkflowManager({ onClose, onSelectWorkflow }) {
  const [workflows, setWorkflows] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')

  useEffect(() => {
    loadWorkflows()
  }, [])

  const loadWorkflows = () => {
    const saved = localStorage.getItem('workflows')
    if (saved) {
      try {
        setWorkflows(JSON.parse(saved))
      } catch (e) {
        setWorkflows([])
      }
    } else {
      const defaultWorkflows = [
        {
          id: 'workflow-1',
          name: 'training-pipeline',
          description: '模型训练流水线',
          status: 'running',
          createdAt: '2024-01-15 10:30:00',
          updatedAt: '2024-01-15 14:20:00',
          runCount: 15,
          lastRunTime: '2024-01-15 14:20:00'
        },
        {
          id: 'workflow-2',
          name: 'data-processing',
          description: '数据处理工作流',
          status: 'completed',
          createdAt: '2024-01-14 09:00:00',
          updatedAt: '2024-01-14 11:30:00',
          runCount: 8,
          lastRunTime: '2024-01-14 11:30:00'
        },
        {
          id: 'workflow-3',
          name: 'edge-inference',
          description: '边缘推理规则',
          status: 'stopped',
          createdAt: '2024-01-13 15:00:00',
          updatedAt: '2024-01-13 16:45:00',
          runCount: 3,
          lastRunTime: '2024-01-13 16:45:00'
        },
        {
          id: 'workflow-4',
          name: 'model-deployment',
          description: '模型部署工作流',
          status: 'failed',
          createdAt: '2024-01-12 08:00:00',
          updatedAt: '2024-01-12 09:15:00',
          runCount: 2,
          lastRunTime: '2024-01-12 09:15:00',
          errorMessage: '连接超时'
        },
        {
          id: 'workflow-5',
          name: 'video-analysis',
          description: '视频流分析工作流',
          status: 'running',
          createdAt: '2024-01-11 07:00:00',
          updatedAt: '2024-01-16 10:00:00',
          runCount: 23,
          lastRunTime: '2024-01-16 10:00:00'
        }
      ]
      localStorage.setItem('workflows', JSON.stringify(defaultWorkflows))
      setWorkflows(defaultWorkflows)
    }
  }

  const getStatusStyle = (status) => {
    switch (status) {
      case 'running':
        return { label: '运行中', className: 'status-running', icon: '🟢' }
      case 'completed':
        return { label: '已完成', className: 'status-completed', icon: '🔵' }
      case 'stopped':
        return { label: '已停止', className: 'status-stopped', icon: '⚪' }
      case 'failed':
        return { label: '失败', className: 'status-failed', icon: '🔴' }
      case 'pending':
        return { label: '待启动', className: 'status-pending', icon: '🟡' }
      default:
        return { label: status, className: 'status-unknown', icon: '⚫' }
    }
  }

  const handleStart = (workflow) => {
    const updated = workflows.map(w =>
      w.id === workflow.id ? { ...w, status: 'running', updatedAt: new Date().toLocaleString() } : w
    )
    setWorkflows(updated)
    localStorage.setItem('workflows', JSON.stringify(updated))
  }

  const handleStop = (workflow) => {
    const updated = workflows.map(w =>
      w.id === workflow.id ? { ...w, status: 'stopped', updatedAt: new Date().toLocaleString() } : w
    )
    setWorkflows(updated)
    localStorage.setItem('workflows', JSON.stringify(updated))
  }

  const handleDelete = (workflow) => {
    if (confirm(`确定删除工作流 "${workflow.name}" 吗？`)) {
      const updated = workflows.filter(w => w.id !== workflow.id)
      setWorkflows(updated)
      localStorage.setItem('workflows', JSON.stringify(updated))
    }
  }

  const handleLoad = (workflow) => {
    const savedWorkflow = localStorage.getItem(`workflow-${workflow.name}`)
    if (savedWorkflow) {
      try {
        const data = JSON.parse(savedWorkflow)
        onSelectWorkflow(data)
      } catch (e) {
        alert('加载工作流失败')
      }
    } else {
      alert('未找到工作流数据')
    }
    onClose()
  }

  const handleExport = (workflow) => {
    const savedWorkflow = localStorage.getItem(`workflow-${workflow.name}`)
    const exportData = savedWorkflow ? JSON.parse(savedWorkflow) : workflow
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${workflow.name || 'workflow'}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredWorkflows = useMemo(() => {
    return workflows.filter(workflow => {
      const matchesSearch = workflow.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                           workflow.description.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesFilter = filterStatus === 'all' || workflow.status === filterStatus
      return matchesSearch && matchesFilter
    })
  }, [workflows, searchQuery, filterStatus])

  return (
    <div className="workflow-manager">
      <div className="wm-header">
        <div className="wm-title">
          <h2>📋 工作流管理</h2>
          <p>管理和监控所有工作流</p>
        </div>
        <button className="wm-close-btn" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="wm-content">
        <div className="wm-search-bar">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="搜索工作流名称或描述..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            {searchQuery && (
              <button className="clear-search" onClick={() => setSearchQuery('')}>✕</button>
            )}
          </div>
          
          <div className="filter-buttons">
            {[
              { id: 'all', label: '全部' },
              { id: 'running', label: '运行中' },
              { id: 'completed', label: '已完成' },
              { id: 'stopped', label: '已停止' },
              { id: 'failed', label: '失败' }
            ].map(filter => (
              <button
                key={filter.id}
                className={`filter-btn ${filterStatus === filter.id ? 'active' : ''}`}
                onClick={() => setFilterStatus(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className="wm-list">
          {filteredWorkflows.length > 0 ? (
            <div className="workflow-row-list">
              {filteredWorkflows.map(workflow => {
                const status = getStatusStyle(workflow.status)
                return (
                  <div key={workflow.id} className="workflow-list-row">
                    <div className="workflow-row-left">
                      <div className="workflow-row-title">
                        <span className="workflow-name" title={workflow.name}>{workflow.name}</span>
                      </div>

                      <div className="workflow-row-meta">
                        {workflow.canvasName ? (
                          <span className="canvas-source" title={workflow.canvasName}>
                            {workflow.canvasName}
                          </span>
                        ) : (
                          <span className="canvas-source unknown">未知来源画布</span>
                        )}
                        {workflow.description && (
                          <span className="workflow-info-chip" title={workflow.description}>
                            {workflow.description}
                          </span>
                        )}
                        <span className="workflow-info-chip" title={workflow.lastRunTime}>
                          {workflow.lastRunTime || '未运行'}
                        </span>
                        <span className="workflow-info-chip">
                          {workflow.runCount || 0} 次运行
                        </span>
                      </div>
                    </div>

                    <div className="workflow-row-right">
                      <div className="action-buttons">
                        <button
                          className="action-btn btn-start"
                          onClick={() => handleStart(workflow)}
                          disabled={workflow.status === 'running'}
                          title="启动"
                        >
                          启动
                        </button>
                        <button
                          className="action-btn btn-stop"
                          onClick={() => handleStop(workflow)}
                          disabled={workflow.status === 'stopped' || workflow.status === 'completed'}
                          title="停止"
                        >
                          停止
                        </button>
                        <button
                          className="action-btn btn-load"
                          onClick={() => handleLoad(workflow)}
                          title="加载"
                        >
                          加载
                        </button>
                        <button
                          className="action-btn btn-export"
                          onClick={() => handleExport(workflow)}
                          title="导出"
                        >
                          导出
                        </button>
                        <button
                          className="action-btn btn-delete"
                          onClick={() => handleDelete(workflow)}
                          title="删除"
                        >
                          删除
                        </button>
                      </div>

                      <div className="workflow-row-badges">
                        <span className={`status-badge ${status.className}`}>
                          {status.label}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">🔍</div>
              <p>未找到匹配的工作流</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default WorkflowManager
