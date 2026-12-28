import { DataTypes, literal } from 'sequelize';

export function defineWorkSession(db) {
  return db.define(
    'WorkSession',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      case_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      worker_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      catalog_item_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      unidad: { type: DataTypes.STRING(20), allowNull: false },
      cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      tiene_novedad: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      client_uuid: { type: DataTypes.STRING(64), allowNull: false },
      estado: {
        type: DataTypes.ENUM('borrador', 'enviada'),
        allowNull: false,
        defaultValue: 'borrador',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      edited_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      edited_at: { type: DataTypes.DATE, allowNull: true },
      voided_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      voided_at: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'work_sessions', timestamps: false },
  );
}
