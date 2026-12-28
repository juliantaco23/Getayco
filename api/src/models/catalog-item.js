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
      lista: { type: DataTypes.STRING(50), allowNull: true },
      fila_origen: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      capitulo: { type: DataTypes.STRING(255), allowNull: false },
      descripcion: { type: DataTypes.TEXT, allowNull: false },
      unidad: { type: DataTypes.STRING(20), allowNull: false },
      precio_referencia: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'catalog_items', timestamps: false },
  );
}
