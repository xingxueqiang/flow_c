import { useMemo } from 'react'
import ReactFlow, { Background, Controls, MiniMap } from 'reactflow'

const CLOUD_NODE_TYPES = [
  'start', 'end', 'task', 'condition', 'data', 'model', 'http', 'artifact', 'webhook', 'delay',
  'humanTask', 'signal', 'saga',
  'data-fetch', 'feature-extract', 'model-inference', 'llm-service', 'data-sink'
]

const EDGE_NODE_TYPES = ['rtsp', 'mqtt', 'inference', 'filter', 'alert', 'sink', 'model-inference']
const CONNECTOR_NODE_TYPES = ['cloudToEdge', 'edgeToCloud', 's3']

function FlowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onDragOver,
  onDrop,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  nodeTypes,
  activeZone,
  onZoneChange,
}) {
  // 辅助函数：判断节点是否属于某个区域
  const isNodeInZone = (node, zone) => {
    const nodeType = node.data?.nodeType || ''
    
    // 自定义节点根据platform属性判断
    if (nodeType.startsWith('custom-')) {
      const platform = node.data?.platform || 'cloud'
      if (zone === 'cloud') return platform === 'cloud'
      if (zone === 'edge') return platform === 'edge'
      return false
    }
    
    // 内置节点按类型列表判断
    if (zone === 'cloud') {
      return CLOUD_NODE_TYPES.includes(nodeType) || CONNECTOR_NODE_TYPES.includes(nodeType)
    }
    if (zone === 'edge') {
      return EDGE_NODE_TYPES.includes(nodeType) || CONNECTOR_NODE_TYPES.includes(nodeType)
    }
    return false
  }

  const nodeMap = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes]
  )

  const filteredNodes = useMemo(
    () => nodes.filter((node) => isNodeInZone(node, activeZone)),
    [nodes, activeZone]
  )

  const filteredEdges = useMemo(
    () => edges.filter((edge) => {
      const sourceNode = nodeMap.get(edge.source)
      const targetNode = nodeMap.get(edge.target)
      if (!sourceNode || !targetNode) return false

      const isSourceInZone = isNodeInZone(sourceNode, activeZone)
      const isTargetInZone = isNodeInZone(targetNode, activeZone)

      return isSourceInZone && isTargetInZone
    }),
    [edges, nodeMap, activeZone]
  )

  return (
    <div className="flow-canvas">
      <div className="canvas-zone-tabs">
        <button 
          className={`canvas-zone-tab cloud-tab ${activeZone === 'cloud' ? 'active' : ''}`}
          onClick={() => onZoneChange('cloud')}
        >
          ☁️ 云侧 DAG 区
        </button>
        <button 
          className={`canvas-zone-tab edge-tab ${activeZone === 'edge' ? 'active' : ''}`}
          onClick={() => onZoneChange('edge')}
        >
          📱 边缘规则组
        </button>
      </div>
      
      <ReactFlow
        nodes={filteredNodes}
        edges={filteredEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={4}
      >
        <Background color="#334155" gap={16} />
        <Controls />
        <MiniMap nodeStrokeWidth={3} zoomable pannable />
      </ReactFlow>
    </div>
  )
}

export default FlowCanvas
