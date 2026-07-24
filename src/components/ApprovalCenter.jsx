/**
 * 审批中心组件
 * 
 * 功能：
 * - 显示待审批列表
 * - 审批详情查看
 * - 通过/拒绝操作
 * - 延长等待时间
 * - 审批历史查看
 */

import { useState, useEffect } from 'react';
import './ApprovalCenter.css';

const API_BASE = 'http://localhost:8080/v1';

function ApprovalCenter({ authToken, currentUser, onClose, onApprovalChange }) {
  const [pendingList, setPendingList] = useState([]);
  const [historyList, setHistoryList] = useState([]);
  const [selectedApproval, setSelectedApproval] = useState(null);
  const [activeTab, setActiveTab] = useState('pending');
  const [loading, setLoading] = useState(false);
  const [comment, setComment] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  // 加载待审批列表
  useEffect(() => {
    loadPendingList();
    loadHistoryList();
  }, []);

  const loadPendingList = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE}/approval/pending`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });
      const data = await response.json();
      if (data.success) {
        setPendingList(data.pending);
      }
    } catch (error) {
      // 后端不可用时，从本地存储读取
      console.log('从本地存储读取审批数据');
      try {
        const localApprovals = localStorage.getItem('flow-c-local-approvals');
        if (localApprovals) {
          const approvals = JSON.parse(localApprovals);
          const pending = approvals.filter(a => a.status === 'pending');
          setPendingList(pending);
        }
      } catch (e) {
        console.error('读取本地审批数据失败:', e);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadHistoryList = async () => {
    try {
      const response = await fetch(`${API_BASE}/approval/history`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });
      const data = await response.json();
      if (data.success) {
        setHistoryList(data.history);
      }
    } catch (error) {
      // 后端不可用时，从本地存储读取
      try {
        const localApprovals = localStorage.getItem('flow-c-local-approvals');
        if (localApprovals) {
          const approvals = JSON.parse(localApprovals);
          const history = approvals.filter(a => a.status !== 'pending');
          setHistoryList(history);
        }
      } catch (e) {
        console.error('读取本地审批历史失败:', e);
      }
    }
  };

  // 审批通过
  const handleApprove = async (requestId) => {
    try {
      // 先尝试后端API
      try {
        const response = await fetch(`${API_BASE}/approval/${requestId}/approve`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({ comment })
        });

        const data = await response.json();
        if (data.success) {
          alert('审批已通过');
          setSelectedApproval(null);
          setComment('');
          loadPendingList();
          loadHistoryList();
          onApprovalChange?.();
          return;
        }
      } catch (e) {
        // 后端不可用，使用本地存储
      }
      
      // 本地存储操作
      const localApprovals = localStorage.getItem('flow-c-local-approvals');
      if (localApprovals) {
        const approvals = JSON.parse(localApprovals);
        const index = approvals.findIndex(a => a.requestId === requestId);
        if (index >= 0) {
          approvals[index].status = 'approved';
          approvals[index].approvedAt = new Date().toISOString();
          approvals[index].approvedBy = currentUser?.username || '当前用户';
          approvals[index].approvalComment = comment;
          localStorage.setItem('flow-c-local-approvals', JSON.stringify(approvals));
          
          alert('审批已通过');
          setSelectedApproval(null);
          setComment('');
          loadPendingList();
          loadHistoryList();
          onApprovalChange?.();
        }
      }
    } catch (error) {
      alert('操作失败: ' + error.message);
    }
  };

  // 审批拒绝
  const handleReject = async (requestId, reason) => {
    if (!reason?.trim()) {
      alert('请填写拒绝原因');
      return;
    }

    try {
      // 先尝试后端API
      try {
        const response = await fetch(`${API_BASE}/approval/${requestId}/reject`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({ reason })
        });

        const data = await response.json();
        if (data.success) {
          alert('审批已拒绝');
          setSelectedApproval(null);
          setRejectReason('');
          loadPendingList();
          loadHistoryList();
          onApprovalChange?.();
          return;
        }
      } catch (e) {
        // 后端不可用，使用本地存储
      }
      
      // 本地存储操作
      const localApprovals = localStorage.getItem('flow-c-local-approvals');
      if (localApprovals) {
        const approvals = JSON.parse(localApprovals);
        const index = approvals.findIndex(a => a.requestId === requestId);
        if (index >= 0) {
          approvals[index].status = 'rejected';
          approvals[index].rejectedAt = new Date().toISOString();
          approvals[index].rejectedBy = currentUser?.username || '当前用户';
          approvals[index].rejectReason = reason;
          localStorage.setItem('flow-c-local-approvals', JSON.stringify(approvals));
          
          alert('审批已拒绝');
          setSelectedApproval(null);
          setRejectReason('');
          loadPendingList();
          loadHistoryList();
          onApprovalChange?.();
        }
      }
    } catch (error) {
      alert('操作失败: ' + error.message);
    }
  };

  // 延长等待时间
  const handleExtend = async (requestId, duration) => {
    try {
      // 先尝试后端API
      try {
        const response = await fetch(`${API_BASE}/approval/${requestId}/extend`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({ duration })
        });

        const data = await response.json();
        if (data.success) {
          alert('等待时间已延长');
          loadPendingList();
          return;
        }
      } catch (e) {
        // 后端不可用，使用本地存储
      }
      
      // 本地存储操作
      const localApprovals = localStorage.getItem('flow-c-local-approvals');
      if (localApprovals) {
        const approvals = JSON.parse(localApprovals);
        const index = approvals.findIndex(a => a.requestId === requestId);
        if (index >= 0) {
          approvals[index].extendedTimeout = duration;
          approvals[index].extensions = approvals[index].extensions || [];
          approvals[index].extensions.push({
            at: new Date().toISOString(),
            duration
          });
          localStorage.setItem('flow-c-local-approvals', JSON.stringify(approvals));
          
          alert(`等待时间已延长至 ${duration}`);
          loadPendingList();
        }
      }
    } catch (error) {
      alert('操作失败: ' + error.message);
    }
  };

  // 获取审批类型标签
  const getTypeLabel = (type) => {
    const labels = {
      'checkpoint-approval': '训练检查点审批',
      'deploy-approval': '模型下发审批',
      'update-approval': '边侧模型更新审批'
    };
    return labels[type] || type;
  };

  // 获取状态标签
  const getStatusLabel = (status) => {
    const labels = {
      'pending': '待审批',
      'approved': '已通过',
      'rejected': '已拒绝',
      'auto-approved': '自动通过',
      'auto-rejected': '自动拒绝'
    };
    return labels[status] || status;
  };

  // 计算剩余时间
  const getRemainingTime = (createdAt, timeout) => {
    const created = new Date(createdAt);
    const timeoutMs = parseTimeout(timeout || '7d');
    const remaining = created.getTime() + timeoutMs - Date.now();
    
    if (remaining < 0) return '已超时';
    
    const days = Math.floor(remaining / (24 * 60 * 60 * 1000));
    const hours = Math.floor((remaining % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
    const minutes = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
    
    if (days > 0) return `${days}天${hours}小时`;
    if (hours > 0) return `${hours}小时${minutes}分钟`;
    return `${minutes}分钟`;
  };

  const parseTimeout = (timeoutStr) => {
    const units = {
      's': 1000,
      'm': 60 * 1000,
      'h': 60 * 60 * 1000,
      'd': 24 * 60 * 60 * 1000
    };
    const match = timeoutStr.match(/^(\d+)([smhd])$/);
    if (!match) return 7 * 24 * 60 * 60 * 1000;
    return parseInt(match[1]) * units[match[2]];
  };

  return (
    <div className="approval-center">
      {/* 标题 */}
      <div className="approval-header">
        <div className="header-left">
          <h2>🔔 审批中心</h2>
          {currentUser && (
            <span className="current-approver">
              审批人: {currentUser.username}
            </span>
          )}
        </div>
        <div className="header-right">
          <div className="approval-tabs">
            <button
              className={`tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
              onClick={() => setActiveTab('pending')}
            >
              待审批 ({pendingList.length})
            </button>
            <button
              className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              审批历史
            </button>
          </div>
          {onClose && (
            <button className="close-btn" onClick={onClose} title="关闭">
              ×
            </button>
          )}
        </div>
      </div>

      {/* 内容区 */}
      <div className="approval-content">
        {loading ? (
          <div className="loading">加载中...</div>
        ) : activeTab === 'pending' ? (
          // 待审批列表
          <div className="approval-list">
            {pendingList.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon">📭</span>
                <p>暂无待审批事项</p>
              </div>
            ) : (
              pendingList.map(approval => (
                <div
                  key={approval.requestId}
                  className={`approval-card ${selectedApproval?.requestId === approval.requestId ? 'selected' : ''}`}
                  onClick={() => setSelectedApproval(approval)}
                >
                  <div className="card-header">
                    <span className="approval-type">{getTypeLabel(approval.type)}</span>
                    <span className="approval-timeout">
                      ⏱️ {getRemainingTime(approval.createdAt, approval.timeout)}
                    </span>
                  </div>
                  <div className="card-body">
                    <div className="approval-info">
                      <span className="info-item">
                        <span className="info-label">模型:</span>
                        <span className="info-value">{approval.modelId}</span>
                      </span>
                      {approval.epoch && (
                        <span className="info-item">
                          <span className="info-label">训练轮次:</span>
                          <span className="info-value">第 {approval.epoch} 轮</span>
                        </span>
                      )}
                      {approval.accuracy && (
                        <span className="info-item">
                          <span className="info-label">当前精度:</span>
                          <span className="info-value">{approval.accuracy}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="card-footer">
                    <span className="status-badge pending">{getStatusLabel(approval.status)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          // 审批历史
          <div className="approval-list">
            {historyList.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon">📋</span>
                <p>暂无审批历史</p>
              </div>
            ) : (
              historyList.map(approval => (
                <div key={approval.requestId} className="approval-card history">
                  <div className="card-header">
                    <span className="approval-type">{getTypeLabel(approval.type)}</span>
                    <span className="approval-time">
                      {new Date(approval.completedAt || approval.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="card-body">
                    <div className="approval-info">
                      <span className="info-item">
                        <span className="info-label">模型:</span>
                        <span className="info-value">{approval.modelId}</span>
                      </span>
                      <span className="info-item">
                        <span className="info-label">处理人:</span>
                        <span className="info-value">{approval.approvedBy || approval.rejectedBy || '系统'}</span>
                      </span>
                    </div>
                  </div>
                  <div className="card-footer">
                    <span className={`status-badge ${approval.status}`}>{getStatusLabel(approval.status)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 审批详情弹窗 */}
      {selectedApproval && (
        <div className="approval-detail-modal">
          <div className="modal-content">
            <div className="modal-header">
              <h3>{getTypeLabel(selectedApproval.type)}</h3>
              <button className="close-btn" onClick={() => setSelectedApproval(null)}>×</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-section">
                <h4>基本信息</h4>
                <div className="detail-grid">
                  <div className="detail-item">
                    <span className="label">请求ID</span>
                    <span className="value">{selectedApproval.requestId}</span>
                  </div>
                  <div className="detail-item">
                    <span className="label">模型ID</span>
                    <span className="value">{selectedApproval.modelId}</span>
                  </div>
                  {selectedApproval.epoch && (
                    <div className="detail-item">
                      <span className="label">训练轮次</span>
                      <span className="value">第 {selectedApproval.epoch} 轮</span>
                    </div>
                  )}
                  {selectedApproval.accuracy && (
                    <div className="detail-item">
                      <span className="label">当前精度</span>
                      <span className="value">{selectedApproval.accuracy}</span>
                    </div>
                  )}
                  {selectedApproval.threshold && (
                    <div className="detail-item">
                      <span className="label">精度阈值</span>
                      <span className="value">{selectedApproval.threshold}</span>
                    </div>
                  )}
                  <div className="detail-item">
                    <span className="label">剩余时间</span>
                    <span className="value highlight">{getRemainingTime(selectedApproval.createdAt, selectedApproval.timeout)}</span>
                  </div>
                </div>
              </div>

              {selectedApproval.reminders && selectedApproval.reminders.length > 0 && (
                <div className="detail-section">
                  <h4>提醒记录</h4>
                  <div className="reminder-list">
                    {selectedApproval.reminders.map((reminder, index) => (
                      <div key={index} className="reminder-item">
                        <span className="reminder-level">级别 {reminder.level}</span>
                        <span className="reminder-time">{new Date(reminder.at).toLocaleString()}</span>
                        <span className="reminder-action">{reminder.action}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <div className="action-group">
                <textarea
                  className="comment-input"
                  placeholder="审批备注（可选）..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </div>
              
              <div className="action-buttons">
                <button
                  className="btn btn-success"
                  onClick={() => handleApprove(selectedApproval.requestId)}
                >
                  ✅ 通过
                </button>
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    const reason = prompt('请输入拒绝原因:');
                    if (reason) {
                      handleReject(selectedApproval.requestId, reason);
                    }
                  }}
                >
                  ❌ 拒绝
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => handleExtend(selectedApproval.requestId, '24h')}
                >
                  ⏳ 延长24小时
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ApprovalCenter;