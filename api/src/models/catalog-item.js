import { DataTypes } from 'sequelize';

export function defineCatalogItem(db) {
  return db.define(
    'CatalogItem',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      contract_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      codigo: { type: DataTypes.STRING(100), allowNull: false },
      categoria: { type: DataTypes.STRING(255), allowNull: false },
      descripcion: { type: DataTypes.TEXT, allowNull: false },
      unidad: { type: DataTypes.STRING(20), allowNull: false },
      precio: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'catalog_items', timestamps: false },
  );
}
