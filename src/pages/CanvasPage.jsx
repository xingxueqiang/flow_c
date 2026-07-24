/**
 * 画布管理页面（独立页面）
 * 
 * 功能：
 * - 画布列表展示
 * - 新建画布
 * - 编辑画布（跳转到编辑器）
 * - 复制画布（需重新命名）
 * - 删除画布（检查是否被工作流使用）
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import './CanvasPage.css'

const CANVAS_STORAGE_KEY = 'flow-c-canvases'
const WORKFLOW_STORAGE_KEY = 'workflows'

function CanvasPage() {
  const navigate = useNavigate()
  const [canvases, setCanvases] = useState([])
  const [workflows, setWorkflows] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [showNewDialog, setShowNewDialog] = useState(false)
  const [showCopyDialog, setShowCopyDialog] = useState(null)
  const [newName, setNewName] = useState('')
  
  // 加载画布和工作流列表
  useEffect(() => {
    loadCanvases()
    loadWorkflows()
  }, [])
  
  const loadCanvases = () => {
    try {
      const saved = localStorage.getItem(CANVAS_STORAGE_KEY)
      if (saved) {
        setCanvases(JSON.parse(saved))
      }
    } catch (e) {
      console.error('加载画布失败:', e)
    }
  }
  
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
  
  const saveCanvases = (newCanvases) => {
    localStorage.setItem(CANVAS_STORAGE_KEY, JSON.stringify(newCanvases))
    setCanvases(newCanvases)
  }
  
  // 检查画布是否被工作流使用
  const isCanvasUsed = (canvasId) => {
    return workflows.some(w => w.canvasId === canvasId)
  }
  
  // 获取使用该画布的工作流列表
  const getWorkflowsUsingCanvas = (canvasId) => {
    return workflows.filter(w => w.canvasId === canvasId)
  }
  
  // 新建画布
  const handleCreateNew = () => {
    if (!newName.trim()) {
      alert('请输入画布名称')
      return
    }
    
    const now = new Date().toISOString()
    const newCanvas = {
      id: `canvas-${Date.now()}`,
      name: newName.trim(),
      nodes: [],
      edges: [],
      variables: [],
      triggers: [],
      createdAt: now,
      updatedAt: now,
      status: 'draft',
      workflowCount: 0,
    }
    
    const newCanvases = [...canvases, newCanvas]
    saveCanvases(newCanvases)
    
    setShowNewDialog(false)
    setNewName('')
    
    // 跳转到编辑器页面，并携带画布信息
    navigate('/', { state: { canvas: newCanvas, action: 'create' } })
  }
  
  // 打开画布编辑
  const handleEditCanvas = (canvas) => {
    navigate('/', { state: { canvas, action: 'edit' } })
  }
  
  // 复制画布
  const handleCopyCanvas = () => {
    if (!newName.trim()) {
      alert('请输入新画布名称')
      return
    }
    
    const sourceCanvas = showCopyDialog
    const now = new Date().toISOString()
    
    const newCanvas = {
      id: `canvas-${Date.now()}`,
      name: newName.trim(),
      nodes: sourceCanvas.nodes || [],
      edges: sourceCanvas.edges || [],
      variables: sourceCanvas.variables || [],
      triggers: sourceCanvas.triggers || [],
      createdAt: now,
      updatedAt: now,
      status: 'draft',
      workflowCount: 0,
      copiedFrom: sourceCanvas.id,
      copiedFromName: sourceCanvas.name,
    }
    
    const newCanvases = [...canvases, newCanvas]
    saveCanvases(newCanvases)
    
    setShowCopyDialog(null)
    setNewName('')
    
    alert(`画布已复制，新名称: ${newName}`)
  }
  
  // 删除画布
  const handleDeleteCanvas = (canvas) => {
    if (isCanvasUsed(canvas.id)) {
      const usedWorkflows = getWorkflowsUsingCanvas(canvas.id)
      const workflowNames = usedWorkflows.map(w => w.name).join(', ')
      alert(`此画布被以下工作流使用，无法删除：\n${workflowNames}`)
      return
    }
    
    if (!confirm(`确定要删除画布 "${canvas.name}" 吗？`)) {
      return
    }
    
    // 删除画布数据
    localStorage.removeItem(`canvas-${canvas.id}`)
    
    // 从列表中移除
    const newCanvases = canvases.filter(c => c.id !== canvas.id)
    saveCanvases(newCanvases)
  }
  
  // 发布画布（生成工作流）
  const handlePublishCanvas = (canvas) => {
    const workflowName = `${canvas.name}-workflow-${Date.now()}`
    
    const workflow = {
      id: `workflow-${Date.now()}`,
      name: workflowName,
      canvasId: canvas.id,
      canvasName: canvas.name,
      nodes: canvas.nodes,
      edges: canvas.edges,
      variables: canvas.variables,
      triggers: canvas.triggers,
      createdAt: new Date().toISOString(),
      status: 'created',
    }
    
    // 保存工作流
    const newWorkflows = [...workflows, workflow]
    localStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(newWorkflows))
    setWorkflows(newWorkflows)
    
    // 更新画布状态
    const newCanvases = canvases.map(c => {
      if (c.id === canvas.id) {
        return {
          ...c,
          status: 'published',
          workflowCount: (c.workflowCount || 0) + 1,
          updatedAt: new Date().toISOString(),
        }
      }
      return c
    })
    saveCanvases(newCanvases)
    
    alert(`工作流已创建: ${workflowName}`)
  }
  
  // 导入画布
  const handleImportCanvas = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = (e) => {
      const file = e.target.files?.[0]
      if (file) {
        const reader = new FileReader()
        reader.onload = (event) => {
          try {
            const canvasData = JSON.parse(event.target.result)
            const now = new Date().toISOString()
            
            const newCanvas = {
              ...canvasData,
              id: `canvas-${Date.now()}`,
              name: canvasData.name || file.name.replace('.json', ''),
              createdAt: now,
              updatedAt: now,
              status: 'draft',
            }
            
            const newCanvases = [...canvases, newCanvas]
            saveCanvases(newCanvases)
            alert('画布导入成功！')
          } catch (err) {
            alert('导入失败：文件格式错误')
          }
        }
        reader.readAsText(file)
      }
    }
    input.click()
  }
  
  // 导出画布
  const handleExportCanvas = (canvas) => {
    const canvasData = localStorage.getItem(`canvas-${canvas.id}`)
    const content = canvasData || JSON.stringify(canvas, null, 2)
    const blob = new Blob([content], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${canvas.name}.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  
  // 返回编辑器
  const handleBack = () => {
    navigate('/')
  }
  
  // 过滤画布列表
  const filteredCanvases = canvases.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase())
  )
  
  return (
    <div className="canvas-page">
      {/* 顶部导航 */}
      <header className="page-header">
        <div className="header-left">
          <button className="back-btn" onClick={handleBack}>
            ← 返回编辑器
          </button>
          <h1>📋 画布管理</h1>
        </div>
        <div className="header-right">
          <button className="btn btn-secondary" onClick={handleImportCanvas}>
            📥 导入画布
          </button>
          <button 
            className="btn btn-primary"
            onClick={() => setShowNewDialog(true)}
          >
            ✨ 新建画布
          </button>
        </div>
      </header>
      
      {/* 工具栏 */}
      <div className="page-toolbar">
        <div className="search-box">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="搜索画布..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <div className="stats">
          <span className="stat-item">
            总计: <strong>{canvases.length}</strong> 个画布
          </span>
          <span className="stat-item">
            草稿: <strong>{canvases.filter(c => c.status === 'draft').length}</strong>
          </span>
          <span className="stat-item">
            已发布: <strong>{canvases.filter(c => c.status === 'published').length}</strong>
          </span>
        </div>
      </div>
      
      {/* 画布列表 */}
      <div className="page-content">
        {filteredCanvases.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🎨</div>
            <p>暂无画布</p>
            <button 
              className="btn btn-secondary"
              onClick={() => setShowNewDialog(true)}
            >
              创建第一个画布
            </button>
          </div>
        ) : (
          <div className="canvas-list">
            {filteredCanvases.map(canvas => {
              const isUsed = isCanvasUsed(canvas.id)
              const usedWorkflows = getWorkflowsUsingCanvas(canvas.id)
              
              return (
                <div key={canvas.id} className="canvas-list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">
                      <span className="canvas-icon">🎨</span>
                      <span className="canvas-name">{canvas.name}</span>
                    </div>

                    <div className="list-row-meta">
                      <span className="info-chip">
                        {new Date(canvas.updatedAt).toLocaleDateString()}
                      </span>
                      <span className="info-chip">
                        {canvas.nodes?.length || 0} 节点
                      </span>
                      <span className="info-chip">
                        {canvas.edges?.length || 0} 连线
                      </span>
                      <span className="info-chip">
                        {canvas.workflowCount || 0} 工作流
                      </span>
                      {canvas.copiedFrom && (
                        <span className="info-chip info-chip-source" title={`复制自 ${canvas.copiedFromName}`}>
                          复制自 {canvas.copiedFromName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="list-row-actions">
                    <button 
                      className="btn btn-sm btn-primary"
                      onClick={() => handleEditCanvas(canvas)}
                    >
                      编辑
                    </button>
                    <button 
                      className="btn btn-sm btn-secondary"
                      onClick={() => setShowCopyDialog(canvas)}
                    >
                      复制
                    </button>
                    <button 
                      className="btn btn-sm btn-success"
                      onClick={() => handlePublishCanvas(canvas)}
                      disabled={canvas.nodes?.length === 0}
                    >
                      发布
                    </button>
                    <button 
                      className="btn btn-sm btn-secondary"
                      onClick={() => handleExportCanvas(canvas)}
                    >
                      导出
                    </button>
                    <button 
                      className="btn btn-sm btn-danger"
                      onClick={() => handleDeleteCanvas(canvas)}
                      disabled={isUsed}
                      title={isUsed ? '画布被工作流使用，无法删除' : '删除画布'}
                    >
                      删除
                    </button>
                  </div>

                  <div className="list-row-status">
                    <span className={`status-badge status-${canvas.status}`}>
                      {canvas.status === 'draft' ? '草稿' : '已发布'}
                    </span>
                    {isUsed && (
                      <span
                        className="status-badge status-using"
                        title={usedWorkflows.map(w => w.name).join('、')}
                      >
                        {usedWorkflows.length} 个工作流使用中
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      
      {/* 新建画布对话框 */}
      {showNewDialog && (
        <div className="dialog-overlay">
          <div className="dialog">
            <h3>新建画布</h3>
            <div className="form-group">
              <label>画布名称 *</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="输入画布名称..."
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleCreateNew()}
              />
            </div>
            <div className="dialog-actions">
              <button 
                className="btn btn-secondary"
                onClick={() => {
                  setShowNewDialog(false)
                  setNewName('')
                }}
              >
                取消
              </button>
              <button 
                className="btn btn-primary"
                onClick={handleCreateNew}
              >
                创建并编辑
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* 复制画布对话框 */}
      {showCopyDialog && (
        <div className="dialog-overlay">
          <div className="dialog">
            <h3>复制画布</h3>
            <p className="dialog-hint">
              源画布: {showCopyDialog.name}
            </p>
            <div className="form-group">
              <label>新画布名称 *</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={`${showCopyDialog.name}-副本`}
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleCopyCanvas()}
              />
            </div>
            <div className="dialog-actions">
              <button 
                className="btn btn-secondary"
                onClick={() => {
                  setShowCopyDialog(null)
                  setNewName('')
                }}
              >
                取消
              </button>
              <button 
                className="btn btn-primary"
                onClick={handleCopyCanvas}
              >
                复制
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default CanvasPage
