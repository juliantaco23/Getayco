import { DataTypes } from 'sequelize';

export function defineOffice(db) {
  return db.define(
    'Office',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      codigo: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      ciudad: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
    },
    { tableName: 'offices', timestamps: false },
  );
}
