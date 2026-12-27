const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const dotenv = require('dotenv');
const app = express();

// Configuración de variables de entorno
dotenv.config();
const port = process.env.PORT || 8080;

// Configuración de CORS
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000', // Your frontend URL
  credentials: true, // Important for cookies
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(cookieParser());
app.use(express.json());

// Importar rutas
const adminRoutes = require('./routes/admin.routes');
const fileRoutes = require('./routes/file.routes');
const projectRoutes = require('./routes/project.routes');
const serviceRoutes = require('./routes/service.routes');
const sessionRoutes = require('./routes/session.routes');
const workerRoutes = require('./routes/worker.routes');
const projectWorkersRoutes = require('./routes/project_workers.routes');

// Usar rutas con prefijo /api
app.use('/api/admin', adminRoutes);
app.use('/api/file', fileRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/service', serviceRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/workers', workerRoutes);
app.use('/api/project-workers', projectWorkersRoutes);

// Iniciar el servidor
app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});

module.exports = app;