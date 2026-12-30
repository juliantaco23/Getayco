import { DataTypes } from 'sequelize';

export function defineCase(db) {
  return db.define(
    'Case',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      contract_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      codigo: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(200), allowNull: false },
      lugar: { type: DataTypes.STRING(255), allowNull: false },
      office_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      ref_externa: { type: DataTypes.STRING(100), allowNull: true },
      fecha_solicitud: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_limite: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_cierre: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_cierre_gestora: { type: DataTypes.DATEONLY, allowNull: true },
      estado: {
        type: DataTypes.ENUM('abierto', 'cerrado', 'cancelado'),
        allowNull: false,
        defaultValue: 'abierto',
      },
      created_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      deleted_at: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'cases', timestamps: false },
  );
}
