/**
 * 自定义节点管理组件
 * 
 * 功能：
 * - 创建/管理算子分组（项目）
 * - 创建/编辑/删除/另存为自定义节点
 * - 文件上传和在线编辑（右侧展示）
 * - 支持云端/边端平台选择
 */
import { useState, useEffect } from 'react'
import './CustomNodeManager.css'

const CUSTOM_NODES_KEY = 'flow-c-custom-nodes'
const CUSTOM_GROUPS_KEY = 'flow-c-custom-groups'

function CustomNodeManager({ isOpen, onClose, onSave, initialNodeId }) {
  const [groups, setGroups] = useState([])
  const [nodes, setNodes] = useState([])
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [selectedNode, setSelectedNode] = useState(null)
  const [showNewGroupDialog, setShowNewGroupDialog] = useState(false)
  const [showNewNodeDialog, setShowNewNodeDialog] = useState(false)
  const [editingNode, setEditingNode] = useState(null)
  const [newGroupName, setNewGroupName] = useState('')
  const [draggedNode, setDraggedNode] = useState(null)
  
  // 文件编辑状态
  const [uploadedFiles, setUploadedFiles] = useState([])
  const [currentFile, setCurrentFile] = useState(null)
  const [fileContent, setFileContent] = useState('')
  
  // 另存为状态
  const [showSaveAsDialog, setShowSaveAsDialog] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')
  const [saveAsGroupId, setSaveAsGroupId] = useState('')
  
  // 加载数据
  useEffect(() => {
    if (isOpen) {
      loadData()
      
      // 如果指定了初始编辑的算子ID，自动进入编辑模式
      if (initialNodeId) {
        setTimeout(() => {
          autoEditNode(initialNodeId)
        }, 100)
      }
    }
  }, [isOpen, initialNodeId])
  
  // 自动编辑指定算子
  const autoEditNode = (nodeId) => {
    try {
      const savedNodes = localStorage.getItem(CUSTOM_NODES_KEY)
      const allNodes = savedNodes ? JSON.parse(savedNodes) : []
      const targetNode = allNodes.find(n => n.id === nodeId)
      
      if (targetNode) {
        // 设置编辑状态
        setEditingNode(targetNode)
        setUploadedFiles(targetNode.files || [])
        setCurrentFile(null)
        setFileContent('')
        setShowNewNodeDialog(true)
        
        // 设置选中的分组
        if (targetNode.groupId) {
          const savedGroups = localStorage.getItem(CUSTOM_GROUPS_KEY)
          const allGroups = savedGroups ? JSON.parse(savedGroups) : []
          const targetGroup = allGroups.find(g => g.id === targetNode.groupId)
          if (targetGroup) {
            setSelectedGroup(targetGroup)
          }
        } else {
          setSelectedGroup(null)
        }
      }
    } catch (e) {
      console.error('自动编辑算子失败:', e)
    }
  }
  
  const loadData = () => {
    try {
      const savedGroups = localStorage.getItem(CUSTOM_GROUPS_KEY)
      const savedNodes = localStorage.getItem(CUSTOM_NODES_KEY)
      if (savedGroups) setGroups(JSON.parse(savedGroups))
      if (savedNodes) setNodes(JSON.parse(savedNodes))
    } catch (e) {
      console.error('加载自定义节点数据失败:', e)
    }
  }
  
  const saveGroups = (newGroups) => {
    localStorage.setItem(CUSTOM_GROUPS_KEY, JSON.stringify(newGroups))
    setGroups(newGroups)
  }
  
  const saveNodes = (newNodes) => {
    localStorage.setItem(CUSTOM_NODES_KEY, JSON.stringify(newNodes))
    setNodes(newNodes)
  }
  
  // ===== 分组管理 =====
  
  const handleCreateGroup = () => {
    if (!newGroupName.trim()) {
      alert('请输入分组名称')
      return
    }
    
    const newGroup = {
      id: `group-${Date.now()}`,
      name: newGroupName.trim(),
      createdAt: new Date().toISOString(),
    }
    
    const newGroups = [...groups, newGroup]
    saveGroups(newGroups)
    
    setShowNewGroupDialog(false)
    setNewGroupName('')
  }
  
  const handleDeleteGroup = (group) => {
    if (!confirm(`确定要删除分组 "${group.name}" 吗？\n该分组下的所有算子将被移到默认列表。`)) return
    
    // 将该分组下的算子移到默认列表
    const newNodes = nodes.map(n => 
      n.groupId === group.id ? { ...n, groupId: null } : n
    )
    saveNodes(newNodes)
    
    const newGroups = groups.filter(g => g.id !== group.id)
    saveGroups(newGroups)
  }
  
  const handleRenameGroup = (group) => {
    const newName = prompt('输入新的分组名称:', group.name)
    if (newName && newName.trim()) {
      const newGroups = groups.map(g => 
        g.id === group.id ? { ...g, name: newName.trim() } : g
      )
      saveGroups(newGroups)
    }
  }
  
  // ===== 算子管理 =====
  
  const handleCreateNode = () => {
    setEditingNode({
      id: `custom-${Date.now()}`,
      name: '',
      icon: '🔧',
      description: '',
      platform: 'cloud', // 新增：默认云端
      groupId: selectedGroup?.id || null,
      files: [],
      params: [],
      createdAt: new Date().toISOString(),
    })
    setUploadedFiles([])
    setCurrentFile(null)
    setFileContent('')
    setShowNewNodeDialog(true)
  }
  
  const handleEditNode = (node) => {
    setEditingNode(node)
    setUploadedFiles(node.files || [])
    setCurrentFile(null)
    setFileContent('')
    setShowNewNodeDialog(true)
  }
  
  const handleSaveNode = () => {
    if (!editingNode.name.trim()) {
      alert('请输入算子名称')
      return
    }
    
    const savedNode = {
      ...editingNode,
      files: uploadedFiles,
      updatedAt: new Date().toISOString(),
    }
    
    const existingIndex = nodes.findIndex(n => n.id === savedNode.id)
    let newNodes
    if (existingIndex >= 0) {
      newNodes = [...nodes]
      newNodes[existingIndex] = savedNode
    } else {
      newNodes = [...nodes, savedNode]
    }
    
    saveNodes(newNodes)
    setShowNewNodeDialog(false)
    setEditingNode(null)
    onSave?.(savedNode)
  }
  
  // 另存为功能
  const handleSaveAs = (node) => {
    setSelectedNode(node)
    setSaveAsName(node.name)
    setSaveAsGroupId(node.groupId || '')
    setShowSaveAsDialog(true)
  }
  
  const handleSaveAsConfirm = () => {
    if (!saveAsName.trim()) {
      alert('请输入算子名称')
      return
    }
    
    const newNode = {
      ...selectedNode,
      id: `custom-${Date.now()}`,
      name: saveAsName.trim(),
      groupId: saveAsGroupId || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    
    const newNodes = [...nodes, newNode]
    saveNodes(newNodes)
    setShowSaveAsDialog(false)
    onSave?.(newNode)
  }
  
  const handleDeleteNode = (node) => {
    if (!confirm(`确定要删除算子 "${node.name}" 吗？`)) return
    
    const newNodes = nodes.filter(n => n.id !== node.id)
    saveNodes(newNodes)
  }
  
  const handleCopyNode = (node) => {
    const newNode = {
      ...node,
      id: `custom-${Date.now()}`,
      name: `${node.name}-副本`,
      createdAt: new Date().toISOString(),
    }
    
    const newNodes = [...nodes, newNode]
    saveNodes(newNodes)
  }
  
  const handleMoveNode = (node, targetGroupId) => {
    const newNodes = nodes.map(n => 
      n.id === node.id ? { ...n, groupId: targetGroupId } : n
    )
    saveNodes(newNodes)
  }
  
  // ===== 拖拽处理 =====
  
  const handleDragStart = (e, node) => {
    setDraggedNode(node)
    e.dataTransfer.effectAllowed = 'move'
  }
  
  const handleDragOver = (e, groupId) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }
  
  const handleDrop = (e, groupId) => {
    e.preventDefault()
    if (draggedNode && draggedNode.groupId !== groupId) {
      handleMoveNode(draggedNode, groupId)
    }
    setDraggedNode(null)
  }
  
  // ===== 文件上传和编辑 =====
  
  const handleFileUpload = (e) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    
    Array.from(files).forEach(file => {
      const reader = new FileReader()
      reader.onload = (event) => {
        const newFile = {
          id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          name: file.name,
          type: file.name.split('.').pop().toLowerCase(),
          content: event.target.result,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        }
        
        setUploadedFiles(prev => [...prev, newFile])
      }
      reader.readAsText(file)
    })
    
    e.target.value = ''
  }
  
  const handleFileSelect = (file) => {
    setCurrentFile(file)
    setFileContent(file.content)
  }
  
  const handleFileContentChange = (e) => {
    const newContent = e.target.value
    setFileContent(newContent)
    
    // 更新文件内容
    setUploadedFiles(prev => prev.map(f => 
      f.id === currentFile.id ? { ...f, content: newContent } : f
    ))
  }
  
  const handleDeleteFile = (fileId) => {
    setUploadedFiles(prev => prev.filter(f => f.id !== fileId))
    if (currentFile?.id === fileId) {
      setCurrentFile(null)
      setFileContent('')
    }
  }
  
  // ===== 渲染 =====
  
  const getNodesByGroup = (groupId) => {
    return nodes.filter(n => n.groupId === groupId)
  }
  
  const getDefaultNodes = () => {
    return nodes.filter(n => !n.groupId)
  }
  
  if (!isOpen) return null
  
  return (
    <div className="custom-node-manager-overlay">
      <div className="custom-node-manager">
        <div className="cnm-header">
          <h2>🔧 自定义节点管理</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        
        <div className="cnm-content">
          {/* 左侧：分组列表 */}
          <div className="cnm-sidebar">
            <div className="cnm-sidebar-header">
              <span>分组列表</span>
              <button className="btn-icon" onClick={() => setShowNewGroupDialog(true)}>+</button>
            </div>
            
            {/* 默认分组 */}
            <div 
              className={`cnm-group ${!selectedGroup ? 'active' : ''}`}
              onClick={() => setSelectedGroup(null)}
              onDragOver={(e) => handleDragOver(e, null)}
              onDrop={(e) => handleDrop(e, null)}
            >
              <span className="group-icon">📁</span>
              <span className="group-name">默认列表</span>
              <span className="group-count">{getDefaultNodes().length}</span>
            </div>
            
            {/* 用户创建的分组 */}
            {groups.map(group => (
              <div 
                key={group.id}
                className={`cnm-group ${selectedGroup?.id === group.id ? 'active' : ''}`}
                onClick={() => setSelectedGroup(group)}
                onDragOver={(e) => handleDragOver(e, group.id)}
                onDrop={(e) => handleDrop(e, group.id)}
              >
                <span className="group-icon">📂</span>
                <span className="group-name">{group.name}</span>
                <span className="group-count">{getNodesByGroup(group.id).length}</span>
                <div className="group-actions">
                  <button 
                    className="btn-icon sm" 
                    onClick={(e) => { e.stopPropagation(); handleRenameGroup(group) }}
                    title="重命名"
                  >
                    ✏️
                  </button>
                  <button 
                    className="btn-icon sm danger" 
                    onClick={(e) => { e.stopPropagation(); handleDeleteGroup(group) }}
                    title="删除"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))}
            
            {/* 创建新分组 */}
            {showNewGroupDialog && (
              <div className="new-group-input">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="输入分组名称..."
                  autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateGroup()}
                />
                <div className="input-actions">
                  <button className="btn-sm btn-primary" onClick={handleCreateGroup}>确定</button>
                  <button className="btn-sm" onClick={() => { setShowNewGroupDialog(false); setNewGroupName('') }}>取消</button>
                </div>
              </div>
            )}
          </div>
          
          {/* 右侧：算子列表 */}
          <div className="cnm-main">
            <div className="cnm-toolbar">
              <h3>{selectedGroup ? selectedGroup.name : '默认列表'}</h3>
              <button className="btn btn-primary" onClick={handleCreateNode}>
                ✨ 新建算子
              </button>
            </div>
            
            <div className="cnm-node-list">
              {(selectedGroup ? getNodesByGroup(selectedGroup.id) : getDefaultNodes()).map(node => (
                <div 
                  key={node.id}
                  className="cnm-node-card"
                  draggable
                  onDragStart={(e) => handleDragStart(e, node)}
                >
                  <div className="node-header">
                    <span className="node-icon">{node.icon}</span>
                    <span className="node-name">{node.name}</span>
                    <span className={`node-platform ${node.platform || 'cloud'}`}>
                      {node.platform === 'edge' ? '📱 边端' : '☁️ 云端'}
                    </span>
                  </div>
                  <div className="node-meta">
                    <span className="node-files">{node.files?.length || 0} 文件</span>
                    <span className="node-date">{new Date(node.updatedAt || node.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="node-actions">
                    <button className="btn-sm" onClick={() => handleEditNode(node)} title="编辑">✏️ 编辑</button>
                    <button className="btn-sm" onClick={() => handleSaveAs(node)} title="另存为">💾 另存为</button>
                    <button className="btn-sm danger" onClick={() => handleDeleteNode(node)} title="删除">🗑️ 删除</button>
                  </div>
                </div>
              ))}
              
              {(selectedGroup ? getNodesByGroup(selectedGroup.id) : getDefaultNodes()).length === 0 && (
                <div className="empty-hint">
                  <p>暂无自定义节点</p>
                  <button className="btn btn-secondary" onClick={handleCreateNode}>创建第一个算子</button>
                </div>
              )}
            </div>
          </div>
        </div>
        
        {/* 新建/编辑算子对话框 - 文件编辑器在右侧 */}
        {showNewNodeDialog && editingNode && (
          <div className="dialog-overlay">
            <div className="node-editor-dialog-large">
              <div className="dialog-header">
                <h3>{editingNode.createdAt === editingNode.updatedAt || !editingNode.updatedAt ? '新建自定义节点' : '编辑自定义节点'}</h3>
              </div>
              
              <div className="dialog-body-split">
                {/* 左侧：基本信息 */}
                <div className="dialog-left">
                  <div className="form-row">
                    <div className="form-group">
                      <label>算子名称 *</label>
                      <input
                        type="text"
                        value={editingNode.name}
                        onChange={(e) => setEditingNode({ ...editingNode, name: e.target.value })}
                        placeholder="输入算子名称..."
                      />
                    </div>
                    <div className="form-group icon-group">
                      <label>图标</label>
                      <input
                        type="text"
                        value={editingNode.icon}
                        onChange={(e) => setEditingNode({ ...editingNode, icon: e.target.value })}
                        placeholder="🔧"
                        maxLength={2}
                      />
                    </div>
                  </div>
                  
                  <div className="form-group">
                    <label>描述</label>
                    <textarea
                      value={editingNode.description}
                      onChange={(e) => setEditingNode({ ...editingNode, description: e.target.value })}
                      placeholder="输入算子描述..."
                      rows={2}
                    />
                  </div>
                  
                  <div className="form-row">
                    <div className="form-group">
                      <label>平台 *</label>
                      <select
                        value={editingNode.platform || 'cloud'}
                        onChange={(e) => setEditingNode({ ...editingNode, platform: e.target.value })}
                      >
                        <option value="cloud">☁️ 云端</option>
                        <option value="edge">📱 边端</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label>所属分组</label>
                      <select
                        value={editingNode.groupId || ''}
                        onChange={(e) => setEditingNode({ ...editingNode, groupId: e.target.value || null })}
                      >
                        <option value="">默认列表</option>
                        {groups.map(g => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  
                  {/* 文件上传 */}
                  <div className="form-group">
                    <label>代码文件</label>
                    <div className="file-upload-area">
                      <input
                        type="file"
                        multiple
                        accept=".py,.txt,.json,.yaml,.yml,.js,.ts"
                        onChange={handleFileUpload}
                        id="file-upload"
                        style={{ display: 'none' }}
                      />
                      <label htmlFor="file-upload" className="upload-btn">
                        📤 上传文件
                      </label>
                      <span className="upload-hint">.py, .txt, .json, .yaml, .js, .ts</span>
                    </div>
                  </div>
                  
                  {/* 文件列表 */}
                  {uploadedFiles.length > 0 && (
                    <div className="files-list-vertical">
                      {uploadedFiles.map(file => (
                        <div 
                          key={file.id}
                          className={`file-item-v ${currentFile?.id === file.id ? 'active' : ''}`}
                          onClick={() => handleFileSelect(file)}
                        >
                          <span className="file-icon">
                            {file.type === 'py' ? '🐍' : file.type === 'json' ? '📋' : '📄'}
                          </span>
                          <span className="file-name">{file.name}</span>
                          <button 
                            className="btn-icon sm"
                            onClick={(e) => { e.stopPropagation(); handleDeleteFile(file.id) }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                
                {/* 右侧：文件编辑器 */}
                <div className="dialog-right">
                  {currentFile ? (
                    <div className="file-editor-large">
                      <div className="editor-header">
                        <span className="editor-title">{currentFile.name}</span>
                        <span className="editor-lang">{currentFile.type}</span>
                      </div>
                      <textarea
                        className="code-editor-large"
                        value={fileContent}
                        onChange={handleFileContentChange}
                        spellCheck={false}
                        placeholder="文件内容..."
                      />
                    </div>
                  ) : (
                    <div className="editor-placeholder">
                      <p>👈 点击左侧文件名查看和编辑内容</p>
                      <p className="hint-text">支持 .py, .json, .yaml 等格式</p>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="dialog-actions">
                <button className="btn" onClick={() => { setShowNewNodeDialog(false); setEditingNode(null) }}>
                  取消
                </button>
                <button className="btn btn-primary" onClick={handleSaveNode}>
                  保存
                </button>
              </div>
            </div>
          </div>
        )}
        
        {/* 另存为对话框 */}
        {showSaveAsDialog && (
          <div className="dialog-overlay">
            <div className="save-as-dialog">
              <div className="dialog-header">
                <h3>另存为</h3>
              </div>
              
              <div className="dialog-body">
                <div className="form-group">
                  <label>新名称 *</label>
                  <input
                    type="text"
                    value={saveAsName}
                    onChange={(e) => setSaveAsName(e.target.value)}
                    placeholder="输入新的算子名称..."
                  />
                </div>
                
                <div className="form-group">
                  <label>保存到分组</label>
                  <select
                    value={saveAsGroupId}
                    onChange={(e) => setSaveAsGroupId(e.target.value)}
                  >
                    <option value="">默认列表</option>
                    {groups.map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              
              <div className="dialog-actions">
                <button className="btn" onClick={() => setShowSaveAsDialog(false)}>
                  取消
                </button>
                <button className="btn btn-primary" onClick={handleSaveAsConfirm}>
                  保存
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default CustomNodeManager