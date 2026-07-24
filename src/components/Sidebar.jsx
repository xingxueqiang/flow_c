import { useState, useEffect } from 'react'
import { SERVICE_REGISTRY, PLATFORM, CATEGORIES } from '../utils/serviceHub'
import './Sidebar.css'
import CustomNodeManager from './CustomNodeManager'

const CUSTOM_NODES_KEY = 'flow-c-custom-nodes'
const CUSTOM_GROUPS_KEY = 'flow-c-custom-groups'

function Sidebar({ activeZone, onCreateCustomNode, authToken }) {
  // 所有分类默认折叠
  const [expandedCategories, setExpandedCategories] = useState({})
  
  // 自定义节点数据
  const [customGroups, setCustomGroups] = useState([])
  const [customNodes, setCustomNodes] = useState([])
  const [expandedCustomGroups, setExpandedCustomGroups] = useState({})
  const [showNodeManager, setShowNodeManager] = useState(false)
  const [editingNodeId, setEditingNodeId] = useState(null) // 要编辑的算子ID
  
  // 加载自定义节点数据
  useEffect(() => {
    loadData()
    
    // 监听存储变化
    const handleStorageChange = () => loadData()
    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])
  
  const loadData = () => {
    try {
      const savedGroups = localStorage.getItem(CUSTOM_GROUPS_KEY)
      const savedNodes = localStorage.getItem(CUSTOM_NODES_KEY)
      if (savedGroups) setCustomGroups(JSON.parse(savedGroups))
      if (savedNodes) setCustomNodes(JSON.parse(savedNodes))
    } catch (e) {
      console.error('加载自定义节点数据失败:', e)
    }
  }
  
  const onDragStart = (event, nodeType) => {
    event.dataTransfer.setData('application/reactflow', nodeType)
    event.dataTransfer.effectAllowed = 'move'
    event.target.classList.add('dragging')
  }

  const onDragEnd = (event) => {
    event.target.classList.remove('dragging')
  }

  const toggleCategory = (category) => {
    setExpandedCategories(prev => ({
      ...prev,
      [category]: !prev[category]
    }))
  }
  
  const toggleCustomGroup = (groupId) => {
    setExpandedCustomGroups(prev => ({
      ...prev,
      [groupId]: !prev[groupId]
    }))
  }
  
  // 处理编辑自定义节点
  const handleEditCustomNode = (nodeId) => {
    setEditingNodeId(nodeId)
    setShowNodeManager(true)
  }

  const getServicesByCategory = (categoryId) => {
    if (categoryId === 'cloud') {
      return SERVICE_REGISTRY.filter(service => service.platform === PLATFORM.CLOUD)
    } else if (categoryId === 'edge') {
      return SERVICE_REGISTRY.filter(service => service.platform === PLATFORM.EDGE)
    } else if (categoryId === 'connector') {
      return SERVICE_REGISTRY.filter(service => service.platform === PLATFORM.BOTH)
    }
    return []
  }
  
  const getCustomNodesByGroup = (groupId) => {
    return customNodes.filter(n => n.groupId === groupId)
  }
  
  const getDefaultCustomNodes = () => {
    return customNodes.filter(n => !n.groupId)
  }

  const getPlatformBadge = (platform) => {
    switch (platform) {
      case PLATFORM.CLOUD:
        return { text: '云', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.15)' }
      case PLATFORM.EDGE:
        return { text: '边', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.15)' }
      case PLATFORM.BOTH:
        return { text: '云+边', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)' }
      default:
        return null
    }
  }

  return (
    <div className="sidebar">
      {/* 紧凑的头部 */}
      <div className="sidebar-header">
        <div className="header-row">
          <h2>组件库</h2>
          <span className="sidebar-hint">拖拽节点到画布</span>
        </div>
      </div>
      
      {/* 分类列表 - 支持滚动 */}
      <div className="category-list">
        {CATEGORIES.map(({ id, name, icon, color }) => {
          const services = getServicesByCategory(id)
          
          return (
            <div key={id} className="category-section">
              <button 
                className="category-header"
                onClick={() => toggleCategory(id)}
                style={{ 
                  '--category-color': color,
                  '--category-bg': `${color}24`
                }}
              >
                <span className="category-icon">
                  {expandedCategories[id] ? '▼' : '▶'}
                </span>
                <span className="category-icon-emoji">{icon}</span>
                <span className="category-label">{name}</span>
                <span className="category-count" style={{ backgroundColor: `${color}24`, color }}>
                  {services.length}
                </span>
              </button>
              
              {expandedCategories[id] && (
                <div className="node-list" style={{ borderLeftColor: color }}>
                  {services.map((service) => {
                    const badge = getPlatformBadge(service.platform)
                    return (
                      <div
                        key={service.id}
                        className={`node-item ${service.id}`}
                        draggable
                        onDragStart={(e) => onDragStart(e, service.id)}
                        onDragEnd={onDragEnd}
                        title={service.description}
                      >
                        <span className="node-icon">{service.icon}</span>
                        <span className="node-label">{service.name}</span>
                        {badge && (
                          <span 
                            className="platform-badge"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            {badge.text}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
              
              {/* 在通用分类下显示创建自定义节点按钮 */}
              {id === 'connector' && !expandedCategories[id] && (
                <div className="custom-node-entry-inline">
                  <button 
                    className="create-custom-btn-inline"
                    onClick={() => setShowNodeManager(true)}
                  >
                    ✨ 创建自定义节点
                  </button>
                </div>
              )}
            </div>
          )
        })}
        
        {/* 自定义节点分组 */}
        {(customGroups.length > 0 || getDefaultCustomNodes().length > 0) && (
          <div className="custom-nodes-section">
            <div className="section-divider">
              <span>自定义节点</span>
            </div>
            
            {/* 默认自定义节点列表 */}
            {getDefaultCustomNodes().length > 0 && (
              <div className="category-section">
                <button 
                  className="category-header"
                  onClick={() => toggleCustomGroup('default')}
                  style={{ '--category-color': '#6366f1', '--category-bg': 'rgba(99, 102, 241, 0.24)' }}
                >
                  <span className="category-icon">
                    {expandedCustomGroups['default'] ? '▼' : '▶'}
                  </span>
                  <span className="category-icon-emoji">🔧</span>
                  <span className="category-label">默认列表</span>
                  <span className="category-count" style={{ backgroundColor: 'rgba(99, 102, 241, 0.24)', color: '#6366f1' }}>
                    {getDefaultCustomNodes().length}
                  </span>
                </button>
                
                {expandedCustomGroups['default'] && (
                  <div className="node-list custom-node-list" style={{ borderLeftColor: '#6366f1' }}>
                    {getDefaultCustomNodes().map(node => (
                      <div
                        key={node.id}
                        className="node-item custom-node-item"
                        draggable
                        onDragStart={(e) => onDragStart(e, node.id)}
                        onDragEnd={onDragEnd}
                        title={node.description}
                      >
                        <span className="node-icon">{node.icon}</span>
                        <span className="node-label">{node.name}</span>
                        <span 
                          className={`platform-badge ${node.platform === 'edge' ? 'edge-badge' : 'cloud-badge'}`}
                        >
                          {node.platform === 'edge' ? '边端' : '云端'}
                        </span>
                        <button 
                          className="node-edit-btn"
                          onClick={(e) => { e.stopPropagation(); handleEditCustomNode(node.id) }}
                          title="编辑算子"
                        >
                          ✏️
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            
            {/* 项目分组 */}
            {customGroups.map(group => (
              <div key={group.id} className="category-section">
                <button 
                  className="category-header"
                  onClick={() => toggleCustomGroup(group.id)}
                  style={{ '--category-color': '#8b5cf6', '--category-bg': 'rgba(139, 92, 246, 0.24)' }}
                >
                  <span className="category-icon">
                    {expandedCustomGroups[group.id] ? '▼' : '▶'}
                  </span>
                  <span className="category-icon-emoji">📂</span>
                  <span className="category-label">{group.name}</span>
                  <span className="category-count" style={{ backgroundColor: 'rgba(139, 92, 246, 0.24)', color: '#8b5cf6' }}>
                    {getCustomNodesByGroup(group.id).length}
                  </span>
                </button>
                
                {expandedCustomGroups[group.id] && (
                  <div className="node-list custom-node-list" style={{ borderLeftColor: '#8b5cf6' }}>
                    {getCustomNodesByGroup(group.id).map(node => (
                      <div
                        key={node.id}
                        className="node-item custom-node-item"
                        draggable
                        onDragStart={(e) => onDragStart(e, node.id)}
                        onDragEnd={onDragEnd}
                        title={node.description}
                      >
                        <span className="node-icon">{node.icon}</span>
                        <span className="node-label">{node.name}</span>
                        <span 
                          className={`platform-badge ${node.platform === 'edge' ? 'edge-badge' : 'cloud-badge'}`}
                        >
                          {node.platform === 'edge' ? '边端' : '云端'}
                        </span>
                        <button 
                          className="node-edit-btn"
                          onClick={(e) => { e.stopPropagation(); handleEditCustomNode(node.id) }}
                          title="编辑算子"
                        >
                          ✏️
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      
      {/* 自定义节点管理器 */}
      <CustomNodeManager
        isOpen={showNodeManager}
        initialNodeId={editingNodeId}
        onClose={() => {
          setShowNodeManager(false)
          setEditingNodeId(null)
        }}
        onSave={(node) => {
          loadData()
          setShowNodeManager(false)
          setEditingNodeId(null)
        }}
      />
    </div>
  )
}

export default Sidebar