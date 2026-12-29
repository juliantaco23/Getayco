import { DataTypes, literal } from 'sequelize';

export function defineLoginAttempt(db) {
  return db.define(
    'LoginAttempt',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      scope: {
        type: DataTypes.ENUM('user', 'worker', 'ip'),
        allowNull: false,
      },
      identifier: { type: DataTypes.STRING(191), allowNull: false },
      failed_attempts: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      lock_count: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      locked_until: { type: DataTypes.DATE, allowNull: true },
      permanently_locked: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      window_started_at: { type: DataTypes.DATE, allowNull: true },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
    },
    { tableName: 'login_attempts', timestamps: false },
  );
}
