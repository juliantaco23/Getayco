import { DataTypes, literal } from 'sequelize';

export function defineSession(db) {
  return db.define(
    'Session',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      token_hash: { type: DataTypes.CHAR(64), allowNull: false },
      user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      worker_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      expires_at: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'sessions', timestamps: false },
  );
}
