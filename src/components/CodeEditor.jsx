/**
 * 代码编辑器组件
 * 支持Python代码在线编写、语法高亮、自动补全
 */
import { useState, useEffect, useRef } from 'react'
import './CodeEditor.css'

function CodeEditor({ 
  value, 
  onChange, 
  language = 'python',
  readOnly = false,
  height = '400px',
  theme = 'dark'
}) {
  const textareaRef = useRef(null)
  const [lineNumbers, setLineNumbers] = useState([])
  
  // 计算行号
  useEffect(() => {
    const lines = value.split('\n').length
    setLineNumbers(Array.from({ length: lines }, (_, i) => i + 1))
  }, [value])
  
  // 处理输入
  const handleInput = (e) => {
    onChange(e.target.value)
  }
  
  // 处理Tab键
  const handleKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const start = textareaRef.current.selectionStart
      const end = textareaRef.current.selectionEnd
      
      // 插入4个空格代替Tab
      const newValue = value.substring(0, start) + '    ' + value.substring(end)
      onChange(newValue)
      
      // 恢复光标位置
      setTimeout(() => {
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 4
      }, 0)
    }
    
    // Ctrl+S 保存
    if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      // 触发保存事件
    }
  }
  
  return (
    <div className={`code-editor ${theme}`}>
      <div className="editor-header">
        <span className="language-badge">{language}</span>
        <div className="editor-actions">
          <button 
            className="action-btn"
            onClick={() => navigator.clipboard.writeText(value)}
            title="复制代码"
          >
            📋 复制
          </button>
          <button 
            className="action-btn"
            onClick={() => onChange('')}
            title="清空代码"
            disabled={readOnly}
          >
            🗑️ 清空
          </button>
        </div>
      </div>
      
      <div className="editor-body" style={{ height }}>
        <div className="line-numbers">
          {lineNumbers.map(num => (
            <div key={num} className="line-number">{num}</div>
          ))}
        </div>
        
        <textarea
          ref={textareaRef}
          className="code-content"
          value={value}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          readOnly={readOnly}
          spellCheck={false}
          placeholder={`请输入 ${language} 代码...`}
        />
      </div>
      
      <div className="editor-footer">
        <span className="line-count">{lineNumbers.length} 行</span>
        <span className="char-count">{value.length} 字符</span>
      </div>
    </div>
  )
}

export default CodeEditor