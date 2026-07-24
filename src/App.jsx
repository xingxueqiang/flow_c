import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import ReactFlow, {
  addEdge,
  useNodesState,
  useEdgesState,
} from 'reactflow'
import './App.css'
import Toolbar from './components/Toolbar'
import FlowCanvas from './components/FlowCanvas'
import Sidebar from './components/Sidebar'
import PropertyPanel from './components/PropertyPanel'
import BottomPanel from './components/BottomPanel'
import WorkflowManager from './components/WorkflowManager'
import CustomNodeDialog from './components/CustomNodeDialog'
import ApprovalCenter from './components/ApprovalCenter'
import { nodeTypes } from './utils/nodeTypes.jsx'
import { initialNodes, initialEdges, nodeTemplates, workflowVariables, triggers } from './utils/mockData'
import { validateDAG, getLayoutedNodes } from './utils/dagUtils'
import { HistoryManager } from './utils/historyManager'
import { canvasToArgoWorkflow, argoWorkflowToCanvas } from './utils/argoConverter'
import { canvasToTemporalWorkflow } from './utils/temporalConverter'
import { validateNodePlacement } from './utils/serviceHub'

const CANVAS_STORAGE_KEY = 'flow-c-current-canvas'
const CANVAS_LIST_KEY = 'flow-c-canvases'
const LAST_CANVAS_ID_KEY = 'flow-c-last-canvas-id' // 记录上次编辑的画布ID
const API_AUTH_TOKEN_KEY = 'flow-c-api-auth-token'

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [nodes, setNodes, onNodesChange] = useNodesState([]) // 初始为空，避免闪动
  const [edges, setEdges, onEdgesChange] = useEdgesState([]) // 初始为空，避免闪动
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [selectedEdge, setSelectedEdge] = useState(null)
  const [validationResult, setValidationResult] = useState(null)
  const [variables, setVariables] = useState([])
  const [triggersList, setTriggers] = useState([])
  const [logs, setLogs] = useState([
    { time: '10:23:45', level: 'info', message: '工作流编辑器已启动' },
    { time: '10:23:46', level: 'info', message: '正在加载画布...' },
  ])
  const [uiResults, setUiResults] = useState([])
  const [edgeNodes, setEdgeNodes] = useState([
    { id: 'edge-1', name: 'Edge-Node-001', ip: '192.168.1.101', status: 'online', cpu: 45, memory: 62 },
    { id: 'edge-2', name: 'Edge-Node-002', ip: '192.168.1.102', status: 'online', cpu: 32, memory: 48 },
    { id: 'edge-3', name: 'Edge-Node-003', ip: '192.168.1.103', status: 'offline', cpu: 0, memory: 0 },
  ])
  const [activeZone, setActiveZone] = useState('cloud')
  const [toast, setToast] = useState(null)
  const [showWorkflowManager, setShowWorkflowManager] = useState(false)
  const [showCustomNodeDialog, setShowCustomNodeDialog] = useState(false)
  const [editingCustomNode, setEditingCustomNode] = useState(null)
  const [showApprovalCenter, setShowApprovalCenter] = useState(false)
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0)
  const [currentUser, setCurrentUser] = useState({
    id: 'user-001',
    username: '当前用户',
    email: 'user@example.com',
    role: 'admin'
  })
  const [authToken, setAuthToken] = useState('test-token')
  const [currentCanvasId, setCurrentCanvasId] = useState(null)
  const [canvasName, setCanvasName] = useState('未命名画布')
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false)
  
  const historyRef = useRef(new HistoryManager())
  const isUndoRedoRef = useRef(false)
  const propertyEditSessionRef = useRef({ nodeId: null })

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  )
  
  const EXAMPLE_CANVAS_KEY = 'flow-c-example-canvas-initialized' // 标记示例画布是否已初始化

  useEffect(() => {
    propertyEditSessionRef.current.nodeId = null
  }, [selectedNodeId, currentCanvasId])
  
  // 初始化：加载上次编辑的画布或显示空画布
  useEffect(() => {
    // 如果是从画布管理页面跳转过来的，优先处理
    if (location.state?.canvas) {
      return
    }
    
    // 初始化示例画布（仅第一次启动时）
    try {
      const exampleInitialized = localStorage.getItem(EXAMPLE_CANVAS_KEY)
      if (!exampleInitialized) {
        const exampleCanvasId = 'canvas-example-001'
        const exampleCanvas = {
          id: exampleCanvasId,
          name: '示例画布 - 云边协同训练推理流程',
          nodes: initialNodes,
          edges: initialEdges,
          variables: workflowVariables,
          triggers: triggers,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          status: 'draft',
          workflowCount: 0,
          description: '包含云端模型训练、边缘推理、云边协同等典型节点',
        }
        
        // 保存示例画布数据
        localStorage.setItem(`canvas-${exampleCanvasId}`, JSON.stringify(exampleCanvas))
        
        // 更新画布列表
        const savedCanvases = JSON.parse(localStorage.getItem(CANVAS_LIST_KEY) || '[]')
        savedCanvases.push(exampleCanvas)
        localStorage.setItem(CANVAS_LIST_KEY, JSON.stringify(savedCanvases))
        
        // 标记已初始化
        localStorage.setItem(EXAMPLE_CANVAS_KEY, 'true')
        
        addLog('已创建示例画布，可在画布管理页面查看', 'info')
      }
    } catch (e) {
      console.error('初始化示例画布失败:', e)
    }
    
    // 尝试加载上次编辑的画布
    try {
      const lastCanvasId = localStorage.getItem(LAST_CANVAS_ID_KEY)
      if (lastCanvasId) {
        const canvasData = localStorage.getItem(`canvas-${lastCanvasId}`)
        if (canvasData) {
          const canvas = JSON.parse(canvasData)
          setNodes(canvas.nodes || [])
          setEdges(canvas.edges || [])
          setVariables(canvas.variables || [])
          setTriggers(canvas.triggers || [])
          setCurrentCanvasId(canvas.id)
          setCanvasName(canvas.name || '未命名画布')
          addLog(`已加载上次编辑的画布: ${canvas.name}`, 'success')
          return
        }
      }
    } catch (e) {
      console.error('加载上次画布失败:', e)
    }
    
    // 没有上次编辑的画布，显示空画布
    setNodes([])
    setEdges([])
    setCurrentCanvasId(null)
    setCanvasName('未命名画布')
    addLog('创建新画布', 'info')
  }, []) // 只在组件挂载时执行一次
  
  // 处理从画布管理页面跳转过来的情况
  useEffect(() => {
    if (location.state?.canvas) {
      const { canvas, action } = location.state
      if (action === 'create' || action === 'edit') {
        handleLoadCanvasFromPage(canvas)
        // 记录为上次编辑的画布
        localStorage.setItem(LAST_CANVAS_ID_KEY, canvas.id)
      }
      // 清除location.state，避免刷新页面时重复处理
      window.history.replaceState({}, document.title)
    }
  }, [location.state])
  
  const handleLoadCanvasFromPage = (canvas) => {
    historyRef.current.push({ nodes, edges })
    setNodes(canvas.nodes || [])
    setEdges(canvas.edges || [])
    setSelectedNodeId(null)
    setSelectedEdge(null)
    setVariables(canvas.variables || [])
    setTriggers(canvas.triggers || [])
    setCurrentCanvasId(canvas.id)
    setCanvasName(canvas.name)
    addLog(`${canvas.nodes?.length > 0 ? '已加载画布' : '创建新画布'}: ${canvas.name}`, 'success')
  }

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault()
        handleUndo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const addLog = useCallback((message, level = 'info') => {
    const now = new Date()
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
    setLogs(prev => [...prev.slice(-99), { time, level, message }])
  }, [])

  const showToast = useCallback((message, type = 'info', duration = 5000) => {
    setToast({ message, type })
    setTimeout(() => {
      setToast(null)
    }, duration)
  }, [])

  const loadUiResults = useCallback(async () => {
    try {
      const response = await fetch('http://localhost:8080/v1/ui-results')
      if (!response.ok) return
      const data = await response.json()
      setUiResults(Array.isArray(data.results) ? data.results : [])
    } catch (error) {
      // 忽略轮询错误，避免持续打扰用户
    }
  }, [])

  const handleClearUiResults = useCallback(async () => {
    try {
      await fetch('http://localhost:8080/v1/ui-results', { method: 'DELETE' })
      setUiResults([])
      addLog('前端结果预览已清空', 'info')
    } catch (error) {
      addLog(`清空前端结果失败: ${error.message}`, 'error')
    }
  }, [addLog])

  const handleSelectWorkflow = useCallback((workflow) => {
    // 工作流是发布产物，不能直接编辑，应该加载来源画布
    if (workflow.canvasId) {
      const canvasData = localStorage.getItem(`canvas-${workflow.canvasId}`)
      if (canvasData) {
        try {
          const canvas = JSON.parse(canvasData)
          historyRef.current.push({ nodes, edges })
          setNodes(canvas.nodes || [])
          setEdges(canvas.edges || [])
          setVariables(canvas.variables || [])
          setTriggers(canvas.triggers || [])
          setCurrentCanvasId(canvas.id)
          setCanvasName(canvas.name)
          // 记录为上次编辑的画布
          localStorage.setItem(LAST_CANVAS_ID_KEY, canvas.id)
          showToast(`✅ 已加载来源画布: ${canvas.name}`, 'success')
          addLog(`从工作流「${workflow.name}」跳转到来源画布`, 'info')
        } catch (e) {
          showToast('❌ 加载来源画布失败', 'error')
        }
      } else {
        showToast('❌ 来源画布已不存在，请重新发布', 'error')
      }
    } else {
      showToast('❌ 该工作流没有关联的来源画布', 'error')
    }
    setShowWorkflowManager(false)
  }, [nodes, edges, showToast, addLog])
  
  // 加载待审批数量
  const loadPendingApprovalCount = useCallback(async () => {
    try {
      const response = await fetch('http://localhost:8080/v1/approval/pending', {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      })
      const data = await response.json()
      if (data.success) {
        setPendingApprovalCount(data.pending.length)
      }
    } catch (error) {
      // 如果后端未启动，从本地存储读取
      try {
        const localApprovals = localStorage.getItem('flow-c-local-approvals')
        if (localApprovals) {
          const approvals = JSON.parse(localApprovals)
          const pending = approvals.filter(a => a.status === 'pending')
          setPendingApprovalCount(pending.length)
        }
      } catch (e) {
        console.error('加载本地审批数据失败:', e)
      }
    }
  }, [authToken])
  
  // 定期刷新待审批数量
  useEffect(() => {
    loadPendingApprovalCount()
    const interval = setInterval(loadPendingApprovalCount, 30000) // 30秒刷新一次
    return () => clearInterval(interval)
  }, [loadPendingApprovalCount])
  
  // 创建审批请求（用户自身为默认审批人）
  const createApprovalRequest = useCallback(async (params) => {
    const approvalRequest = {
      requestId: `approval-${params.modelId}-${params.type}-${Date.now()}`,
      type: params.type,
      modelId: params.modelId,
      epoch: params.epoch,
      accuracy: params.accuracy,
      threshold: params.threshold,
      edgeId: params.edgeId,
      timeout: params.timeout || '7d',
      defaultAction: params.defaultAction || 'reject',
      requester: currentUser.username,
      approver: currentUser.username, // 当前用户为默认审批人
      metadata: params.metadata,
      status: 'pending',
      createdAt: new Date().toISOString()
    }
    
    // 保存到本地存储
    try {
      const localApprovals = localStorage.getItem('flow-c-local-approvals')
      const approvals = localApprovals ? JSON.parse(localApprovals) : []
      approvals.push(approvalRequest)
      localStorage.setItem('flow-c-local-approvals', JSON.stringify(approvals))
      
      setPendingApprovalCount(prev => prev + 1)
      showToast(`🔔 审批请求已创建，请到审批中心处理`, 'info')
      addLog(`创建审批请求: ${approvalRequest.requestId}`, 'info')
    } catch (error) {
      console.error('创建审批请求失败:', error)
    }
    
    // 同时发送到后端（如果可用）
    try {
      await fetch('http://localhost:8080/v1/approval/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(approvalRequest)
      })
    } catch (error) {
      // 后端不可用时忽略
    }
    
    return approvalRequest.requestId
  }, [authToken, currentUser, showToast, addLog])
  
  // ===== 画布管理功能 =====
  
  // 保存当前画布
  const handleSaveCanvas = useCallback(() => {
    const canvasId = currentCanvasId || `canvas-${Date.now()}`
    const now = new Date().toISOString()
    
    const canvasData = {
      id: canvasId,
      name: canvasName,
      nodes,
      edges,
      variables,
      triggers: triggersList,
      updatedAt: now,
    }
    
    // 保存画布数据
    localStorage.setItem(`canvas-${canvasId}`, JSON.stringify(canvasData))
    
    // 更新画布列表
    const savedCanvases = JSON.parse(localStorage.getItem(CANVAS_LIST_KEY) || '[]')
    const existingIndex = savedCanvases.findIndex(c => c.id === canvasId)
    
    if (existingIndex >= 0) {
      savedCanvases[existingIndex] = { ...savedCanvases[existingIndex], ...canvasData }
    } else {
      savedCanvases.push({
        id: canvasId,
        name: canvasName,
        createdAt: now,
        ...canvasData
      })
    }
    
    localStorage.setItem(CANVAS_LIST_KEY, JSON.stringify(savedCanvases))
    setCurrentCanvasId(canvasId)
    
    // 记录为上次编辑的画布
    localStorage.setItem(LAST_CANVAS_ID_KEY, canvasId)
    
    addLog(`画布已保存: ${canvasName}`, 'success')
    showToast(`✅ 画布已保存: ${canvasName}`, 'success')
  }, [currentCanvasId, canvasName, nodes, edges, variables, triggersList, addLog, showToast])
  
  // 加载画布
  const handleLoadCanvas = useCallback((canvas) => {
    historyRef.current.push({ nodes, edges })
    
    setNodes(canvas.nodes || [])
    setEdges(canvas.edges || [])
    setSelectedNodeId(null)
    setSelectedEdge(null)
    setVariables(canvas.variables || [])
    setTriggers(canvas.triggers || [])
    setCurrentCanvasId(canvas.id)
    setCanvasName(canvas.name)
    
    // 记录为上次编辑的画布
    localStorage.setItem(LAST_CANVAS_ID_KEY, canvas.id)
    
    addLog(`已加载画布: ${canvas.name}`, 'success')
    showToast(`✅ 已加载画布: ${canvas.name}`, 'success')
  }, [nodes, edges, addLog, showToast])
  
  // 新建画布
  const handleCreateNewCanvas = useCallback((newCanvas) => {
    historyRef.current.push({ nodes, edges })
    
    setNodes([])
    setEdges([])
    setSelectedNodeId(null)
    setSelectedEdge(null)
    setVariables([])
    setTriggers([])
    setCurrentCanvasId(newCanvas.id)
    setCanvasName(newCanvas.name)
    
    // 记录为上次编辑的画布
    localStorage.setItem(LAST_CANVAS_ID_KEY, newCanvas.id)
    
    addLog(`创建新画布: ${newCanvas.name}`, 'success')
    showToast(`✅ 创建新画布: ${newCanvas.name}`, 'success')
  }, [nodes, edges, addLog, showToast])
  
  // 新建空白画布（从工具栏触发）
  const handleNewCanvas = useCallback(() => {
    // 如果当前画布有内容，提示用户确认
    if (nodes.length > 0 || edges.length > 0) {
      const confirmed = window.confirm('当前画布有内容，新建将清空当前画布。是否继续？')
      if (!confirmed) return
    }
    
    historyRef.current.push({ nodes, edges })
    
    // 创建新的画布ID
    const newCanvasId = `canvas-${Date.now()}`
    const defaultName = '未命名画布'
    
    setNodes([])
    setEdges([])
    setSelectedNodeId(null)
    setSelectedEdge(null)
    setVariables([])
    setTriggers([])
    setCurrentCanvasId(newCanvasId)
    setCanvasName(defaultName)
    
    // 清除上次编辑的画布记录（因为是新建空白画布，未保存）
    localStorage.removeItem(LAST_CANVAS_ID_KEY)
    
    addLog('新建空白画布', 'success')
    showToast('✅ 新建空白画布', 'success')
  }, [nodes, edges, addLog, showToast])
  
  // ===== 画布管理功能结束 =====

  const onConnect = useCallback((params) => {
    historyRef.current.push({ nodes, edges })
    setEdges((eds) => addEdge({ ...params, type: 'smoothstep', animated: true }, eds))
    addLog('连线已创建', 'info')
  }, [setEdges, nodes, edges, addLog])

  const onDragOver = useCallback((event) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback(
    (event) => {
      event.preventDefault()
      const type = event.dataTransfer.getData('application/reactflow')
      if (!type) return

      // 处理自定义节点
      if (type.startsWith('custom-')) {
        try {
          const customNodesData = localStorage.getItem('flow-c-custom-nodes')
          const customNodes = customNodesData ? JSON.parse(customNodesData) : []
          const customNode = customNodes.find(n => n.id === type)
          
          if (!customNode) {
            addLog('未找到自定义节点定义', 'error')
            return
          }
          
          // 验证自定义节点放置位置
          const nodePlatform = customNode.platform || 'cloud'
          if (activeZone === 'cloud' && nodePlatform === 'edge') {
            addLog(`「${customNode.name}」是边端算子，不能放置到云端DAG区`, 'error')
            showToast(`❌ 「${customNode.name}」是边端算子，不能放置到云端DAG区`, 'error')
            return
          }
          if (activeZone === 'edge' && nodePlatform === 'cloud') {
            addLog(`「${customNode.name}」是云端算子，不能放置到边缘规则组`, 'error')
            showToast(`❌ 「${customNode.name}」是云端算子，不能放置到边缘规则组`, 'error')
            return
          }
          
          historyRef.current.push({ nodes, edges })
          
          const position = {
            x: event.clientX - event.currentTarget.getBoundingClientRect().left - 75,
            y: event.clientY - event.currentTarget.getBoundingClientRect().top - 20,
          }
          
          const newNode = {
            id: `${type}-${Date.now()}`,
            type: 'custom',
            position,
            data: {
              label: customNode.name,
              nodeType: type,
              icon: customNode.icon || '🔧',
              platform: nodePlatform,
              description: customNode.description || '',
              files: customNode.files || [],
              params: customNode.params || [],
              isCustom: true,
            },
          }
          
          setNodes((nds) => nds.concat(newNode))
          addLog(`添加自定义节点: ${customNode.name}`, 'info')
          showToast(`✅ 添加自定义节点: ${customNode.name}`, 'success')
        } catch (e) {
          console.error('处理自定义节点失败:', e)
          addLog('处理自定义节点失败', 'error')
        }
        return
      }
      
      // 处理内置节点
      if (!nodeTemplates[type]) return

      const template = nodeTemplates[type]
      const validation = validateNodePlacement(type, activeZone)
      
      if (!validation.valid) {
        addLog(validation.message, 'error')
        showToast(`❌ ${validation.message}`, 'error')
        return
      }

      historyRef.current.push({ nodes, edges })

      const position = {
        x: event.clientX - event.currentTarget.getBoundingClientRect().left - 75,
        y: event.clientY - event.currentTarget.getBoundingClientRect().top - 20,
      }

      const isRuleGroup = template.isContainer

      const newNode = {
        id: `${type}-${Date.now()}`,
        type: isRuleGroup ? 'ruleGroup' : 'custom',
        position,
        data: {
          label: template.label,
          nodeType: type,
          icon: template.icon,
          ...template.defaultProps,
        },
      }

      setNodes((nds) => nds.concat(newNode))
      addLog(`添加节点: ${template.label}`, 'info')
    }, [setNodes, nodes, edges, addLog, activeZone, showToast])

  const onNodeClick = useCallback((event, node) => {
    setSelectedNodeId(node.id)
    setSelectedEdge(null)
  }, [])

  const onEdgeClick = useCallback((event, edge) => {
    setSelectedEdge(edge)
    setSelectedNodeId(null)
  }, [])

  const updateNodeData = useCallback((nodeId, newData) => {
    if (propertyEditSessionRef.current.nodeId !== nodeId) {
      historyRef.current.push({ nodes, edges })
      propertyEditSessionRef.current.nodeId = nodeId
    }
    setNodes((nds) =>
      nds.map((node) =>
        node.id === nodeId ? { ...node, data: { ...node.data, ...newData } } : node
      )
    )
  }, [setNodes, nodes, edges])

  const deleteNode = useCallback((nodeId) => {
    const node = nodes.find(n => n.id === nodeId)
    historyRef.current.push({ nodes, edges })
    setNodes((nds) => nds.filter((node) => node.id !== nodeId))
    setEdges((eds) => eds.filter((edge) => edge.source !== nodeId && edge.target !== nodeId))
    setSelectedNodeId(null)
    addLog(`删除节点: ${node?.data?.label || nodeId}`, 'warning')
  }, [setNodes, setEdges, nodes, edges, addLog])

  const deleteEdge = useCallback((edgeId) => {
    historyRef.current.push({ nodes, edges })
    setEdges((eds) => eds.filter((edge) => edge.id !== edgeId))
    setSelectedEdge(null)
    addLog('删除连线', 'warning')
  }, [setEdges, nodes, edges, addLog])

  const clearSelection = useCallback(() => {
    setSelectedNodeId(null)
    setSelectedEdge(null)
  }, [])

  const handleUndo = useCallback(() => {
    const prevState = historyRef.current.undo()
    if (prevState) {
      isUndoRedoRef.current = true
      setNodes(prevState.nodes)
      setEdges(prevState.edges)
      isUndoRedoRef.current = false
      addLog('撤销操作', 'info')
    }
  }, [setNodes, setEdges, addLog])

  const handleRedo = useCallback(() => {
    const nextState = historyRef.current.redo()
    if (nextState) {
      isUndoRedoRef.current = true
      setNodes(nextState.nodes)
      setEdges(nextState.edges)
      isUndoRedoRef.current = false
      addLog('重做操作', 'info')
    }
  }, [setNodes, setEdges, addLog])

  const handleLayout = useCallback(() => {
    historyRef.current.push({ nodes, edges })
    const layoutedNodes = getLayoutedNodes(nodes, edges)
    setNodes(layoutedNodes)
    addLog('自动布局完成', 'success')
  }, [nodes, edges, setNodes, addLog])

  const handleValidate = useCallback(() => {
    const result = validateDAG(nodes, edges)
    setValidationResult(result)
    
    if (result.valid) {
      addLog('DAG校验通过', 'success')
      showToast('✅ DAG 校验通过！', 'success')
    } else {
      addLog(`DAG校验失败: ${result.errors.join(', ')}`, 'error')
      
      let errorMsg = '❌ DAG 校验失败：\n\n'
      result.errors.forEach((error, index) => {
        errorMsg += `${index + 1}. ${error}\n`
      })
      
      if (result.cycleInfo) {
        errorMsg += '\n🔍 循环详情：\n'
        errorMsg += '┌──────────────────────────────────┐\n'
        errorMsg += '│ 循环路径节点：\n'
        result.cycleInfo.nodes.forEach((node, idx) => {
          errorMsg += `│   ${idx + 1}. ${node.label} (${node.id})\n`
        })
        errorMsg += '├──────────────────────────────────┤\n'
        errorMsg += '│ 循环边ID：\n'
        result.cycleInfo.edges.forEach((edgeId, idx) => {
          errorMsg += `│   ${idx + 1}. ${edgeId}\n`
        })
        errorMsg += '└──────────────────────────────────┘\n'
        errorMsg += '\n💡 建议：删除循环中的某条边或将其指向其他节点'
      }
      
      showToast(errorMsg, 'error', 10000)
    }
  }, [nodes, edges, addLog, showToast])

  const handleExportJSON = useCallback(() => {
    const exportName = canvasName || 'canvas-export'
    const data = { nodes, edges, canvasName: exportName, variables, triggers: triggersList }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${exportName}.json`
    a.click()
    URL.revokeObjectURL(url)
    addLog(`导出 JSON: ${exportName}.json`, 'info')
  }, [nodes, edges, canvasName, variables, triggersList, addLog])

  const handleExportYAML = useCallback(() => {
    const exportName = canvasName || 'canvas-export'
    const yamlContent = canvasToArgoWorkflow(nodes, edges, exportName)
    const blob = new Blob([yamlContent], { type: 'text/yaml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${exportName}.yaml`
    a.click()
    URL.revokeObjectURL(url)
    addLog(`导出 Argo YAML: ${exportName}.yaml`, 'info')
  }, [nodes, edges, canvasName, addLog])

  const handleExportTemporal = useCallback(() => {
    const exportName = canvasName || 'canvas-export'
    const temporalCode = canvasToTemporalWorkflow(nodes, edges, exportName)
    const blob = new Blob([temporalCode], { type: 'text/javascript' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${exportName}.temporal.js`
    a.click()
    URL.revokeObjectURL(url)
    addLog(`导出 Temporal: ${exportName}.temporal.js`, 'info')
  }, [nodes, edges, canvasName, addLog])

  const handleExportEKuiper = useCallback(() => {
    const exportName = canvasName || 'canvas-export'
    const edgeNodesData = nodes.filter(n => n.data.nodeType && ['rtsp', 'mqtt', 'inference', 'filter', 'alert', 'sink', 'edgeToCloud', 'cloudToEdge'].includes(n.data.nodeType))
    const ekuiperRules = {
      version: '1.0',
      rules: edgeNodesData.map(node => ({
        id: `rule-${node.id}`,
        name: node.data.label,
        sql: `SELECT * FROM ${node.data.nodeType}_stream`,
        actions: [{ type: 'log', properties: {} }]
      }))
    }
    const blob = new Blob([JSON.stringify(ekuiperRules, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${exportName}-ekuiper.json`
    a.click()
    URL.revokeObjectURL(url)
    addLog(`导出 eKuiper 规则: ${exportName}-ekuiper.json`, 'info')
  }, [nodes, canvasName, addLog])

  // 智能混合导出 - 自动选择执行引擎
  const handleExportHybrid = useCallback(async () => {
    const exportName = canvasName || 'canvas-export'
    
    try {
      // 调用后端API进行智能编译
      const response = await fetch('http://localhost:8080/v1/workflows/compile-hybrid', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ nodes, edges })
      })
      
      if (!response.ok) {
        throw new Error('混合编译失败')
      }
      
      const result = await response.json()
      
      // 生成混合部署包（ZIP格式）
      const deploymentPackage = {
        name: exportName,
        createdAt: new Date().toISOString(),
        analysis: result.analysis,
        deployments: result.deployments
      }
      
      // 下载JSON格式的部署包
      const blob = new Blob([JSON.stringify(deploymentPackage, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${exportName}-hybrid-deployment.json`
      a.click()
      URL.revokeObjectURL(url)
      
      // 显示分析结果
      const analysisInfo = [
        `📊 智能分析结果:`,
        `- 云端节点: ${result.analysis.cloudNodes.length} 个`,
        `- 边缘节点: ${result.analysis.edgeNodes.length} 个`,
        `- Argo任务: ${result.analysis.argoNodes.length} 个`,
        `- Temporal任务: ${result.analysis.temporalNodes.length} 个`,
        `- eKuiper规则: ${result.analysis.ekuiperNodes.length} 个`
      ].join('\n')
      
      addLog(analysisInfo, 'success')
      showToast(`✅ 智能混合导出成功！已自动识别执行引擎`, 'success')
      
    } catch (error) {
      addLog(`智能混合导出失败: ${error.message}`, 'error')
      showToast(`❌ 混合导出失败: ${error.message}`, 'error')
    }
  }, [nodes, edges, canvasName, authToken, addLog, showToast])

  const handleImportYAML = useCallback((yamlContent) => {
    try {
      const { nodes: importedNodes, edges: importedEdges } = argoWorkflowToCanvas(yamlContent)
      if (importedNodes.length > 0) {
        historyRef.current.push({ nodes, edges })
        setNodes(importedNodes)
        setEdges(importedEdges)
        addLog('YAML导入成功', 'success')
        alert('✅ YAML 导入成功！')
      } else {
        addLog('YAML解析失败', 'error')
        alert('❌ 无法解析 YAML 文件')
      }
    } catch (error) {
      addLog(`YAML导入失败: ${error.message}`, 'error')
      alert('❌ 导入失败: ' + error.message)
    }
  }, [setNodes, setEdges, nodes, edges, addLog])

  const handleSaveSnapshot = useCallback((name) => {
    historyRef.current.saveSnapshot(name)
    addLog(`保存快照: ${name}`, 'info')
  }, [addLog])

  // 画布发布为工作流
  const handlePublishCanvasAsWorkflow = async () => {
    const result = validateDAG(nodes, edges)
    if (!result.valid) {
      addLog('发布失败: DAG校验未通过', 'error')
      alert('❌ 发布失败：DAG 校验未通过')
      return
    }

    // 先保存当前画布
    await handleSaveCanvas()

    const workflowName = prompt('请输入工作流名称:', canvasName || 'my-workflow')
    if (!workflowName) {
      return
    }

    try {
      const authToken = await getAuthToken()
      const compiledWorkflow = canvasToArgoWorkflow(nodes, edges, workflowName)
      
      const response = await fetch('http://localhost:8080/v1/workflows/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          nodes,
          edges,
          targetFormat: 'argo'
        })
      })

      if (response.ok) {
        const data = await response.json()
        
        // 保存工作流数据，关联来源画布
        const workflowData = {
          name: workflowName,
          nodes,
          edges,
          variables,
          triggers: triggersList,
          canvasId: currentCanvasId,
          canvasName: canvasName,
          savedAt: new Date().toISOString()
        }
        localStorage.setItem(`workflow-${workflowName}`, JSON.stringify(workflowData))
        
        // 更新工作流列表
        const existingWorkflows = localStorage.getItem('workflows')
        let workflowsList = existingWorkflows ? JSON.parse(existingWorkflows) : []
        
        const existingIndex = workflowsList.findIndex(w => w.name === workflowName)
        if (existingIndex >= 0) {
          workflowsList[existingIndex] = {
            ...workflowsList[existingIndex],
            canvasId: currentCanvasId,
            canvasName: canvasName,
            updatedAt: new Date().toLocaleString(),
            runCount: workflowsList[existingIndex].runCount || 0
          }
        } else {
          workflowsList.push({
            id: `workflow-${Date.now()}`,
            name: workflowName,
            description: `${canvasName || '未命名画布'} 发布的工作流`,
            canvasId: currentCanvasId,
            canvasName: canvasName,
            status: 'stopped',
            createdAt: new Date().toLocaleString(),
            updatedAt: new Date().toLocaleString(),
            runCount: 0,
            lastRunTime: '-'
          })
        }
        
        localStorage.setItem('workflows', JSON.stringify(workflowsList))
        
        // 更新画布的工作流计数
        const savedCanvases = JSON.parse(localStorage.getItem(CANVAS_LIST_KEY) || '[]')
        const canvasIndex = savedCanvases.findIndex(c => c.id === currentCanvasId)
        if (canvasIndex >= 0) {
          savedCanvases[canvasIndex].workflowCount = (savedCanvases[canvasIndex].workflowCount || 0) + 1
          localStorage.setItem(CANVAS_LIST_KEY, JSON.stringify(savedCanvases))
        }
        
        addLog(`工作流发布成功: ${workflowName} (关联画布: ${canvasName})`, 'success')
        showToast(`✅ 工作流发布成功！\n名称: ${workflowName}`, 'success')
      } else {
        addLog('发布失败: 服务器错误', 'error')
        showToast('❌ 发布失败：服务器错误', 'error')
      }
    } catch (error) {
      addLog(`发布失败: ${error.message}`, 'error')
      showToast('❌ 发布失败: ' + error.message, 'error')
    }
  }

  const handleTestRun = async () => {
    try {
      const hasFrontendSink = nodes.some(
        (node) => node.data?.nodeType === 'data-sink' && node.data?.destination === 'frontend'
      )

      if (!hasFrontendSink) {
        showToast('❌ 请至少配置一个输出到前端界面的结果输出节点', 'error')
        addLog('测试运行失败: 缺少前端界面结果输出节点', 'error')
        return
      }

      const testName = canvasName || 'test-canvas'
      addLog(`开始测试运行当前画布: ${testName}`, 'info')

      await fetch('http://localhost:8080/v1/ui-results', { method: 'DELETE' })
      setUiResults([])
      const authToken = await getAuthToken()

      const response = await fetch('http://localhost:8080/v1/workflows/test-run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          workflowName: testName,
          nodes,
          edges
        })
      })

      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || '测试运行失败')
      }

      if (Array.isArray(data.logs)) {
        data.logs.forEach((message) => addLog(`[测试] ${message}`, 'info'))
      }

      await loadUiResults()
      addLog(`测试运行成功: ${testName}`, 'success')
      showToast('✅ 当前画布测试运行成功', 'success')
    } catch (error) {
      addLog(`测试运行失败: ${error.message}`, 'error')
      showToast(`❌ 测试运行失败: ${error.message}`, 'error')
    }
  }

  const getAuthToken = useCallback(async () => {
    const cachedToken = sessionStorage.getItem(API_AUTH_TOKEN_KEY)
    if (cachedToken) {
      return cachedToken
    }

    const response = await fetch('http://localhost:8080/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'password'
      })
    })

    const data = await response.json()
    if (!response.ok || !data.success || !data.token) {
      throw new Error(data.error || '获取测试令牌失败')
    }

    sessionStorage.setItem(API_AUTH_TOKEN_KEY, data.token)
    return data.token
  }, [])

  const handleDebug = () => {
    const result = validateDAG(nodes, edges)
    if (!result.valid) {
      alert('❌ 调试失败：DAG 校验未通过')
      return
    }
    
    addLog('进入调试模式', 'info')
    alert('🔧 调试模式已启动\n\n提示：检查控制台日志查看执行流程')
  }

  const handleCompareVersions = () => {
    const snapshots = historyRef.current.listSnapshots()
    if (snapshots.length < 2) {
      alert('⚠️ 至少需要2个快照才能进行版本对比')
      return
    }
    
    addLog('打开版本对比', 'info')
    alert(`📊 版本对比\n\n可用快照: ${snapshots.length} 个`)
  }

  const handleAddVariable = () => {
    const name = prompt('变量名称:')
    if (name) {
      const value = prompt('变量值:')
      const type = prompt('变量类型:', 'string')
      setVariables(prev => [...prev, { name, value, type }])
      addLog(`添加变量: ${name}`, 'info')
    }
  }

  const handleAddTrigger = () => {
    const type = prompt('触发器类型 (cron/webhook):', 'webhook')
    if (type) {
      const newTrigger = {
        id: `trigger-${Date.now()}`,
        type: type.toLowerCase(),
        description: prompt('描述:'),
        ...(type === 'cron' ? { schedule: prompt('Cron表达式:', '0 0 * * *') } : { endpoint: prompt('端点:', '/api/trigger'), method: 'POST' })
      }
      setTriggers(prev => [...prev, newTrigger])
      addLog(`添加触发器: ${newTrigger.description}`, 'info')
    }
  }

  const handleClearLogs = () => {
    setLogs([])
    addLog('日志已清空', 'info')
  }

  return (
    <div className="app-container">
      <Toolbar
        onUndo={handleUndo}
        onRedo={handleRedo}
        onLayout={handleLayout}
        onValidate={handleValidate}
        onSaveCanvas={handleSaveCanvas}
        onPublishCanvasAsWorkflow={handlePublishCanvasAsWorkflow}
        onTestRun={handleTestRun}
        onNewCanvas={handleNewCanvas}
        canUndo={historyRef.current.canUndo()}
        canRedo={historyRef.current.canRedo()}
        canvasName={canvasName}
        onCanvasNameChange={setCanvasName}
        collapsed={toolbarCollapsed}
        onToggleCollapse={() => setToolbarCollapsed(!toolbarCollapsed)}
        onExportJSON={handleExportJSON}
        onExportYAML={handleExportYAML}
        onExportTemporal={handleExportTemporal}
        onExportEKuiper={handleExportEKuiper}
        onExportHybrid={handleExportHybrid}
        onOpenApprovalCenter={() => setShowApprovalCenter(true)}
        pendingApprovalCount={pendingApprovalCount}
        currentUser={currentUser}
      />
      
      <div className="main-content">
        <Sidebar 
          activeZone={activeZone}
          onCreateCustomNode={() => {
            setEditingCustomNode(null)
            setShowCustomNodeDialog(true)
          }}
          authToken={authToken}
        />
        
        <div className="flow-wrapper">
          <div className="flow-header">
            <div className="flow-stats">
              <span>节点: {nodes.length}</span>
              <span>边: {edges.length}</span>
            </div>
          </div>
          <div className="canvas-container">
            <FlowCanvas
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onDragOver={onDragOver}
              onDrop={onDrop}
              onNodeClick={onNodeClick}
              onEdgeClick={onEdgeClick}
              onPaneClick={clearSelection}
              nodeTypes={nodeTypes}
              activeZone={activeZone}
              onZoneChange={setActiveZone}
            />
          </div>
        </div>
        
        <PropertyPanel
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          onUpdateNodeData={updateNodeData}
          onDeleteNode={deleteNode}
          onDeleteEdge={deleteEdge}
          nodeTemplates={nodeTemplates}
          uiResults={uiResults}
        />
      </div>
      
      <BottomPanel
        variables={variables}
        triggers={triggersList}
        logs={logs}
        edgeNodes={edgeNodes}
        onAddVariable={handleAddVariable}
        onAddTrigger={handleAddTrigger}
        onClearLogs={handleClearLogs}
      />
      
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          <div className="toast-content">
            {toast.message}
          </div>
          <button className="toast-close" onClick={() => setToast(null)}>×</button>
        </div>
      )}
      
      {showWorkflowManager && (
        <WorkflowManager
          onClose={() => setShowWorkflowManager(false)}
          onSelectWorkflow={handleSelectWorkflow}
        />
      )}
      
      {/* 审批中心 */}
      {showApprovalCenter && (
        <div className="approval-center-overlay">
          <div className="approval-center-container">
            <ApprovalCenter
              authToken={authToken}
              currentUser={currentUser}
              onClose={() => setShowApprovalCenter(false)}
              onApprovalChange={() => {
                loadPendingApprovalCount()
              }}
            />
          </div>
        </div>
      )}
      
      {/* 自定义节点创建对话框 */}
      <CustomNodeDialog
        isOpen={showCustomNodeDialog}
        onClose={() => {
          setShowCustomNodeDialog(false)
          setEditingCustomNode(null)
        }}
        editingNode={editingCustomNode}
        token={authToken}
        onSave={(node) => {
          addLog(`自定义节点已保存: ${node.name}`, 'success')
          showToast(`✅ 算子 ${node.name} 保存成功`, 'success')
          // 刷新服务注册表（可选：重新加载页面或更新SERVICE_REGISTRY）
        }}
      />
    </div>
  )
}

export default App
