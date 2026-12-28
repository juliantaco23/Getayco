import { DataTypes, literal } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'work_sessions',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      case_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'cases', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      worker_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'workers', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      catalog_item_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'catalog_items', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      unidad: { type: DataTypes.STRING(20), allowNull: false },
      cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      tiene_novedad: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      client_uuid: { type: DataTypes.STRING(64), allowNull: false },
      estado: {
        type: DataTypes.ENUM('borrador', 'enviada'),
        allowNull: false,
        defaultValue: 'borrador',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      edited_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      edited_at: { type: DataTypes.DATE, allowNull: true },
      voided_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      voided_at: { type: DataTypes.DATE, allowNull: true },
    },
    tableOptions,
  );

  await queryInterface.addIndex('work_sessions', ['client_uuid'], {
    unique: true,
    name: 'work_sessions_client_uuid_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('work_sessions');
}
