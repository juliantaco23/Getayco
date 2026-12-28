import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'cases',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      codigo: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(200), allowNull: false },
      lugar: { type: DataTypes.STRING(255), allowNull: false },
      office_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'offices', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      ref_externa: { type: DataTypes.STRING(100), allowNull: true },
      fecha_solicitud: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_limite: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_cierre: { type: DataTypes.DATEONLY, allowNull: true },
      fecha_cierre_gestora: { type: DataTypes.DATEONLY, allowNull: true },
      estado: {
        type: DataTypes.ENUM('abierto', 'cerrado', 'cancelado'),
        allowNull: false,
        defaultValue: 'abierto',
      },
      created_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      deleted_at: { type: DataTypes.DATE, allowNull: true },
    },
    tableOptions,
  );

  await queryInterface.addIndex('cases', ['codigo'], {
    unique: true,
    name: 'cases_codigo_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('cases');
}
