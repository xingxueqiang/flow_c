import { useState, useRef, useEffect, useMemo } from 'react'
import './PropertyPanel.css'

const DEFAULT_PANEL_WIDTH = 360
const MIN_PANEL_WIDTH = 280
const MAX_PANEL_WIDTH = 720

function PropertyPanel({ selectedNode, selectedEdge, onUpdateNodeData, onDeleteNode, onDeleteEdge, nodeTemplates, uiResults = [] }) {
  const [collapsed, setCollapsed] = useState(false)
  const [panelWidth, setPanelWidth] = useState(DEFAULT_PANEL_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const fileInputRef = useRef(null)
  const initializedNodesRef = useRef(new Set())
  const resizeStateRef = useRef({ startX: 0, startWidth: DEFAULT_PANEL_WIDTH })
  
  // 当节点被选中时，初始化缺失的属性为默认值（只执行一次）
  useEffect(() => {
    if (selectedNode && selectedNode.data && nodeTemplates && !initializedNodesRef.current.has(selectedNode.id)) {
      const nodeType = selectedNode.data.nodeType
      const template = nodeTemplates[nodeType]
      if (template && template.properties) {
        const missingProps = {}
        template.properties.forEach(prop => {
          if (selectedNode.data[prop.key] === undefined && prop.default !== undefined) {
            missingProps[prop.key] = prop.default
          }
        })
        if (Object.keys(missingProps).length > 0) {
          initializedNodesRef.current.add(selectedNode.id)
          // 使用setTimeout避免在渲染过程中更新状态
          setTimeout(() => {
            onUpdateNodeData(selectedNode.id, missingProps)
          }, 0)
        }
      }
    }
  }, [selectedNode?.id, nodeTemplates])
  
  const handleInputChange = (key, value) => {
    if (selectedNode) {
      onUpdateNodeData(selectedNode.id, { [key]: value })
    }
  }
  
  // 检查属性是否应该显示
  const shouldShowProperty = (prop) => {
    if (!prop.showWhen) return true
    
    const conditions = prop.showWhen
    for (const [key, values] of Object.entries(conditions)) {
      const currentValue = selectedNode?.data?.[key]
      if (!values.includes(currentValue)) {
        return false
      }
    }
    return true
  }
  
  // 处理文件上传
  const handleFileUpload = (key, file) => {
    if (!file) return
    
    const reader = new FileReader()
    reader.onload = (event) => {
      const fileData = {
        name: file.name,
        size: file.size,
        type: file.type,
        content: event.target.result,
        uploadedAt: new Date().toISOString(),
      }
      handleInputChange(key, fileData)
    }
    reader.readAsDataURL(file)
  }

  const nodeUiResults = useMemo(() => {
    if (!selectedNode) return []

    return uiResults.filter((result) => {
      if (result.nodeId) {
        return result.nodeId === selectedNode.id
      }
      return result.label && result.label === selectedNode.data?.label
    })
  }, [selectedNode, uiResults])

  const shouldShowUiResults = selectedNode?.data?.nodeType === 'data-sink' && selectedNode?.data?.destination === 'frontend'

  useEffect(() => {
    if (!isResizing) return undefined

    const handleMouseMove = (event) => {
      const deltaX = resizeStateRef.current.startX - event.clientX
      const nextWidth = resizeStateRef.current.startWidth + deltaX
      const clampedWidth = Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, nextWidth))
      setPanelWidth(clampedWidth)
    }

    const handleMouseUp = () => {
      setIsResizing(false)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizing])

  const handleResizeStart = (event) => {
    if (collapsed) return
    event.preventDefault()
    resizeStateRef.current = {
      startX: event.clientX,
      startWidth: panelWidth,
    }
    setIsResizing(true)
  }

  const renderPropertyFields = () => {
    if (!selectedNode) return null
    const nodeType = selectedNode.data.nodeType
    const template = nodeTemplates[nodeType]
    if (!template || !template.properties) return null

    return (
      <div className="property-fields">
        {template.properties.map((prop) => {
          // 检查是否应该显示该属性
          if (!shouldShowProperty(prop)) return null
          
          return (
            <div key={prop.key} className="property-field">
              <label>{prop.label}</label>
              {prop.type === 'text' && (
                <input 
                  type="text" 
                  value={selectedNode.data[prop.key] || ''} 
                  onChange={(e) => handleInputChange(prop.key, e.target.value)}
                />
              )}
              {prop.type === 'number' && (
                <input 
                  type="number" 
                  value={selectedNode.data[prop.key] || ''} 
                  onChange={(e) => {
                    const rawValue = e.target.value
                    handleInputChange(prop.key, rawValue === '' ? '' : Number(rawValue))
                  }}
                />
              )}
              {prop.type === 'textarea' && (
                <textarea 
                  value={selectedNode.data[prop.key] || ''} 
                  onChange={(e) => handleInputChange(prop.key, e.target.value)}
                />
              )}
              {prop.type === 'select' && (
        <select 
          value={selectedNode.data[prop.key] !== undefined ? selectedNode.data[prop.key] : prop.default} 
          onChange={(e) => {
            e.stopPropagation()
            handleInputChange(prop.key, e.target.value)
          }}
        >
          {prop.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
              {prop.type === 'checkbox' && (
                <input 
                  type="checkbox" 
                  checked={selectedNode.data[prop.key] || false} 
                  onChange={(e) => handleInputChange(prop.key, e.target.checked)}
                />
              )}
              {prop.type === 'file' && (
                <div className="file-upload-field">
                  <input
                    type="file"
                    ref={fileInputRef}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) {
                        handleFileUpload(prop.key, file)
                      }
                    }}
                    accept=".json,.csv,.txt,.jpg,.jpeg,.png,.pdf"
                  />
                  <button 
                    className="upload-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    📤 选择文件
                  </button>
                  {selectedNode.data[prop.key] && (
                    <div className="uploaded-file-info">
                      <span className="file-name">{selectedNode.data[prop.key].name}</span>
                      <span className="file-size">({Math.round(selectedNode.data[prop.key].size / 1024)} KB)</span>
                      <button 
                        className="remove-file-btn"
                        onClick={() => handleInputChange(prop.key, null)}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const renderUiResults = () => {
    if (!shouldShowUiResults) return null

    return (
      <div className="property-section">
        <div className="property-section-header">
          <span>结果预览</span>
        </div>
        <div className="property-results-list">
          {nodeUiResults.map((result) => (
            <div key={result.id} className="property-result-item">
              <div className="property-result-meta">
                <span>{new Date(result.timestamp).toLocaleString()}</span>
              </div>
              {result.path && <div className="property-result-path">{result.path}</div>}
              <pre className="property-result-data">
                {JSON.stringify(result.data, null, 2)}
              </pre>
            </div>
          ))}
          {nodeUiResults.length === 0 && (
            <p className="property-result-empty">当前节点暂无结果，执行到该结果输出节点后会在此展示。</p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className={`property-panel ${collapsed ? 'collapsed' : ''} ${isResizing ? 'resizing' : ''}`}
      style={collapsed ? undefined : { width: `${panelWidth}px`, minWidth: `${panelWidth}px` }}
    >
      {!collapsed && (
        <div
          className="property-panel-resizer"
          onMouseDown={handleResizeStart}
          title="拖拽调整属性栏宽度"
        />
      )}
      <button 
        className="property-panel-toggle"
        onClick={() => setCollapsed(!collapsed)}
        title={collapsed ? '展开面板' : '折叠面板'}
      >
        {collapsed ? '◀' : '▶'}
      </button>
      
      <div className="property-panel-content">
        {!selectedNode && !selectedEdge && (
          <>
            <h2>属性面板</h2>
            <div className="empty-hint">
              <div className="empty-hint-icon">⚙️</div>
              <p>选择节点或连线以编辑属性</p>
            </div>
          </>
        )}

        {selectedEdge && (
          <>
            <h2>连线属性</h2>
            <div className="property-info">
              <div className="info-row">
                <span className="label">源节点:</span>
                <span className="value">{selectedEdge.source}</span>
              </div>
              <div className="info-row">
                <span className="label">目标节点:</span>
                <span className="value">{selectedEdge.target}</span>
              </div>
            </div>
            <button className="delete-btn" onClick={() => onDeleteEdge(selectedEdge.id)}>
              删除连线
            </button>
          </>
        )}

        {selectedNode && (
          <>
            <h2>{selectedNode.data.label} 属性</h2>
            <div className="property-info">
              <div className="info-row">
                <span className="label">节点ID:</span>
                <span className="value">{selectedNode.id}</span>
              </div>
              <div className="info-row">
                <span className="label">节点类型:</span>
                <span className="value">{selectedNode.data.nodeType}</span>
              </div>
            </div>
            {renderPropertyFields()}
            {renderUiResults()}
            <button className="delete-btn" onClick={() => onDeleteNode(selectedNode.id)}>
              删除节点
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export default PropertyPanel
