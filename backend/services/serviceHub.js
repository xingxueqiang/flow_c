class ServiceRegistry {
  constructor() {
    this.services = new Map();
    this.schemas = new Map();
    this.versions = new Map();
    this.dependencies = new Map();
    this.healthStatus = new Map();
  }

  registerService(service) {
    if (!service.name || !service.type || !service.endpoint) {
      return { success: false, error: 'Missing required fields: name, type, endpoint' };
    }

    const existingService = this.services.get(service.id);
    if (existingService) {
      return { success: false, error: 'Service already registered' };
    }

    const serviceRecord = {
      ...service,
      registeredAt: new Date().toISOString(),
      lastHeartbeat: new Date().toISOString(),
      status: 'active'
    };

    this.services.set(service.id, serviceRecord);
    this.healthStatus.set(service.id, { status: 'healthy', lastCheck: new Date().toISOString() });

    if (service.schema) {
      this.registerSchema(service.id, service.schema);
    }

    return { success: true, service: serviceRecord };
  }

  unregisterService(serviceId) {
    const service = this.services.get(serviceId);
    if (!service) {
      return { success: false, error: 'Service not found' };
    }

    this.services.delete(serviceId);
    this.schemas.delete(serviceId);
    this.versions.delete(serviceId);
    this.healthStatus.delete(serviceId);
    this.dependencies.delete(serviceId);

    return { success: true, message: 'Service unregistered' };
  }

  getService(serviceId) {
    return this.services.get(serviceId);
  }

  getAllServices() {
    return Array.from(this.services.values());
  }

  discoverServices(type = null) {
    let services = Array.from(this.services.values()).filter(s => s.status === 'active');
    
    if (type) {
      services = services.filter(s => s.type === type);
    }
    
    return services;
  }

  registerSchema(serviceId, schema) {
    this.schemas.set(serviceId, {
      schema,
      registeredAt: new Date().toISOString()
    });
  }

  getSchema(serviceId) {
    return this.schemas.get(serviceId);
  }

  getAllSchemas() {
    return Array.from(this.schemas.entries()).map(([id, schema]) => ({
      serviceId: id,
      ...schema
    }));
  }

  registerVersion(serviceId, version, dependencies = []) {
    this.versions.set(serviceId, {
      version,
      dependencies,
      registeredAt: new Date().toISOString()
    });

    if (dependencies.length > 0) {
      this.dependencies.set(serviceId, dependencies);
    }
  }

  getVersion(serviceId) {
    return this.versions.get(serviceId);
  }

  resolveDependencies(serviceId) {
    const deps = this.dependencies.get(serviceId) || [];
    const resolved = [];

    for (const dep of deps) {
      const service = this.services.get(dep.serviceId);
      if (service && service.status === 'active') {
        resolved.push({
          ...service,
          requiredVersion: dep.version
        });
      }
    }

    return resolved;
  }

  updateHealth(serviceId, status, details = {}) {
    this.healthStatus.set(serviceId, {
      status,
      lastCheck: new Date().toISOString(),
      details
    });

    const service = this.services.get(serviceId);
    if (service) {
      service.status = status === 'healthy' ? 'active' : 'unhealthy';
      this.services.set(serviceId, service);
    }
  }

  getServiceHealth() {
    const health = [];
    
    this.services.forEach((service, id) => {
      const healthRecord = this.healthStatus.get(id) || { status: 'unknown' };
      health.push({
        serviceId: id,
        name: service.name,
        type: service.type,
        status: service.status,
        healthStatus: healthRecord.status,
        lastHeartbeat: service.lastHeartbeat,
        lastCheck: healthRecord.lastCheck
      });
    });

    return health;
  }

  updateHeartbeat(serviceId) {
    const service = this.services.get(serviceId);
    if (service) {
      service.lastHeartbeat = new Date().toISOString();
      this.services.set(serviceId, service);
      this.updateHealth(serviceId, 'healthy');
      return { success: true };
    }
    return { success: false, error: 'Service not found' };
  }

  findServiceByName(name, version = null) {
    let services = Array.from(this.services.values()).filter(
      s => s.name === name && s.status === 'active'
    );

    if (version) {
      services = services.filter(s => {
        const ver = this.versions.get(s.id);
        return ver && ver.version === version;
      });
    }

    return services.length > 0 ? services[0] : null;
  }

  getServiceTypes() {
    const types = new Set();
    this.services.forEach(service => types.add(service.type));
    return Array.from(types);
  }

  getServiceCountByType() {
    const counts = {};
    this.services.forEach(service => {
      if (!counts[service.type]) {
        counts[service.type] = 0;
      }
      counts[service.type]++;
    });
    return counts;
  }
}

module.exports = ServiceRegistry;
