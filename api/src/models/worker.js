import { DataTypes } from 'sequelize';

export function defineWorker(db) {
  return db.define(
    'Worker',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      pin_hash: { type: DataTypes.STRING(255), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'workers', timestamps: false },
  );
}
