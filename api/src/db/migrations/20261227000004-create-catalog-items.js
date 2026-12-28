import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'catalog_items',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      lista: { type: DataTypes.STRING(50), allowNull: true },
      fila_origen: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      capitulo: { type: DataTypes.STRING(255), allowNull: false },
      descripcion: { type: DataTypes.TEXT, allowNull: false },
      unidad: { type: DataTypes.STRING(20), allowNull: false },
      precio_referencia: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    tableOptions,
  );

  await queryInterface.addIndex('catalog_items', ['lista', 'fila_origen'], {
    unique: true,
    name: 'catalog_items_lista_fila_origen_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('catalog_items');
}
