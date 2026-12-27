// models/project.model.js
module.exports = (sequelize, type) => {
  const Project = sequelize.define("projects", {
    id: {
      type: type.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    custom_id: type.STRING,
    name: {
      type: type.STRING,
      allowNull: false,
    },
    client: type.STRING,
    location: type.STRING,
    description: type.TEXT,
    status: {
      type: type.ENUM,
      values: ["active", "completed", "cancelled"],
      defaultValue: "active",
    },
    budget: type.INTEGER,
    contactName: {
      type: type.STRING,
      field: 'contact_name'
    },
    contactPhone: {
      type: type.STRING,
      field: 'contact_phone'
    },
    contactEmail: {
      type: type.STRING,
      field: 'contact_email'
    },
    admin_id: type.INTEGER,
    created_at: type.DATE,
    updated_at: type.DATE,
  }, {
    underscored: true,
    timestamps: true,  
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  Project.associate = (models) => {
    Project.belongsToMany(models.Worker, {
      through: models.ProjectWorker, 
      foreignKey: 'project_id',
      otherKey: 'worker_id',
      as: 'assignedWorkers'
    });
    Project.hasMany(models.ProjectWorker, {
      foreignKey: 'project_id',
      as: 'workerAssignments'
    });
  };

  return Project;
};
