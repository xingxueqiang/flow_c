const fs = require('fs');
const path = require('path');
const axios = require('axios');
const Minio = require('minio');
const sqlite3 = require('sqlite3').verbose();

const NETWORK_STATUS = {
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting'
};

const AGENT_STATE = {
  STOPPED: 'stopped',
  RUNNING: 'running',
  PAUSED: 'paused',
  ERROR: 'error'
};

class EdgeAgent {
  constructor(options = {}) {
    this.minioClient = new Minio.Client({
      endPoint: options.minioEndpoint || 'localhost',
      port: options.minioPort || 9000,
      useSSL: options.minioSSL || false,
      accessKey: options.minioAccessKey || 'admin',
      secretKey: options.minioSecretKey || 'password'
    });
    
    // 使用项目目录下的data目录，兼容Windows环境
    const baseDir = options.baseDir || path.join(__dirname, '..', '..', 'data');
    this.modelCacheDir = options.modelCacheDir || path.join(baseDir, 'edge-models');
    this.ruleCacheDir = options.ruleCacheDir || path.join(baseDir, 'edge-rules');
    this.dataCacheDir = options.dataCacheDir || path.join(baseDir, 'edge-data');
    this.dbPath = options.dbPath || path.join(baseDir, 'edge-agent.db');
    this.watchInterval = options.watchInterval || 30000;
    this.networkCheckInterval = options.networkCheckInterval || 5000;
    this.batchUploadInterval = options.batchUploadInterval || 60000;
    this.k8sApiUrl = options.k8sApiUrl || 'http://localhost:8001';
    this.namespace = options.namespace || 'flow-c';
    this.nodeName = options.nodeName || 'edge-node-01';
    
    this.runningRules = new Map();
    this.modelCache = new Map();
    this.watchTimer = null;
    this.networkTimer = null;
    this.batchUploadTimer = null;
    this.isRunning = false;
    this.networkStatus = NETWORK_STATUS.CONNECTED;
    this.agentState = AGENT_STATE.STOPPED;
    
    this.db = null;
    
    this.ensureDirectories();
    this.initDatabase();
  }

