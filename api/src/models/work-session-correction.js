import { DataTypes, literal } from 'sequelize';

export function defineWorkSessionCorrection(db) {
  return db.define(
    'WorkSessionCorrection',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      work_session_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      corrected_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      corrected_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      previous_catalog_item_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      previous_codigo: { type: DataTypes.STRING(100), allowNull: false },
      previous_descripcion: { type: DataTypes.TEXT, allowNull: false },
      previous_unidad: { type: DataTypes.STRING(20), allowNull: false },
      previous_cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      new_catalog_item_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      new_codigo: { type: DataTypes.STRING(100), allowNull: false },
      new_descripcion: { type: DataTypes.TEXT, allowNull: false },
      new_unidad: { type: DataTypes.STRING(20), allowNull: false },
      new_cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    },
    { tableName: 'work_session_corrections', timestamps: false },
  );
}
