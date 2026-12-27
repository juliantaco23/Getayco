// models/project_workers.model.js
module.exports = (sequelize, type) => {
  const ProjectWorker = sequelize.define("project_workers", {
    id: {
      type: type.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    project_id: {
      type: type.INTEGER,
      allowNull: false,
      references: {
        model: 'projects',
        key: 'id'
      }
    },
    worker_id: {
      type: type.INTEGER,
      allowNull: false,
      references: {
        model: 'workers',
        key: 'id'
      }
    },
    created_at: {
      type: type.DATE,
      defaultValue: type.NOW
    }
  });

  ProjectWorker.associate = (models) => {
    ProjectWorker.belongsTo(models.Project, { 
      foreignKey: 'project_id' 
    });
    ProjectWorker.belongsTo(models.Worker, { 
      foreignKey: 'worker_id' 
    });
  };

  return ProjectWorker;
};
