export class HistoryManager {
  constructor(maxHistory = 50) {
    this.history = []
    this.currentIndex = -1
    this.maxHistory = maxHistory
  }

  push(state) {
    if (this.currentIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.currentIndex + 1)
    }
    
    this.history.push(JSON.parse(JSON.stringify(state)))
    
    if (this.history.length > this.maxHistory) {
      this.history.shift()
    }
    
    this.currentIndex = this.history.length - 1
  }

  undo() {
    if (this.canUndo()) {
      this.currentIndex--
      return JSON.parse(JSON.stringify(this.history[this.currentIndex]))
    }
    return null
  }

  redo() {
    if (this.canRedo()) {
      this.currentIndex++
      return JSON.parse(JSON.stringify(this.history[this.currentIndex]))
    }
    return null
  }

  canUndo() {
    return this.currentIndex > 0
  }

  canRedo() {
    return this.currentIndex < this.history.length - 1
  }

  clear() {
    this.history = []
    this.currentIndex = -1
  }

  getState() {
    if (this.currentIndex >= 0) {
      return JSON.parse(JSON.stringify(this.history[this.currentIndex]))
    }
    return null
  }

  getHistoryCount() {
    return this.history.length
  }

  saveSnapshot(name) {
    const currentState = this.getState()
    if (currentState) {
      const snapshot = {
        name,
        timestamp: Date.now(),
        state: currentState,
      }
      localStorage.setItem(`workflow-snapshot-${name}`, JSON.stringify(snapshot))
      return true
    }
    return false
  }

  loadSnapshot(name) {
    const snapshotStr = localStorage.getItem(`workflow-snapshot-${name}`)
    if (snapshotStr) {
      const snapshot = JSON.parse(snapshotStr)
      this.clear()
      this.push(snapshot.state)
      return snapshot.state
    }
    return null
  }

  listSnapshots() {
    const snapshots = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key.startsWith('workflow-snapshot-')) {
        const name = key.replace('workflow-snapshot-', '')
        const snapshotStr = localStorage.getItem(key)
        if (snapshotStr) {
          const snapshot = JSON.parse(snapshotStr)
          snapshots.push({
            name,
            timestamp: snapshot.timestamp,
          })
        }
      }
    }
    return snapshots.sort((a, b) => b.timestamp - a.timestamp)
  }

  deleteSnapshot(name) {
    localStorage.removeItem(`workflow-snapshot-${name}`)
  }
}
