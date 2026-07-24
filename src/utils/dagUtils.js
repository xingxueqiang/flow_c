export const detectCycle = (nodes, edges) => {
  const adjacencyList = {}
  nodes.forEach((node) => {
    adjacencyList[node.id] = []
  })
  
  edges.forEach((edge) => {
    if (adjacencyList[edge.source]) {
      adjacencyList[edge.source].push({ target: edge.target, edgeId: edge.id })
    }
  })

  const visited = new Set()
  const recStack = new Set()
  const path = []
  let cycleInfo = null

  const dfs = (nodeId) => {
    if (!visited.has(nodeId)) {
      visited.add(nodeId)
      recStack.add(nodeId)
      path.push(nodeId)

      const neighbors = adjacencyList[nodeId] || []
      for (const { target, edgeId } of neighbors) {
        if (!visited.has(target) && dfs(target)) {
          return true
        } else if (recStack.has(target)) {
          const cycleStartIndex = path.indexOf(target)
          const cyclePath = path.slice(cycleStartIndex)
          cyclePath.push(target)
          
          const cycleEdges = []
          for (let i = 0; i < cyclePath.length - 1; i++) {
            const edge = edges.find(e => e.source === cyclePath[i] && e.target === cyclePath[i + 1])
            if (edge) {
              cycleEdges.push(edge.id)
            }
          }
          
          cycleInfo = {
            path: cyclePath,
            edges: cycleEdges,
            nodes: cyclePath.map(id => {
              const node = nodes.find(n => n.id === id)
              return { id: node.id, label: node.data?.label || node.id }
            })
          }
          return true
        }
      }
    }
    recStack.delete(nodeId)
    path.pop()
    return false
  }

  for (const nodeId of Object.keys(adjacencyList)) {
    if (dfs(nodeId) && cycleInfo) {
      return cycleInfo
    }
  }
  return null
}

export const validateDAG = (nodes, edges) => {
  const errors = []
  
  if (nodes.length === 0) {
    errors.push('画布为空，请添加节点')
  }

  const startNodes = nodes.filter((n) => n.data.nodeType === 'start')
  const endNodes = nodes.filter((n) => n.data.nodeType === 'end')

  if (startNodes.length === 0) {
    errors.push('缺少开始节点 🚀')
  }
  if (startNodes.length > 1) {
    errors.push(`只能有一个开始节点，当前有 ${startNodes.length} 个`)
  }
  if (endNodes.length === 0) {
    errors.push('缺少结束节点 🏁')
  }

  const cycleInfo = detectCycle(nodes, edges)
  if (cycleInfo) {
    const nodeLabels = cycleInfo.nodes.map(n => `"${n.label}"`).join(' → ')
    errors.push(`检测到循环依赖：${nodeLabels}`)
  }

  const nodeIds = new Set(nodes.map((n) => n.id))
  edges.forEach((edge) => {
    if (!nodeIds.has(edge.source)) {
      errors.push(`边 "${edge.id}" 的源节点 "${edge.source}" 不存在`)
    }
    if (!nodeIds.has(edge.target)) {
      errors.push(`边 "${edge.id}" 的目标节点 "${edge.target}" 不存在`)
    }
  })

  return {
    valid: errors.length === 0,
    errors,
    cycleInfo,
  }
}

export const getLayoutedNodes = (nodes, edges) => {
  const dagre = require('dagre')
  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))

  const nodeWidth = 180
  const nodeHeight = 60

  nodes.forEach((node) => {
    graph.setNode(node.id, { width: nodeWidth, height: nodeHeight })
  })

  edges.forEach((edge) => {
    graph.setEdge(edge.source, edge.target)
  })

  dagre.layout(graph)

  return nodes.map((node) => {
    const nodeWithPosition = graph.node(node.id)
    return {
      ...node,
      position: {
        x: nodeWithPosition.x - nodeWidth / 2,
        y: nodeWithPosition.y - nodeHeight / 2,
      },
    }
  })
}