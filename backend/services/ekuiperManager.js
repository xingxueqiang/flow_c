const axios = require('axios');

class EkuiperManager {
  constructor() {
    this.edgeNodes = new Map();
    this.rules = new Map();
    this.nodeRules = new Map();
    this.emqxConfig = {
      host: 'localhost',
      port: 1883,
      username: 'admin',
      password: 'public'
    };
  }

  async registerEdgeNode(node) {
    if (!node.name || !node.ipAddress) {
      return { success: false, error: 'Missing required fields: name, ipAddress' };
    }

    const existingNode = Array.from(this.edgeNodes.values()).find(
      n => n.ipAddress === node.ipAddress
    );
    
    if (existingNode) {
      return { success: false, error: 'Node with this IP already registered' };
    }

    const nodeRecord = {
      ...node,
      registeredAt: new Date().toISOString(),
      lastHeartbeat: new Date().toISOString(),
      status: 'online',
      deployedRules: []
    };

    this.edgeNodes.set(node.nodeId, nodeRecord);
    this.nodeRules.set(node.nodeId, []);

    return { success: true, node: nodeRecord };
  }

  async unregisterEdgeNode(nodeId) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    await this.undeployAllRules(nodeId);
    
    this.edgeNodes.delete(nodeId);
    this.nodeRules.delete(nodeId);

