const axios = require('axios');
const Minio = require('minio');
const fs = require('fs');
const path = require('path');

const DEPLOYMENT_STATE = {
  STAGING: 'staging',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  DEPLOYING: 'deploying',
  ROLLING_BACK: 'rolling_back'
};

const TRAFFIC_MODE = {
  BLUE_GREEN: 'blue_green',
  CANARY: 'canary',
  ROUND_ROBIN: 'round_robin'
};

class ModelManager {
  constructor(options = {}) {
    this.tritonUrl = options.tritonUrl || 'http://localhost:8000';
    this.minioClient = new Minio.Client({
      endPoint: options.minioEndpoint || 'localhost',
      port: options.minioPort || 9000,
      useSSL: options.minioSSL || false,
      accessKey: options.minioAccessKey || 'admin',
      secretKey: options.minioSecretKey || 'password'
    });
    this.modelRepository = options.modelRepository || 'algo-models';
    this.deploymentCache = new Map();
    this.trafficRules = new Map();
  }

  async listModels() {
    try {
      const response = await axios.get(`${this.tritonUrl}/v2/repository/index`);
      return response.data;
    } catch (error) {
      console.error('Failed to list models:', error.message);
      return [];
    }
  }

  async loadModel(modelName, version = '1', config = {}) {
    try {
      const requestBody = {
        model_name: modelName,
        model_version: version,
        ...config
      };
      const response = await axios.post(
        `${this.tritonUrl}/v2/repository/models/${modelName}/load`,
        requestBody
      );
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async unloadModel(modelName) {
    try {
      const response = await axios.post(
        `${this.tritonUrl}/v2/repository/models/${modelName}/unload`
      );
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getModelStatus(modelName) {
    try {
      const response = await axios.get(`${this.tritonUrl}/v2/repository/models/${modelName}`);
      return response.data;
    } catch (error) {
      return null;
    }
  }

  async deployModelBlueGreen(modelName, newVersion, options = {}) {
    const deploymentKey = `${modelName}-bluegreen`;
    const currentDeployment = this.deploymentCache.get(deploymentKey);
    
    const blueVersion = currentDeployment?.blue || '1';
    const greenVersion = currentDeployment?.green || null;
    const activeColor = currentDeployment?.active || 'blue';
    
    const targetColor = activeColor === 'blue' ? 'green' : 'blue';
    const targetVersion = targetColor === 'blue' ? blueVersion : newVersion;

    await this.loadModel(`${modelName}_${targetColor}`, newVersion, options);

    this.deploymentCache.set(deploymentKey, {
      modelName,
      blue: targetColor === 'blue' ? newVersion : blueVersion,
      green: targetColor === 'green' ? newVersion : greenVersion,
      active: targetColor,
      state: DEPLOYMENT_STATE.STAGING,
      deployedAt: new Date().toISOString()
    });

    await this.switchTraffic(modelName, targetColor);

    this.deploymentCache.set(deploymentKey, {
      ...this.deploymentCache.get(deploymentKey),
      state: DEPLOYMENT_STATE.ACTIVE
    });

    return {
      success: true,
      message: `Successfully deployed ${modelName} v${newVersion} to ${targetColor} environment`,
      deployment: this.deploymentCache.get(deploymentKey)
    };
  }

  async rollbackModel(modelName) {
    const deploymentKey = `${modelName}-bluegreen`;
    const deployment = this.deploymentCache.get(deploymentKey);
    
    if (!deployment) {
      return { success: false, error: 'No deployment found for this model' };
    }

    const previousColor = deployment.active === 'blue' ? 'green' : 'blue';
    
    await this.switchTraffic(modelName, previousColor);

    this.deploymentCache.set(deploymentKey, {
      ...deployment,
      active: previousColor,
      state: DEPLOYMENT_STATE.ROLLING_BACK
    });

    const oldActiveColor = deployment.active;
    await this.unloadModel(`${modelName}_${oldActiveColor}`);

    this.deploymentCache.set(deploymentKey, {
      ...this.deploymentCache.get(deploymentKey),
      state: DEPLOYMENT_STATE.ACTIVE
    });

    return {
      success: true,
      message: `Successfully rolled back ${modelName} to ${previousColor} environment`,
      deployment: this.deploymentCache.get(deploymentKey)
    };
  }

  async switchTraffic(modelName, targetColor) {
    const trafficKey = `traffic-${modelName}`;
    this.trafficRules.set(trafficKey, {
      modelName,
      activeColor: targetColor,
      mode: TRAFFIC_MODE.BLUE_GREEN,
      updatedAt: new Date().toISOString()
    });
  }

  async deployCanary(modelName, newVersion, canaryPercent = 10, options = {}) {
    const deploymentKey = `${modelName}-canary`;
    
    await this.loadModel(`${modelName}_canary`, newVersion, options);

    this.deploymentCache.set(deploymentKey, {
      modelName,
      stableVersion: this.deploymentCache.get(deploymentKey)?.stableVersion || '1',
      canaryVersion: newVersion,
      canaryPercent,
      state: DEPLOYMENT_STATE.STAGING,
      mode: TRAFFIC_MODE.CANARY,
      deployedAt: new Date().toISOString()
    });

    this.trafficRules.set(`traffic-${modelName}`, {
      modelName,
      mode: TRAFFIC_MODE.CANARY,
      canaryPercent,
      updatedAt: new Date().toISOString()
    });

    return {
      success: true,
      message: `Successfully deployed ${modelName} v${newVersion} as canary with ${canaryPercent}% traffic`,
      deployment: this.deploymentCache.get(deploymentKey)
    };
  }

  async updateCanaryWeight(modelName, canaryPercent) {
    const deploymentKey = `${modelName}-canary`;
    const deployment = this.deploymentCache.get(deploymentKey);
    
    if (!deployment) {
      return { success: false, error: 'No canary deployment found' };
    }

    this.deploymentCache.set(deploymentKey, {
      ...deployment,
      canaryPercent
    });

    this.trafficRules.set(`traffic-${modelName}`, {
      modelName,
      mode: TRAFFIC_MODE.CANARY,
      canaryPercent,
      updatedAt: new Date().toISOString()
    });

    return {
      success: true,
      message: `Updated canary weight to ${canaryPercent}%`,
      deployment: this.deploymentCache.get(deploymentKey)
    };
  }

  async promoteCanary(modelName) {
    const deploymentKey = `${modelName}-canary`;
    const deployment = this.deploymentCache.get(deploymentKey);
    
    if (!deployment) {
      return { success: false, error: 'No canary deployment found' };
    }

    await this.loadModel(modelName, deployment.canaryVersion);

    await this.unloadModel(`${modelName}_canary`);

    this.deploymentCache.set(deploymentKey, {
      ...deployment,
      stableVersion: deployment.canaryVersion,
      canaryVersion: null,
      canaryPercent: 0,
      state: DEPLOYMENT_STATE.ACTIVE,
      mode: null
    });

    this.trafficRules.delete(`traffic-${modelName}`);

    return {
      success: true,
      message: `Successfully promoted canary v${deployment.canaryVersion} to stable`,
      deployment: this.deploymentCache.get(deploymentKey)
    };
  }

  async downloadModelFromMinio(modelName, version) {
    const localPath = path.join('/tmp/models', `${modelName}-${version}`);
    
    if (!fs.existsSync(localPath)) {
      fs.mkdirSync(localPath, { recursive: true });
    }

    const objects = await this.minioClient.listObjectsV2(this.modelRepository, `${modelName}/${version}/`, true);
    
    for await (const obj of objects) {
      const localFilePath = path.join(localPath, obj.name.replace(`${modelName}/${version}/`, ''));
      const dir = path.dirname(localFilePath);
      
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      
      await this.minioClient.fGetObject(this.modelRepository, obj.name, localFilePath);
    }

    return localPath;
  }

  async uploadModelToMinio(modelPath, modelName, version) {
    const files = this.getAllFiles(modelPath);
    
    for (const file of files) {
      const relativePath = path.relative(modelPath, file);
      const minioKey = `${modelName}/${version}/${relativePath}`;
      
      await this.minioClient.fPutObject(this.modelRepository, minioKey, file);
    }

    return { success: true, message: `Model ${modelName} v${version} uploaded successfully` };
  }

  getAllFiles(dirPath, arrayOfFiles = []) {
    const files = fs.readdirSync(dirPath);

    files.forEach(file => {
      const fullPath = path.join(dirPath, file);
      if (fs.statSync(fullPath).isDirectory()) {
        arrayOfFiles = this.getAllFiles(fullPath, arrayOfFiles);
      } else {
        arrayOfFiles.push(fullPath);
      }
    });

    return arrayOfFiles;
  }

  async getDeploymentStatus(modelName) {
    const bluegreenKey = `${modelName}-bluegreen`;
    const canaryKey = `${modelName}-canary`;
    
    const bluegreen = this.deploymentCache.get(bluegreenKey);
    const canary = this.deploymentCache.get(canaryKey);

    return {
      modelName,
      blueGreenDeployment: bluegreen || null,
      canaryDeployment: canary || null,
      trafficRule: this.trafficRules.get(`traffic-${modelName}`) || null
    };
  }

  async getAllDeployments() {
    const deployments = [];
    
    for (const [key, deployment] of this.deploymentCache) {
      const modelName = key.split('-')[0];
      deployments.push({
        modelName,
        ...deployment
      });
    }

    return deployments;
  }

  async healthCheck() {
    try {
      await axios.get(`${this.tritonUrl}/v2/health/ready`);
      return { triton: 'healthy', minio: 'healthy' };
    } catch (error) {
      return { triton: 'unhealthy', minio: 'healthy' };
    }
  }
}

module.exports = { ModelManager, DEPLOYMENT_STATE, TRAFFIC_MODE };