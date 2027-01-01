import { DataTypes, literal } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'work_session_corrections',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      work_session_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'work_sessions', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      corrected_by: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      corrected_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      previous_catalog_item_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'catalog_items', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      previous_codigo: { type: DataTypes.STRING(100), allowNull: false },
      previous_descripcion: { type: DataTypes.TEXT, allowNull: false },
      previous_unidad: { type: DataTypes.STRING(20), allowNull: false },
      previous_cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      new_catalog_item_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'catalog_items', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      new_codigo: { type: DataTypes.STRING(100), allowNull: false },
      new_descripcion: { type: DataTypes.TEXT, allowNull: false },
      new_unidad: { type: DataTypes.STRING(20), allowNull: false },
      new_cantidad: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    },
    tableOptions,
  );

  await queryInterface.addIndex('work_session_corrections', ['work_session_id', 'corrected_at'], {
    name: 'work_session_corrections_session_at_index',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('work_session_corrections');
}
