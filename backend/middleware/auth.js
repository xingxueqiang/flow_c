const jwt = require('jsonwebtoken');

const SECRET_KEY = process.env.JWT_SECRET || 'flow-c-secret-key';

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }

  const token = authHeader.split(' ')[1];
  
  try {
    const decoded = jwt.verify(token, SECRET_KEY);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

const generateToken = (userId, tenantId, roles) => {
  return jwt.sign(
    { userId, tenantId, roles },
    SECRET_KEY,
    { expiresIn: '24h' }
  );
};

const authorize = (requiredRoles) => {
  return (req, res, next) => {
    const userRoles = req.user?.roles || [];
    
    const hasRole = requiredRoles.some(role => userRoles.includes(role));
    if (!hasRole) {
      return res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
    }
    next();
  };
};

module.exports = {
  authenticate,
  generateToken,
  authorize
};
