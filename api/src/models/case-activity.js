import { DataTypes } from 'sequelize';

export function defineCaseActivity(db) {
  return db.define(
    'CaseActivity',
    {
      case_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        primaryKey: true,
      },
      catalog_item_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        primaryKey: true,
      },
    },
    { tableName: 'case_activities', timestamps: false },
  );
}
