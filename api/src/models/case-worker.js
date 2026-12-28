import { DataTypes } from 'sequelize';

export function defineCaseWorker(db) {
  return db.define(
    'CaseWorker',
    {
      case_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        primaryKey: true,
      },
      worker_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        primaryKey: true,
      },
    },
    { tableName: 'case_workers', timestamps: false },
  );
}
