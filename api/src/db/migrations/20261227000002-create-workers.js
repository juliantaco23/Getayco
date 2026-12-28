import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'workers',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      pin_hash: { type: DataTypes.STRING(255), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    tableOptions,
  );

  await queryInterface.addIndex('workers', ['nombre'], {
    unique: true,
    name: 'workers_nombre_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('workers');
}
