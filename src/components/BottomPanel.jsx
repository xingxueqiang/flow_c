import { useState } from 'react'
import './BottomPanel.css'

function BottomPanel({ 
  variables, 
  triggers, 
  logs, 
  edgeNodes,
  onAddVariable,
  onAddTrigger,
  onClearLogs
}) {
  const [activeTab, setActiveTab] = useState('logs')
  const [collapsed, setCollapsed] = useState(true) // 默认折叠

  const tabs = [
    { id: 'variables', label: '全局变量', count: variables.length },
    { id: 'triggers', label: '触发器', count: triggers.length },
    { id: 'logs', label: '运行日志', count: logs.length },
    { id: 'nodes', label: '边缘节点', count: edgeNodes.length },
  ]

  const renderVariables = () => (
    <div className="panel-content">
      <div className="panel-header">
        <span>全局变量</span>
        <button className="add-btn" onClick={onAddVariable}>+ 添加</button>
      </div>
      <div className="variables-list">
        {variables.map((v, index) => (
          <div key={index} className="variable-item">
            <span className="var-name">{v.name}</span>
            <span className="var-value">{v.value}</span>
            <span className="var-type">{v.type}</span>
          </div>
        ))}
        {variables.length === 0 && (
          <p className="empty-hint">暂无全局变量</p>
        )}
      </div>
    </div>
  )

  const renderTriggers = () => (
    <div className="panel-content">
      <div className="panel-header">
        <span>触发器配置</span>
        <button className="add-btn" onClick={onAddTrigger}>+ 添加</button>
      </div>
      <div className="triggers-list">
        {triggers.map((t) => (
          <div key={t.id} className="trigger-item">
            <div className="trigger-header">
              <span className="trigger-type">{t.type === 'cron' ? '⏰' : '🔗'}</span>
              <span className="trigger-desc">{t.description}</span>
            </div>
            <div className="trigger-details">
              {t.type === 'cron' && <span>定时: {t.schedule}</span>}
              {t.type === 'webhook' && (
                <span>{t.method} {t.endpoint}</span>
              )}
            </div>
          </div>
        ))}
        {triggers.length === 0 && (
          <p className="empty-hint">暂无触发器</p>
        )}
      </div>
    </div>
  )

  const renderLogs = () => (
    <div className="panel-content">
      <div className="panel-header">
        <span>运行日志</span>
        <button className="clear-btn" onClick={onClearLogs}>清空</button>
      </div>
      <div className="logs-container">
        {logs.map((log, index) => (
          <div key={index} className={`log-item ${log.level}`}>
            <span className="log-time">{log.time}</span>
            <span className="log-level">[{log.level.toUpperCase()}]</span>
            <span className="log-message">{log.message}</span>
          </div>
        ))}
        {logs.length === 0 && (
          <p className="empty-hint">暂无运行日志</p>
        )}
      </div>
    </div>
  )

  const renderEdgeNodes = () => (
    <div className="panel-content">
      <div className="panel-header">
        <span>边缘节点状态</span>
      </div>
      <div className="edge-nodes-grid">
        {edgeNodes.map((node) => (
          <div key={node.id} className={`edge-node-card ${node.status}`}>
            <div className="node-status-header">
              <span className={`node-status-dot ${node.status}`} />
              <span className="node-name">{node.name}</span>
            </div>
            <div className="node-info">
              <span className="node-ip">{node.ip}</span>
            </div>
            <div className="node-metrics">
              <span>CPU: {node.cpu}%</span>
              <span>内存: {node.memory}%</span>
            </div>
          </div>
        ))}
        {edgeNodes.length === 0 && (
          <p className="empty-hint">暂无边缘节点</p>
        )}
      </div>
    </div>
  )

  const renderContent = () => {
    switch (activeTab) {
      case 'variables':
        return renderVariables()
      case 'triggers':
        return renderTriggers()
      case 'logs':
        return renderLogs()
      case 'nodes':
        return renderEdgeNodes()
      default:
        return renderLogs()
    }
  }

  return (
    <div className={`bottom-panel ${collapsed ? 'collapsed' : ''}`}>
      <div className="panel-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => {
              if (collapsed) setCollapsed(false)
              setActiveTab(tab.id)
            }}
          >
            {tab.label}
            {tab.count > 0 && <span className="tab-count">{tab.count}</span>}
          </button>
        ))}
        <button 
          className="bottom-panel-toggle"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? '展开面板' : '折叠面板'}
        >
          {collapsed ? '▲' : '▼'}
        </button>
      </div>
      <div className="panel-body">
        {renderContent()}
      </div>
    </div>
  )
}

export default BottomPanel
