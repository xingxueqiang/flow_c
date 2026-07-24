import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import './Toolbar.css'

function Toolbar({
  onUndo,
  onRedo,
  onLayout,
  onValidate,
  onSaveCanvas,
  onPublishCanvasAsWorkflow,
  onTestRun,
  onNewCanvas,
  canUndo,
  canRedo,
  canvasName,
  onCanvasNameChange,
  collapsed,
  onToggleCollapse,
  onExportJSON,
  onExportYAML,
  onExportTemporal,
  onExportEKuiper,
  onExportHybrid,
  onOpenApprovalCenter,
  pendingApprovalCount = 0,
  currentUser,
}) {
  const navigate = useNavigate()
  const [isPublishing, setIsPublishing] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [isSavingCanvas, setIsSavingCanvas] = useState(false)
  const [showExportMenu, setShowExportMenu] = useState(false)

  const handleSaveCanvas = async () => {
    setIsSavingCanvas(true)
    await onSaveCanvas()
    setIsSavingCanvas(false)
  }

  const handlePublishCanvasAsWorkflow = async () => {
    setIsPublishing(true)
    await onPublishCanvasAsWorkflow()
    setIsPublishing(false)
  }

  const handleTestRun = async () => {
    setIsTesting(true)
    await onTestRun()
    setIsTesting(false)
  }

  const handleExport = (format) => {
    setShowExportMenu(false)
    switch (format) {
      case 'json':
        onExportJSON?.()
        break
      case 'yaml':
        onExportYAML?.()
        break
      case 'temporal':
        onExportTemporal?.()
        break
      case 'ekuiper':
        onExportEKuiper?.()
        break
      case 'hybrid':
        onExportHybrid?.()
        break
    }
  }

  return (
    <div className={`toolbar ${collapsed ? 'collapsed' : ''}`}>
      <div className="toolbar-left">
        <button 
          className="toolbar-collapse-btn"
          onClick={onToggleCollapse}
          title={collapsed ? '展开工具栏' : '折叠工具栏'}
        >
          {collapsed ? '▼' : '▲'}
        </button>
        
        <h1 className="toolbar-title">
          {collapsed ? 'Flow-C' : 'Flow-C Designer'}
        </h1>
        
        {!collapsed && (
          <>
            <div className="name-input-group">
              <label>画布</label>
              <input
                type="text"
                value={canvasName}
                onChange={(e) => onCanvasNameChange(e.target.value)}
                placeholder="画布名称"
                className="name-input"
              />
            </div>
          </>
        )}
      </div>
      
      {!collapsed && (
        <div className="toolbar-center">
          <div className="btn-group">
            <button className="toolbar-btn" onClick={onNewCanvas} title="新建空白画布">
              ✨ 新建
            </button>
            <button className="toolbar-btn primary" onClick={handleSaveCanvas} disabled={isSavingCanvas}>
              {isSavingCanvas ? '...' : '保存画布'}
            </button>
            <button className="toolbar-btn warning" onClick={handleTestRun} disabled={isTesting}>
              {isTesting ? '...' : '测试运行'}
            </button>
            <button className="toolbar-btn success" onClick={handlePublishCanvasAsWorkflow} disabled={isPublishing}>
              {isPublishing ? '...' : '发布为工作流'}
            </button>
            
            {/* 导出下拉菜单 */}
            <div className="export-dropdown">
              <button 
                className="toolbar-btn" 
                onClick={() => setShowExportMenu(!showExportMenu)}
                title="导出多种格式"
              >
                📤 导出 {showExportMenu ? '▲' : '▼'}
              </button>
              {showExportMenu && (
                <div className="export-menu">
                  <button onClick={() => handleExport('hybrid')} className="hybrid-export">
                    🎯 智能导出 - 自动识别引擎
                  </button>
                  <div className="export-divider" />
                  <button onClick={() => handleExport('json')}>
                    📄 JSON - 画布数据
                  </button>
                  <button onClick={() => handleExport('yaml')}>
                    📋 Argo YAML - Kubernetes部署
                  </button>
                  <button onClick={() => handleExport('temporal')}>
                    ⚡ Temporal JS - Temporal引擎
                  </button>
                  <button onClick={() => handleExport('ekuiper')}>
                    🌊 eKuiper JSON - 边缘规则
                  </button>
                </div>
              )}
            </div>
          </div>
          
          <div className="toolbar-divider" />
          
          <div className="btn-group">
            <button className="toolbar-btn icon-btn" onClick={onValidate} title="校验">
              ✅
            </button>
            <button className="toolbar-btn icon-btn" onClick={onLayout} title="布局">
              🔄
            </button>
            <button className="toolbar-btn icon-btn" onClick={onUndo} disabled={!canUndo} title="撤销">
              ↩️
            </button>
            <button className="toolbar-btn icon-btn" onClick={onRedo} disabled={!canRedo} title="重做">
              ↪️
            </button>
          </div>
          
          <div className="toolbar-divider" />
          
          <div className="btn-group">
            <button className="toolbar-btn" onClick={() => navigate('/canvas')} title="画布管理">
              📋 画布
            </button>
            <button className="toolbar-btn" onClick={() => navigate('/workflow')} title="工作流管理">
              📂 工作流
            </button>
          </div>
        </div>
      )}

      <div className="toolbar-right">
        {/* 用户信息 */}
        {currentUser && (
          <div className="user-info">
            <span className="user-avatar">👤</span>
            <span className="user-name">{currentUser.username}</span>
          </div>
        )}
        
        {/* 审批中心按钮 */}
        {onOpenApprovalCenter && (
          <button
            className="approval-btn"
            onClick={onOpenApprovalCenter}
            title="审批中心"
          >
            🔔
            {pendingApprovalCount > 0 && (
              <span className="approval-badge">{pendingApprovalCount}</span>
            )}
          </button>
        )}
        
        <span className="status-indicator online">● 已连接</span>
      </div>
    </div>
  )
}

export default Toolbar
