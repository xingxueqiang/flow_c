/**
 * 画布管理组件
 * 
 * 功能：
 * - 画布列表展示
 * - 新建画布
 * - 编辑画布（二次编辑）
 * - 复制画布（需重新命名）
 * - 删除画布（检查是否被工作流使用）
 */
import { useState, useEffect } from 'react'
import './CanvasManager.css'

const CANVAS_STORAGE_KEY = 'flow-c-canvases'
const WORKFLOW_STORAGE_KEY = 'workflows'

function CanvasManager({ isOpen, onClose, onLoadCanvas, onCreateNew }) {
  const [canvases, setCanvases] = useState([])
  const [workflows, setWorkflows] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [editingCanvas, setEditingCanvas] = useState(null)
  const [showNewDialog, setShowNewDialog] = useState(false)
  const [showCopyDialog, setShowCopyDialog] = useState(null)
  const [newName, setNewName] = useState('')
  
  // 加载画布和工作流列表
  useEffect(() => {
    if (isOpen) {
      loadCanvases()
      loadWorkflows()
    }
  }, [isOpen])
  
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
      status: 'draft', // draft | published
      workflowCount: 0,
    }
    
    const newCanvases = [...canvases, newCanvas]
    saveCanvases(newCanvases)
    
    setShowNewDialog(false)
    setNewName('')
    
    // 跳转到新画布编辑
    onCreateNew?.(newCanvas)
    onClose()
  }
  
  // 打开画布编辑
  const handleEditCanvas = (canvas) => {
    onLoadCanvas?.(canvas)
    onClose()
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

  const handleExportCanvas = (canvas) => {
    const exportData = {
      id: canvas.id,
      name: canvas.name,
      nodes: canvas.nodes || [],
      edges: canvas.edges || [],
      variables: canvas.variables || [],
      triggers: canvas.triggers || [],
      status: canvas.status,
      createdAt: canvas.createdAt,
      updatedAt: canvas.updatedAt,
      workflowCount: canvas.workflowCount || 0,
      copiedFrom: canvas.copiedFrom || null,
      copiedFromName: canvas.copiedFromName || null
    }

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${canvas.name || 'canvas'}.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  
  // 过滤画布列表
  const filteredCanvases = canvases.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase())
  )
  
  if (!isOpen) return null
  
  return (
    <div className="canvas-manager-overlay">
      <div className="canvas-manager">
        <div className="manager-header">
          <h2>画布管理</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="manager-toolbar">
          <button 
            className="btn btn-primary"
            onClick={() => setShowNewDialog(true)}
          >
            ✨ 新建画布
          </button>
          
          <input
            type="text"
            className="search-input"
            placeholder="搜索画布..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <div className="canvas-list">
          {filteredCanvases.length === 0 ? (
            <div className="empty-state">
              <p>暂无画布</p>
              <button 
                className="btn btn-secondary"
                onClick={() => setShowNewDialog(true)}
              >
                创建第一个画布
              </button>
            </div>
          ) : (
            <div className="canvas-row-list">
              {filteredCanvases.map(canvas => {
                const isUsed = isCanvasUsed(canvas.id)
                const usedWorkflows = getWorkflowsUsingCanvas(canvas.id)
                
                return (
                  <div key={canvas.id} className="canvas-list-row">
                    <div className="canvas-row-left">
                      <div className="canvas-row-title">
                        <span className="canvas-icon">🎨</span>
                        <span className="canvas-name" title={canvas.name}>{canvas.name}</span>
                      </div>

                      <div className="canvas-row-meta">
                        <span className="canvas-info-chip">
                          {canvas.nodes?.length || 0} 节点
                        </span>
                        <span className="canvas-info-chip">
                          {canvas.edges?.length || 0} 连线
                        </span>
                        {canvas.copiedFromName && (
                          <span className="canvas-info-chip" title={`复制自 ${canvas.copiedFromName}`}>
                            复制自 {canvas.copiedFromName}
                          </span>
                        )}
                        <span className="canvas-row-date">
                          {new Date(canvas.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="canvas-row-right">
                      <div className="canvas-actions">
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

                      <div className="canvas-row-badges">
                        <span className={`canvas-status status-${canvas.status}`}>
                          {canvas.status === 'draft' ? '草稿' : '已发布'}
                        </span>
                        {usedWorkflows.length > 0 && (
                          <span
                            className="canvas-usage-badge"
                            title={usedWorkflows.map((w) => w.name).join('、')}
                          >
                            {usedWorkflows.length} 个工作流使用中
                          </span>
                        )}
                      </div>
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
                <label>画布名称</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="输入画布名称..."
                  autoFocus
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
                  创建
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
    </div>
  )
}

export default CanvasManager
