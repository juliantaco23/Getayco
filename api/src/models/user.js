import { DataTypes } from 'sequelize';

export function defineUser(db) {
  return db.define(
    'User',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      username: { type: DataTypes.STRING(100), allowNull: false },
      password_hash: { type: DataTypes.STRING(255), allowNull: false },
      rol: { type: DataTypes.ENUM('admin', 'gerente'), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'users', timestamps: false },
  );
}
