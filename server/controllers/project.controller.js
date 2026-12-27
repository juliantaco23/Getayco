// controllers/project.controller.js
const { Project, Worker, Session } = require('../config/db')
const { errorServer } = require('../helpers/ErrorMessage')

const createProject = async (req, res) => {
  try {
    if (!req.admin || !req.admin.id) {
      return res.status(401).json({ 
        message: 'Unauthorized: Admin information missing',
        debug: { 
          admin: req.admin,
          cookies: req.cookies
        }
      });
    }

    // Asegurar que los datos están en el formato correcto
    const projectData = {
      ...req.body,
      admin_id: req.admin.id
    };

    // Crear el proyecto con los datos completos
    const project = await Project.create(projectData);
    
    return res.status(201).json({ project });
  } catch (error) {
    console.error('Error creating project:', error);
    errorServer(res, error);
  }
}

const getProjectsByAdmin = async (req, res) => {
  try {
    const projects = await Project.findAll({
      where: { admin_id: req.admin.id }
    });
    return res.status(200).json({ projects });
  } catch (error) {
    errorServer(res, error);
  }
}

const getProjectById = async (req, res) => {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id }
    });
    
    if (!project) {
      return res.status(404).json({ message: 'Proyecto no encontrado' });
    }
    
    return res.status(200).json({ project });
  } catch (error) {
    errorServer(res, error);
  }
}

const updateProject = async (req, res) => {
  try {
    // Primero verificar si el proyecto existe
    const existingProject = await Project.findOne({
      where: { id: req.params.id }
    });
    
    if (!existingProject) {
      return res.status(404).json({ message: 'Proyecto no encontrado' });
    }
    
    // Actualizar con todos los campos
    await Project.update(req.body, {
      where: { id: req.params.id }
    });
    
    // Obtener el proyecto actualizado para devolver
    const updatedProject = await Project.findOne({
      where: { id: req.params.id }
    });
    
    return res.status(200).json({ project: updatedProject });
  } catch (error) {
    errorServer(res, error);
  }
}

const deleteProject = async (req, res) => {
  try {
    await Project.destroy({
      where: { id: req.params.id }
    })
    return res.status(204).json()
  } catch (error) {
    errorServer(res, error)
  }
}

const getWorkersByProject = async (req, res) => {
  try {
    const workers = await Worker.findAll({
      where: { project_id: req.params.id }
    })
    return res.status(200).json({ workers })
  } catch (error) {
    errorServer(res, error)
  }
}

const getSessionsByProject = async (req, res) => {
  try {
    const sessions = await Session.findAll({
      where: { project_id: req.params.id }
    })
    return res.status(200).json({ sessions })
  } catch (error) {
    errorServer(res, error)
  }
}

module.exports = {
  createProject,
  getProjectsByAdmin,
  getProjectById,
  updateProject,
  deleteProject,
  getWorkersByProject,
  getSessionsByProject
}

