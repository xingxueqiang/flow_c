const rateLimit = require('express-rate-limit');

const createRateLimiter = (options = {}) => {
  const defaults = {
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests',
      message: 'Please try again later'
    }
  };

  return rateLimit({ ...defaults, ...options });
};

const workflowRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: {
    error: 'Too many workflow requests',
    message: 'Workflow API rate limit exceeded'
  }
});

const edgeRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 50,
  message: {
    error: 'Too many edge requests',
    message: 'Edge API rate limit exceeded'
  }
});

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    error: 'Too many authentication attempts',
    message: 'Please try again after 15 minutes'
  }
});

module.exports = {
  createRateLimiter,
  workflowRateLimiter,
  edgeRateLimiter,
  authRateLimiter
};
