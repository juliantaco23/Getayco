import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'files',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      session_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'work_sessions', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      tipo: { type: DataTypes.ENUM('foto', 'audio'), allowNull: false },
      storage_key: { type: DataTypes.STRING(500), allowNull: false },
      mime: { type: DataTypes.STRING(100), allowNull: false },
      bytes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      subido: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    tableOptions,
  );
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('files');
}