  ensureDirectories() {
    [this.modelCacheDir, this.ruleCacheDir, this.dataCacheDir].forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  initDatabase() {
    this.db = new sqlite3.Database(this.dbPath, (err) => {
      if (err) {
        console.error('Failed to open database:', err.message);
        return;
      }
      this.createTables();
      this.loadCacheFromDB();
    });
  }

  createTables() {
    const createTablesSQL = `
      CREATE TABLE IF NOT EXISTS agent_state (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT UNIQUE NOT NULL,
        value TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS cached_models (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        model_key TEXT UNIQUE NOT NULL,
        local_path TEXT NOT NULL,
        size INTEGER,
        cached_at TEXT DEFAULT CURRENT_TIMESTAMP,
        cache_policy TEXT DEFAULT 'always'
      );

      CREATE TABLE IF NOT EXISTS running_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_name TEXT UNIQUE NOT NULL,
        rule_config TEXT NOT NULL,
        status TEXT DEFAULT 'running',
        start_time TEXT DEFAULT CURRENT_TIMESTAMP,
        last_execution TEXT
      );

      CREATE TABLE IF NOT EXISTS data_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_name TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        uploaded INTEGER DEFAULT 0,
        upload_attempts INTEGER DEFAULT 0,
        error_message TEXT
      );

      CREATE TABLE IF NOT EXISTS network_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        status TEXT NOT NULL,
        timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
        duration_ms INTEGER
      );

      CREATE TABLE IF NOT EXISTS rule_executions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_name TEXT NOT NULL,
        execution_time TEXT DEFAULT CURRENT_TIMESTAMP,
        status TEXT NOT NULL,
        input_data TEXT,
        output_data TEXT,
        error_message TEXT,
        duration_ms INTEGER
      );
    `;

    this.db.exec(createTablesSQL, (err) => {
      if (err) {
        console.error('Failed to create tables:', err.message);
      }
    });
  }

  loadCacheFromDB() {
    this.db.all('SELECT model_key, local_path, cache_policy FROM cached_models', (err, rows) => {
      if (!err) {
        rows.forEach(row => {
          if (fs.existsSync(row.local_path)) {
            this.modelCache.set(row.model_key, {
              path: row.local_path,
              cachePolicy: row.cache_policy
            });
          }
        });
        console.log(`Loaded ${this.modelCache.size} models from cache`);
      }
    });

    this.db.all('SELECT rule_name, rule_config, status, start_time FROM running_rules WHERE status = "running"', (err, rows) => {
      if (!err) {
        rows.forEach(row => {
          try {
            const config = JSON.parse(row.rule_config);
            this.runningRules.set(row.rule_name, {
              ...config,
              status: row.status,
              startTime: row.start_time
            });
          } catch (e) {
            console.error('Failed to parse rule config:', e.message);
          }
        });
        console.log(`Loaded ${this.runningRules.size} rules from cache`);
      }
    });
  }

  saveAgentState(key, value) {
    this.db.run(
      'INSERT OR REPLACE INTO agent_state (key, value) VALUES (?, ?)',
      [key, JSON.stringify(value)],
      (err) => {
        if (err) console.error('Failed to save agent state:', err.message);
      }
    );
  }

  async start() {
    this.agentState = AGENT_STATE.RUNNING;
    this.isRunning = true;
    
    await this.syncRuleGroups();
    this.startWatch();
    this.startNetworkMonitor();
    this.startBatchUploader();
    
    this.saveAgentState('agent_state', { 
      state: AGENT_STATE.RUNNING, 
      startTime: new Date().toISOString() 
    });
    
    console.log('Edge Agent started with offline autonomy support');
  }

  stop() {
    this.agentState = AGENT_STATE.STOPPED;
    this.isRunning = false;
    
    if (this.watchTimer) {
      clearInterval(this.watchTimer);
      this.watchTimer = null;
    }
    if (this.networkTimer) {
      clearInterval(this.networkTimer);
      this.networkTimer = null;
    }
    if (this.batchUploadTimer) {
      clearInterval(this.batchUploadTimer);
      this.batchUploadTimer = null;
    }
    
    this.saveAgentState('agent_state', { 
      state: AGENT_STATE.STOPPED, 
      stopTime: new Date().toISOString() 
    });
    
    console.log('Edge Agent stopped');
  }

  startWatch() {
    this.watchTimer = setInterval(async () => {
      if (this.isRunning && this.networkStatus === NETWORK_STATUS.CONNECTED) {
        await this.syncRuleGroups();
      }
    }, this.watchInterval);
  }

  startNetworkMonitor() {
    this.networkTimer = setInterval(async () => {
      await this.checkNetworkStatus();
    }, this.networkCheckInterval);
  }

  startBatchUploader() {
    this.batchUploadTimer = setInterval(async () => {
      if (this.isRunning && this.networkStatus === NETWORK_STATUS.CONNECTED) {
        await this.batchUploadCachedData();
      }
    }, this.batchUploadInterval);
  }

  async checkNetworkStatus() {
    const previousStatus = this.networkStatus;
    
    try {
      await axios.get(`${this.k8sApiUrl}/healthz`, { timeout: 3000 });
      this.networkStatus = NETWORK_STATUS.CONNECTED;
    } catch {
      this.networkStatus = NETWORK_STATUS.DISCONNECTED;
    }
    
    if (previousStatus !== this.networkStatus) {
      console.log(`Network status changed: ${previousStatus} -> ${this.networkStatus}`);
      this.logNetworkEvent(this.networkStatus);
      
      if (this.networkStatus === NETWORK_STATUS.CONNECTED) {
        await this.onNetworkConnected();
      }
    }
  }

  logNetworkEvent(status) {
    this.db.run(
      'INSERT INTO network_events (status) VALUES (?)',
      [status],
      (err) => {
        if (err) console.error('Failed to log network event:', err.message);
      }
    );
  }

  async onNetworkConnected() {
    console.log('Network restored, starting batch upload...');
    await this.batchUploadCachedData();
    await this.syncRuleGroups();
  }

  async syncRuleGroups() {
    if (this.networkStatus !== NETWORK_STATUS.CONNECTED) {
      console.log('Network disconnected, using cached rules');
      return;
    }

    try {
      const ruleGroups = await this.fetchRuleGroups();
      await this.processRuleGroups(ruleGroups);
    } catch (error) {
      console.error('Error syncing rule groups:', error.message);
      this.networkStatus = NETWORK_STATUS.DISCONNECTED;
    }
  }

  async fetchRuleGroups() {
    const url = `${this.k8sApiUrl}/apis/ekuiper.org/v1alpha1/namespaces/${this.namespace}/rulegroups`;
    const response = await axios.get(url);
    return response.data.items || [];
  }

  async processRuleGroups(ruleGroups) {
    const applicableGroups = ruleGroups.filter(rg => {
      const selector = rg.spec.selector?.matchLabels || {};
      return Object.entries(selector).every(
        ([key, value]) => this.nodeLabels?.[key] === value
      );
    });

    const currentRuleNames = new Set(this.runningRules.keys());
    const desiredRuleNames = new Set(applicableGroups.flatMap(rg => 
      rg.spec.rules?.map(r => `${rg.metadata.name}-${r.id}`) || []
    ));

    for (const ruleName of currentRuleNames) {
      if (!desiredRuleNames.has(ruleName)) {
        await this.stopRule(ruleName);
      }
    }

    for (const group of applicableGroups) {
      await this.deployRuleGroup(group);
    }
  }

  async deployRuleGroup(ruleGroup) {
    const groupName = ruleGroup.metadata.name;
    
    if (ruleGroup.spec.models) {
      for (const model of ruleGroup.spec.models) {
        await this.downloadModel(model);
      }
    }

    if (ruleGroup.spec.rules) {
      for (const rule of ruleGroup.spec.rules) {
        const ruleName = `${groupName}-${rule.id}`;
        await this.deployRule(ruleName, rule);
      }
    }

    if (this.networkStatus === NETWORK_STATUS.CONNECTED) {
      await this.updateRuleGroupStatus(ruleGroup.metadata.name, {
        phase: 'Running',
        readyReplicas: 1,
        lastSyncTime: new Date().toISOString(),
        appliedRules: ruleGroup.spec.rules?.map(r => r.id) || []
      });
    }
  }

  async downloadModel(model) {
    const cacheKey = `${model.name}:${model.version}`;
    
    if (this.modelCache.has(cacheKey)) {
      const cached = this.modelCache.get(cacheKey);
      if (cached.cachePolicy !== 'never') {
        console.log(`Model ${cacheKey} already cached`);
        return cached.path;
      }
    }

    const localPath = path.join(this.modelCacheDir, `${model.name}-${model.version}.zip`);
    
    if (fs.existsSync(localPath)) {
      this.modelCache.set(cacheKey, {
        path: localPath,
        cachePolicy: model.cachePolicy || 'always'
      });
      
      this.db.run(
        'INSERT OR REPLACE INTO cached_models (model_key, local_path, cache_policy) VALUES (?, ?, ?)',
        [cacheKey, localPath, model.cachePolicy || 'always'],
        (err) => {
          if (err) console.error('Failed to save model cache:', err.message);
        }
      );
      
      console.log(`Model ${cacheKey} found in cache`);
      return localPath;
    }

    if (this.networkStatus !== NETWORK_STATUS.CONNECTED) {
      throw new Error('Cannot download model while offline');
    }

    try {
      const bucket = model.source.split('/')[0];
      const key = model.source.substring(bucket.length + 1);
      
      await this.minioClient.fGetObject(bucket, key, localPath);
      
      this.modelCache.set(cacheKey, {
        path: localPath,
        cachePolicy: model.cachePolicy || 'always'
      });
      
      this.db.run(
        'INSERT OR REPLACE INTO cached_models (model_key, local_path, cache_policy) VALUES (?, ?, ?)',
        [cacheKey, localPath, model.cachePolicy || 'always'],
        (err) => {
          if (err) console.error('Failed to save model cache:', err.message);
        }
      );
      
      console.log(`Model ${cacheKey} downloaded successfully`);
      return localPath;
    } catch (error) {
      console.error(`Failed to download model ${cacheKey}:`, error.message);
      throw error;
    }
  }

  async deployRule(ruleName, rule) {
    if (this.runningRules.has(ruleName)) {
      const existingRule = this.runningRules.get(ruleName);
      if (existingRule.sql === rule.sql && 
          JSON.stringify(existingRule.actions) === JSON.stringify(rule.actions)) {
        console.log(`Rule ${ruleName} unchanged, skipping`);
        return;
      }
      await this.stopRule(ruleName);
    }

    const ruleConfig = {
      id: rule.id,
      name: rule.name,
      sql: rule.sql,
      actions: rule.actions,
      options: rule.options
    };

    const rulePath = path.join(this.ruleCacheDir, `${ruleName}.json`);
    fs.writeFileSync(rulePath, JSON.stringify(ruleConfig, null, 2));

    this.runningRules.set(ruleName, {
      ...rule,
      configPath: rulePath,
      status: 'running',
      startTime: new Date().toISOString()
    });

    this.db.run(
      'INSERT OR REPLACE INTO running_rules (rule_name, rule_config, status, start_time) VALUES (?, ?, ?, ?)',
      [ruleName, JSON.stringify(ruleConfig), 'running', new Date().toISOString()],
      (err) => {
        if (err) console.error('Failed to save running rule:', err.message);
      }
    );

    console.log(`Rule ${ruleName} deployed successfully`);
  }

  async stopRule(ruleName) {
    const ruleInfo = this.runningRules.get(ruleName);
    if (!ruleInfo) return;

    if (ruleInfo.configPath && fs.existsSync(ruleInfo.configPath)) {
      fs.unlinkSync(ruleInfo.configPath);
    }

    this.runningRules.delete(ruleName);

    this.db.run(
      'UPDATE running_rules SET status = "stopped" WHERE rule_name = ?',
      [ruleName],
      (err) => {
        if (err) console.error('Failed to update rule status:', err.message);
      }
    );

    console.log(`Rule ${ruleName} stopped`);
  }

  async updateRuleGroupStatus(name, status) {
    try {
      const url = `${this.k8sApiUrl}/apis/ekuiper.org/v1alpha1/namespaces/${this.namespace}/rulegroups/${name}/status`;
      await axios.patch(url, { status });
    } catch (error) {
      console.error(`Failed to update status for ${name}:`, error.message);
    }
  }

  cacheData(ruleName, data) {
    this.db.run(
      'INSERT INTO data_cache (rule_name, data) VALUES (?, ?)',
      [ruleName, JSON.stringify(data)],
      (err) => {
        if (err) {
          console.error('Failed to cache data:', err.message);
        } else {
          console.log(`Data cached for rule: ${ruleName}`);
        }
      }
    );
  }

  async batchUploadCachedData() {
    return new Promise((resolve) => {
      this.db.all('SELECT id, rule_name, data FROM data_cache WHERE uploaded = 0 ORDER BY created_at ASC LIMIT 100', async (err, rows) => {
        if (err) {
          console.error('Failed to fetch cached data:', err.message);
          resolve({ success: false, count: 0 });
          return;
        }

        if (rows.length === 0) {
          resolve({ success: true, count: 0 });
          return;
        }

        console.log(`Found ${rows.length} cached items to upload`);
        
        let successCount = 0;
        let failCount = 0;

        for (const row of rows) {
          try {
            const data = JSON.parse(row.data);
            await this.uploadData(row.rule_name, data);
            
            this.db.run('UPDATE data_cache SET uploaded = 1 WHERE id = ?', [row.id]);
            successCount++;
          } catch (error) {
            this.db.run(
              'UPDATE data_cache SET upload_attempts = upload_attempts + 1, error_message = ? WHERE id = ?',
              [error.message, row.id]
            );
            failCount++;
            console.error(`Failed to upload data ${row.id}:`, error.message);
          }
        }

        console.log(`Batch upload completed: ${successCount} success, ${failCount} failed`);
        resolve({ success: failCount === 0, count: successCount, failed: failCount });
      });
    });
  }

  async uploadData(ruleName, data) {
    const url = `${this.k8sApiUrl}/apis/ekuiper.org/v1alpha1/namespaces/${this.namespace}/rulegroups/${ruleName}/data`;
    await axios.post(url, {
      ruleName,
      data,
      timestamp: new Date().toISOString()
    });
  }

  logRuleExecution(ruleName, status, inputData, outputData, errorMessage, durationMs) {
    this.db.run(
      'INSERT INTO rule_executions (rule_name, status, input_data, output_data, error_message, duration_ms) VALUES (?, ?, ?, ?, ?, ?)',
      [ruleName, status, JSON.stringify(inputData), JSON.stringify(outputData), errorMessage, durationMs],
      (err) => {
        if (err) console.error('Failed to log rule execution:', err.message);
      }
    );
  }

  getStatus() {
    return {
      agentStatus: this.isRunning ? 'running' : 'stopped',
      agentState: this.agentState,
      networkStatus: this.networkStatus,
      runningRules: Array.from(this.runningRules.entries()).map(([name, info]) => ({
        name,
        status: info.status,
        startTime: info.startTime
      })),
      cachedModels: Array.from(this.modelCache.entries()).map(([key, value]) => ({
        key,
        path: value.path
      })),
      lastSyncTime: new Date().toISOString()
    };
  }

  getModelCacheInfo() {
    return Array.from(this.modelCache.entries()).map(([key, value]) => {
      const stats = fs.existsSync(value.path) ? fs.statSync(value.path) : null;
      return {
        key,
        path: value.path,
        size: stats?.size || 0,
        cachedAt: stats?.mtime?.toISOString() || null,
        cachePolicy: value.cachePolicy
      };
    });
  }

  getCachedDataStats() {
    return new Promise((resolve) => {
      this.db.all(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN uploaded = 1 THEN 1 ELSE 0 END) as uploaded,
          SUM(CASE WHEN uploaded = 0 THEN 1 ELSE 0 END) as pending
        FROM data_cache
      `, (err, rows) => {
        if (err) {
          resolve({ error: err.message });
        } else {
          resolve(rows[0] || { total: 0, uploaded: 0, pending: 0 });
        }
      });
    });
  }

  clearModelCache(modelKey) {
    if (modelKey) {
      const cached = this.modelCache.get(modelKey);
      if (cached && fs.existsSync(cached.path)) {
        fs.unlinkSync(cached.path);
      }
      this.modelCache.delete(modelKey);
      
      this.db.run('DELETE FROM cached_models WHERE model_key = ?', [modelKey]);
      console.log(`Model ${modelKey} removed from cache`);
    } else {
      for (const [key, value] of this.modelCache) {
        if (fs.existsSync(value.path)) {
          fs.unlinkSync(value.path);
        }
      }
      this.modelCache.clear();
      
      this.db.run('DELETE FROM cached_models');
      console.log('All models removed from cache');
    }
  }

  clearDataCache() {
    this.db.run('DELETE FROM data_cache', (err) => {
      if (err) {
        console.error('Failed to clear data cache:', err.message);
      } else {
        console.log('Data cache cleared');
      }
    });
  }
}

module.exports = { EdgeAgent, NETWORK_STATUS, AGENT_STATE };