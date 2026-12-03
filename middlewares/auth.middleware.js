const jwt = require('jsonwebtoken');
const User = require('../models/User.model');
const protect = async (req, res, next) => {
 
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token' });
  }

  const token = authHeader.split(' ')[1];
  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } 

  catch (error) {
    return res.status(401).json({ success: false, message: 'Not authorized, invalid or expired token' });
  }

  try {
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ success: false, message: 'User no longer exists' });
    }

    req.user = user; 
    next();          
  } 
  
  catch (error) {
    next(error);     
  }
};

const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Admins only' });
  }
  next();
};

module.exports = { protect, adminOnly };