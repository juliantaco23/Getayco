// models/worker.model.js
module.exports = (sequelize, type) => {
  const Worker = sequelize.define("workers", {
    id: {
      type: type.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: type.STRING,
      allowNull: false
    },
    role: {
      type: type.STRING,
      allowNull: false
    },
    phone: {
      type: type.STRING,
      allowNull: false
    },
    email: {
      type: type.STRING
    },
    status: {
      type: type.ENUM('Activo', 'Inactivo'),
      defaultValue: 'Activo'
    },
    documentType: {
      type: type.STRING,
      allowNull: false
    },
    documentNumber: {
      type: type.STRING,
      allowNull: false,
      unique: true
    },
    created_at: {
      type: type.DATE,
      defaultValue: type.NOW
    },
    updated_at: {
      type: type.DATE,
      defaultValue: type.NOW
    }
  });

  Worker.associate = (models) => {
    Worker.belongsToMany(models.Project, {
      through: models.ProjectWorker, 
      foreignKey: 'worker_id',
      otherKey: 'project_id',
      as: 'projects'
    });
    Worker.hasMany(models.Session, {
      foreignKey: 'worker_id'
    });
  };

  return Worker;
};