    return { success: true, message: 'Node unregistered' };
  }

  async getAllEdgeNodes() {
    return Array.from(this.edgeNodes.values());
  }

  async getEdgeNode(nodeId) {
    return this.edgeNodes.get(nodeId);
  }

  async updateHeartbeat(nodeId) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    node.lastHeartbeat = new Date().toISOString();
    node.status = 'online';
    this.edgeNodes.set(nodeId, node);

    return { success: true };
  }

  async updateNodeStatus(nodeId, status) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    node.status = status;
    this.edgeNodes.set(nodeId, node);

    return { success: true };
  }

  async createRule(rule) {
    if (!rule.name || !rule.sql || !rule.actions) {
      return { success: false, error: 'Missing required fields: name, sql, actions' };
    }

    const ruleRecord = {
      ...rule,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'created'
    };

    this.rules.set(rule.ruleId, ruleRecord);

    return { success: true, rule: ruleRecord };
  }

  async getAllRules() {
    return Array.from(this.rules.values());
  }

  async getRule(ruleId) {
    return this.rules.get(ruleId);
  }

  async updateRule(ruleId, updates) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return { success: false, error: 'Rule not found' };
    }

    const updatedRule = {
      ...rule,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    this.rules.set(ruleId, updatedRule);

    return { success: true, rule: updatedRule };
  }

  async deleteRule(ruleId) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return { success: false, error: 'Rule not found' };
    }

    await this.undeployRuleFromAllNodes(ruleId);
    
    this.rules.delete(ruleId);

    return { success: true, message: 'Rule deleted' };
  }

  async deployRuleToNodes(ruleId, nodeIds) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return { success: false, error: 'Rule not found' };
    }

    const deployedNodes = [];
    const failedNodes = [];

    for (const nodeId of nodeIds) {
      const node = this.edgeNodes.get(nodeId);
      if (!node) {
        failedNodes.push({ nodeId, error: 'Node not found' });
        continue;
      }

      try {
        await this.deployRuleToNode(nodeId, rule);
        deployedNodes.push(nodeId);
      } catch (error) {
        failedNodes.push({ nodeId, error: error.message });
      }
    }

    if (deployedNodes.length > 0) {
      rule.status = 'deployed';
      rule.deployedTo = deployedNodes;
      this.rules.set(ruleId, rule);
    }

    return {
      success: failedNodes.length === 0,
      deployedNodes,
      failedNodes,
      message: `Deployed to ${deployedNodes.length} of ${nodeIds.length} nodes`
    };
  }

  async deployRuleToNode(nodeId, rule) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      throw new Error('Node not found');
    }

    const ekuiperUrl = `http://${node.ipAddress}:9081`;
    
    try {
      await axios.post(`${ekuiperUrl}/rules`, rule, {
        headers: { 'Content-Type': 'application/json' }
      });

      const nodeRuleList = this.nodeRules.get(nodeId) || [];
      if (!nodeRuleList.includes(rule.ruleId)) {
        nodeRuleList.push(rule.ruleId);
        this.nodeRules.set(nodeId, nodeRuleList);
      }

      const nodeRecord = this.edgeNodes.get(nodeId);
      nodeRecord.deployedRules = nodeRuleList;
      this.edgeNodes.set(nodeId, nodeRecord);

    } catch (error) {
      throw new Error(`Failed to deploy rule to node ${nodeId}: ${error.message}`);
    }
  }

  async undeployRuleFromNode(nodeId, ruleId) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    const ekuiperUrl = `http://${node.ipAddress}:9081`;
    
    try {
      await axios.delete(`${ekuiperUrl}/rules/${ruleId}`);

      const nodeRuleList = this.nodeRules.get(nodeId) || [];
      const updatedList = nodeRuleList.filter(id => id !== ruleId);
      this.nodeRules.set(nodeId, updatedList);

      const nodeRecord = this.edgeNodes.get(nodeId);
      nodeRecord.deployedRules = updatedList;
      this.edgeNodes.set(nodeId, nodeRecord);

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async undeployRuleFromAllNodes(ruleId) {
    const allNodes = Array.from(this.edgeNodes.keys());
    
    for (const nodeId of allNodes) {
      await this.undeployRuleFromNode(nodeId, ruleId);
    }

    const rule = this.rules.get(ruleId);
    if (rule) {
      rule.status = 'created';
      rule.deployedTo = [];
      this.rules.set(ruleId, rule);
    }
  }

  async undeployAllRules(nodeId) {
    const nodeRuleList = this.nodeRules.get(nodeId) || [];
    
    for (const ruleId of nodeRuleList) {
      await this.undeployRuleFromNode(nodeId, ruleId);
    }
  }

  async syncRulesToNode(nodeId) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    const nodeRuleList = this.nodeRules.get(nodeId) || [];
    const deployedRules = [];
    const failedRules = [];

    for (const ruleId of nodeRuleList) {
      const rule = this.rules.get(ruleId);
      if (!rule) {
        failedRules.push({ ruleId, error: 'Rule not found' });
        continue;
      }

      try {
        await this.deployRuleToNode(nodeId, rule);
        deployedRules.push(ruleId);
      } catch (error) {
        failedRules.push({ ruleId, error: error.message });
      }
    }

    return {
      success: failedRules.length === 0,
      deployedRules,
      failedRules,
      message: `Synced ${deployedRules.length} of ${nodeRuleList.length} rules`
    };
  }

  async getNodeRules(nodeId) {
    const nodeRuleList = this.nodeRules.get(nodeId) || [];
    const rules = [];

    for (const ruleId of nodeRuleList) {
      const rule = this.rules.get(ruleId);
      if (rule) {
        rules.push(rule);
      }
    }

    return rules;
  }

  async getRuleStatus(ruleId) {
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return { success: false, error: 'Rule not found' };
    }

    const deploymentStatus = [];
    const nodeIds = rule.deployedTo || [];

    for (const nodeId of nodeIds) {
      const node = this.edgeNodes.get(nodeId);
      if (node) {
        deploymentStatus.push({
          nodeId,
          nodeName: node.name,
          nodeStatus: node.status,
          deployed: true
        });
      }
    }

    return {
      success: true,
      ruleId,
      ruleName: rule.name,
      status: rule.status,
      deploymentStatus
    };
  }

  async getNodeStatus(nodeId) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    const rules = await this.getNodeRules(nodeId);
    
    const lastHeartbeat = new Date(node.lastHeartbeat);
    const now = new Date();
    const heartbeatAge = (now - lastHeartbeat) / 1000;
    const isOnline = heartbeatAge < 60;

    return {
      success: true,
      nodeId,
      name: node.name,
      ipAddress: node.ipAddress,
      status: isOnline ? 'online' : 'offline',
      lastHeartbeat: node.lastHeartbeat,
      deployedRulesCount: rules.length,
      registeredAt: node.registeredAt
    };
  }

  async getSystemStatus() {
    const nodes = await this.getAllEdgeNodes();
    const rules = await this.getAllRules();

    const onlineNodes = nodes.filter(n => n.status === 'online').length;
    const deployedRules = rules.filter(r => r.status === 'deployed').length;

    return {
      success: true,
      totalNodes: nodes.length,
      onlineNodes,
      offlineNodes: nodes.length - onlineNodes,
      totalRules: rules.length,
      deployedRules,
      pendingRules: rules.length - deployedRules
    };
  }

  async publishConfigToNode(nodeId, config) {
    const node = this.edgeNodes.get(nodeId);
    if (!node) {
      return { success: false, error: 'Node not found' };
    }

    const ekuiperUrl = `http://${node.ipAddress}:9081`;
    
    try {
      await axios.put(`${ekuiperUrl}/configs`, config, {
        headers: { 'Content-Type': 'application/json' }
      });

      return { success: true, message: 'Config published successfully' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

module.exports = EkuiperManager;
