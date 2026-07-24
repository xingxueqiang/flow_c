const winston = require('winston');

const auditLogger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: 'audit.log', level: 'info' }),
    new winston.transports.Console({ 
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ) 
    })
  ]
});

const auditMiddleware = (req, res, next) => {
  const startTime = Date.now();
  
  const auditData = {
    timestamp: new Date().toISOString(),
    userId: req.user?.userId || 'anonymous',
    tenantId: req.user?.tenantId || 'unknown',
    method: req.method,
    path: req.path,
    query: req.query,
    body: sanitizeBody(req.body),
    ip: req.ip || req.connection?.remoteAddress,
    userAgent: req.get('User-Agent')
  };

  res.on('finish', () => {
    auditData.statusCode = res.statusCode;
    auditData.responseTime = Date.now() - startTime;
    
    if (res.statusCode >= 400) {
      auditLogger.warn('Request completed with error', auditData);
    } else {
      auditLogger.info('Request completed', auditData);
    }
  });

  next();
};

const sanitizeBody = (body) => {
  if (!body) return null;
  
  const sensitiveFields = ['password', 'token', 'secret', 'apiKey'];
  const sanitized = { ...body };
  
  sensitiveFields.forEach(field => {
    if (sanitized[field]) {
      sanitized[field] = '***';
    }
    if (typeof sanitized === 'object') {
      Object.keys(sanitized).forEach(key => {
        if (typeof sanitized[key] === 'object') {
          sanitized[key] = sanitizeBody(sanitized[key]);
        }
      });
    }
  });
  
  return sanitized;
};

const logWorkflowPublish = (workflowId, userId, tenantId, format) => {
  auditLogger.info('Workflow published', {
    workflowId,
    userId,
    tenantId,
    format,
    timestamp: new Date().toISOString()
  });
};

const logEdgeRuleDeploy = (ruleId, nodeIds, userId) => {
  auditLogger.info('Edge rule deployed', {
    ruleId,
    nodeIds,
    userId,
    timestamp: new Date().toISOString()
  });
};

module.exports = {
  auditMiddleware,
  logWorkflowPublish,
  logEdgeRuleDeploy,
  auditLogger
};
