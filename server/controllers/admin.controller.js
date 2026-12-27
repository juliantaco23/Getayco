// controllers/admin.controller.js
const { Admin } = require('../config/db')
const { errorServer } = require('../helpers/ErrorMessage')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')

const createAdmin = async (req, res) => {
  const { username, password, adminPassword } = req.body;
  if (adminPassword !== process.env.ADMIN_PASSWORD) {
    return res.status(400).json({ message: 'Invalid admin password' });
  }

  try {
    const salt = bcrypt.genSaltSync();
    const hashedPassword = bcrypt.hashSync(password, salt);
    const admin = await Admin.create({
      username,
      password: hashedPassword
    });
    delete admin.dataValues.password;
    return res.status(201).json({ admin });
  } catch (error) {
    errorServer(res, error);
  }
};

const loginAdmin = async (req, res) => {
  const { username, password } = req.body;
  try {
    const admin = await Admin.findOne({ where: { username } });
    if (!admin) return res.status(400).json({ message: 'Invalid credentials' });
    
    const validPassword = bcrypt.compareSync(password, admin.password);
    if (!validPassword) return res.status(400).json({ message: 'Wrong password' });
    
    // Access token (8h)
    const token = jwt.sign(
      { id: admin.id }, 
      process.env.JWT_SECRET, 
      { expiresIn: '8h' }
    );
    
    // Refresh token (7 días)
    const refreshToken = jwt.sign(
      { id: admin.id }, 
      process.env.JWT_REFRESH_SECRET, 
      { expiresIn: '7d' }
    );
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    // Configuración de cookies
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 8 * 60 * 60 * 1000, // 8 horas
      domain: process.env.NODE_ENV === 'production' ? 'yourproductiondomain.com' : 'localhost'
    });
    
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
      domain: process.env.NODE_ENV === 'production' ? 'yourproductiondomain.com' : 'localhost'
    });
    
    // Solo enviamos datos del usuario, no el token
    const userData = { 
      id: admin.id,
      username: admin.username 
    };
    
    return res.status(200).json({ user: userData });
  } catch (error) {
    errorServer(res, error);
  }
};

// Nuevo endpoint para refresh token
const refreshAccessToken = async (req, res) => {
  const refreshToken = req.cookies.refreshToken;
  
  if (!refreshToken) {
    return res.status(401).json({ message: 'Refresh token not found' });
  }

  try {
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const newToken = jwt.sign(
      { id: decoded.id }, 
      process.env.JWT_SECRET, 
      { expiresIn: '8h' }
    );

    res.cookie('token', newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 8 * 60 * 60 * 1000
    });

    res.status(200).json({ message: 'Token refreshed successfully' });
  } catch (error) {
    res.status(401).json({ message: 'Invalid refresh token' });
  }
};


const checkAuth = async (req, res) => {
  try {
    const admin = await Admin.findByPk(req.admin.id, {
      attributes: { exclude: ['password'] }
    });
    if (!admin) {
      return res.status(404).json({ message: 'Admin not found' });
    }
    res.json({ user: admin });
  } catch (error) {
    errorServer(res, error);
  }
};

const logout = async (req, res) => {
  try {
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      domain: process.env.NODE_ENV === 'production' ? 'yourproductiondomain.com' : 'localhost'
    });
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      domain: process.env.NODE_ENV === 'production' ? 'yourproductiondomain.com' : 'localhost'
    });
    res.status(200).json({ message: 'Logged out successfully' });
  } catch (error) {
    errorServer(res, error);
  }
};
module.exports = {
  createAdmin,
  loginAdmin,
  refreshAccessToken,
  checkAuth,
  logout
}