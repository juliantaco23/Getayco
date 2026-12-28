import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'offices',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      codigo: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      ciudad: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
    },
    tableOptions,
  );

  await queryInterface.addIndex('offices', ['codigo', 'nombre', 'ciudad'], {
    unique: true,
    name: 'offices_codigo_nombre_ciudad_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('offices');
}
