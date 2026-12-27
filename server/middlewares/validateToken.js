// middlewares/validateToken.js
const jwt = require('jsonwebtoken')

const validateAdminToken = (req, res, next) => {  
  const token = req.cookies.token;
  
  if (!token) {
    console.log('No se encontró token en las cookies');
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const headerToken = authHeader.substring(7);
      try {
        const verified = jwt.verify(headerToken, process.env.JWT_SECRET);
        req.admin = verified;
        console.log('Token verificado desde headers:', verified);
        return next();
      } catch (headerError) {
        console.error('Error al verificar token de header:', headerError);
      }
    }
    return res.status(401).json({ message: 'No token provided' });
  }

  try {
    const verified = jwt.verify(token, process.env.JWT_SECRET);
    req.admin = verified;
    next();
  } catch (error) {
    console.error('Error al verificar token:', error);
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        message: 'Token expired',
        code: 'TOKEN_EXPIRED'
      });
    }
    res.status(401).json({ message: 'Invalid token' });
  }
}

module.exports = { validateAdminToken }
