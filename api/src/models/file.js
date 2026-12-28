import { DataTypes } from 'sequelize';

export function defineFile(db) {
  return db.define(
    'File',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      session_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      tipo: { type: DataTypes.ENUM('foto', 'audio'), allowNull: false },
      storage_key: { type: DataTypes.STRING(500), allowNull: false },
      mime: { type: DataTypes.STRING(100), allowNull: false },
      bytes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      subido: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { tableName: 'files', timestamps: false },
  );
}
