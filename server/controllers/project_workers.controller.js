const { Project, Worker, ProjectWorker } = require('../config/db');
const { errorServer } = require('../helpers/ErrorMessage');

const getAllAssignments = async (req, res) => {
  try {
    const assignments = await ProjectWorker.findAll({
      include: [
        { model: Project, attributes: ['name'] },
        { model: Worker, attributes: ['name'] }
      ]
    });
    return res.status(200).json({ assignments });
  } catch (error) {
    errorServer(res, error);
  }
};

const createAssignment = async (req, res) => {
  const { project_id, worker_id } = req.body;
  try {
    // Check if assignment already exists
    const existing = await ProjectWorker.findOne({
      where: { project_id, worker_id }
    });

    if (existing) {
      return res.status(400).json({ message: 'Assignment already exists' });
    }

    const assignment = await ProjectWorker.create({
      project_id,
      worker_id
    });

    return res.status(201).json({ assignment });
  } catch (error) {
    errorServer(res, error);
  }
};

const deleteAssignment = async (req, res) => {
  const { id } = req.params;
  try {
    await ProjectWorker.destroy({ where: { id } });
    return res.status(204).send();
  } catch (error) {
    errorServer(res, error);
  }
};

const getProjectWorkers = async (req, res) => {
  const { projectId } = req.params;
  try {
    const assignments = await ProjectWorker.findAll({
      where: { project_id: projectId },
      include: [{ model: Worker, attributes: ['id', 'name', 'role'] }]
    });
    return res.status(200).json({ assignments });
  } catch (error) {
    errorServer(res, error);
  }
};

const getWorkerProjects = async (req, res) => {
  const { workerId } = req.params;
  try {
    console.log("Fetching projects for worker ID:", workerId);
    const assignments = await ProjectWorker.findAll({
      where: { worker_id: workerId },
      include: [{ model: Project, attributes: ['id', 'name', 'client', 'location', 'status'] }]
    });
    return res.status(200).json({ assignments });
  } catch (error) {
    errorServer(res, error);
  }
};

module.exports = {
  getAllAssignments,
  createAssignment,
  deleteAssignment,
  getProjectWorkers,
  getWorkerProjects
};