import { Handle, Position } from 'reactflow'

const RuleGroupNode = ({ data, selected }) => {
  return (
    <div
      className={`rule-group-node ${selected ? 'selected' : ''}`}
    >
      <div className="rule-group-header">
        <span className="rule-group-icon">📦</span>
        <span className="rule-group-title">{data.label}</span>
        {data.description && (
          <span className="rule-group-desc">{data.description}</span>
        )}
      </div>
      <div className="rule-group-body">
        <div className="rule-group-hint">拖放边缘组件到这里</div>
      </div>
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const CustomNode = ({ data, selected }) => {
  const getNodeStyle = () => {
    const colors = {
      // 控制节点
      start: { bg: '#10b981', border: '#059669', text: 'white', category: 'cloud' },
      end: { bg: '#ef4444', border: '#dc2626', text: 'white', category: 'cloud' },
      task: { bg: '#3b82f6', border: '#2563eb', text: 'white', category: 'cloud' },
      condition: { bg: '#f59e0b', border: '#d97706', text: 'white', category: 'cloud' },
      data: { bg: '#8b5cf6', border: '#7c3aed', text: 'white', category: 'cloud' },
      model: { bg: '#06b6d4', border: '#0891b2', text: 'white', category: 'cloud' },
      http: { bg: '#ec4899', border: '#db2777', text: 'white', category: 'cloud' },
      artifact: { bg: '#f97316', border: '#ea580c', text: 'white', category: 'cloud' },
      webhook: { bg: '#84cc16', border: '#65a30d', text: 'white', category: 'cloud' },
      delay: { bg: '#0ea5e9', border: '#0284c7', text: 'white', category: 'cloud' },
      humanTask: { bg: '#ec4899', border: '#be185d', text: 'white', category: 'cloud', isSignal: true },
      signal: { bg: '#8b5cf6', border: '#5b21b6', text: 'white', category: 'cloud', isSignal: true },
      saga: { bg: '#f97316', border: '#c2410c', text: 'white', category: 'cloud', isSaga: true },
      
      // 边缘节点
      rtsp: { bg: '#22c55e', border: '#16a34a', text: 'white', category: 'edge' },
      mqtt: { bg: '#a855f7', border: '#9333ea', text: 'white', category: 'edge' },
      inference: { bg: '#06b6d4', border: '#0891b2', text: 'white', category: 'edge' },
      modelInference: { bg: '#8b5cf6', border: '#7c3aed', text: 'white', category: 'edge' },
      filter: { bg: '#f59e0b', border: '#d97706', text: 'white', category: 'edge' },
      alert: { bg: '#ef4444', border: '#dc2626', text: 'white', category: 'edge' },
      sink: { bg: '#14b8a6', border: '#0d9488', text: 'white', category: 'edge' },
      
      // 连接器节点
      cloudToEdge: { bg: '#6366f1', border: '#4f46e5', text: 'white', category: 'connector' },
      edgeToCloud: { bg: '#ec4899', border: '#db2777', text: 'white', category: 'connector' },
      s3: { bg: '#f59e0b', border: '#d97706', text: 'white', category: 'connector' },
      
      // ===== 内置通用节点 =====
      'data-fetch': { bg: '#8b5cf6', border: '#7c3aed', text: 'white', category: 'builtin' },
      'feature-extract': { bg: '#06b6d4', border: '#0891b2', text: 'white', category: 'builtin' },
      'model-inference': { bg: '#f97316', border: '#ea580c', text: 'white', category: 'builtin' },
      'llm-service': { bg: '#ec4899', border: '#db2777', text: 'white', category: 'builtin' },
      'data-sink': { bg: '#14b8a6', border: '#0d9488', text: 'white', category: 'builtin' },
      
      // ===== 自定义节点 =====
      'custom': { bg: '#6366f1', border: '#4f46e5', text: 'white', category: 'custom', isCustom: true },
      'custom-cloud': { bg: '#3b82f6', border: '#2563eb', text: 'white', category: 'custom', isCustom: true },
      'custom-edge': { bg: '#22c55e', border: '#16a34a', text: 'white', category: 'custom', isCustom: true },
    }
    
    // 处理自定义节点类型（以 custom- 开头）
    if (data.nodeType && data.nodeType.startsWith('custom-')) {
      // 根据平台选择样式
      if (data.platform === 'edge') {
        return colors['custom-edge']
      }
      return colors['custom-cloud']
    }
    
    // 处理 model-inference 的特殊情况（边缘端和云端都有）
    const nodeType = data.nodeType === 'model-inference' ? 'model-inference' : data.nodeType;
    return colors[nodeType] || colors.task
  }

  const style = getNodeStyle()

  return (
    <div
      className={`custom-node ${style.category} ${selected ? 'selected' : ''} ${style.isSignal ? 'signal-node' : ''} ${style.isSaga ? 'saga-node' : ''}`}
      style={{
        background: style.bg,
        borderColor: style.border,
      }}
    >
      <Handle type="target" position={Position.Top} />
      {data.nodeType === 'condition' && (
        <>
          <Handle type="source" position={Position.Right} id="true" />
          <Handle type="source" position={Position.Bottom} id="false" />
        </>
      )}
      {data.nodeType === 'humanTask' && (
        <>
          <Handle type="source" position={Position.Right} id="approved" />
          <Handle type="source" position={Position.Bottom} id="rejected" />
        </>
      )}
      <div className="node-content">
        {style.isSignal && (
          <span className="signal-indicator">📡</span>
        )}
        {style.isSaga && (
          <span className="saga-indicator">🔄</span>
        )}
        <span className="node-icon">{data.icon || '📦'}</span>
        <span className="node-text" style={{ color: style.text }}>
          {data.label}
        </span>
      </div>
      {data.nodeType !== 'condition' && data.nodeType !== 'humanTask' && (
        <Handle type="source" position={Position.Bottom} />
      )}
    </div>
  )
}

export const nodeTypes = {
  custom: CustomNode,
  ruleGroup: RuleGroupNode,
}
