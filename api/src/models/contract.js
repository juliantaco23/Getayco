import { DataTypes } from 'sequelize';

export function defineContract(db) {
  return db.define(
    'Contract',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      clave: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      grupo_busqueda: { type: DataTypes.STRING(50), allowNull: false },
    },
    { tableName: 'contracts', timestamps: false },
  );
}
