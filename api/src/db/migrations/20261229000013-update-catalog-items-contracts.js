import { DataTypes } from 'sequelize';

async function assertNoLegacyData(queryInterface) {
  const [[counts]] = await queryInterface.sequelize.query(
    `SELECT
       (SELECT COUNT(*) FROM catalog_items) AS catalog_items,
       (SELECT COUNT(*) FROM cases) AS cases`,
  );
  if (Number(counts.catalog_items) > 0 || Number(counts.cases) > 0) {
    throw new Error(
      'La base contiene catálogo o casos del modelo anterior. Reinicia la base de desarrollo antes de migrar.',
    );
  }
}

export async function up({ context: queryInterface }) {
  await assertNoLegacyData(queryInterface);

  await queryInterface.removeIndex('catalog_items', 'catalog_items_lista_fila_origen_unique');
  await queryInterface.renameColumn('catalog_items', 'capitulo', 'categoria');
  await queryInterface.renameColumn('catalog_items', 'precio_referencia', 'precio');
  await queryInterface.changeColumn('catalog_items', 'precio', {
    type: DataTypes.DECIMAL(15, 3),
    allowNull: false,
  });

  await queryInterface.addColumn('catalog_items', 'contract_id', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
  });
  await queryInterface.addColumn('catalog_items', 'codigo', {
    type: DataTypes.STRING(100),
    allowNull: false,
  });
  await queryInterface.addConstraint('catalog_items', {
    fields: ['contract_id'],
    type: 'foreign key',
    name: 'catalog_items_contract_id_fkey',
    references: { table: 'contracts', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'CASCADE',
  });

  await queryInterface.removeColumn('catalog_items', 'lista');
  await queryInterface.removeColumn('catalog_items', 'fila_origen');
  await queryInterface.addIndex('catalog_items', ['contract_id', 'codigo'], {
    name: 'catalog_items_contract_codigo_index',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.removeConstraint('catalog_items', 'catalog_items_contract_id_fkey');
  await queryInterface.removeIndex('catalog_items', 'catalog_items_contract_codigo_index');
  await queryInterface.removeColumn('catalog_items', 'codigo');
  await queryInterface.removeColumn('catalog_items', 'contract_id');

  await queryInterface.addColumn('catalog_items', 'lista', {
    type: DataTypes.STRING(50),
    allowNull: true,
  });
  await queryInterface.addColumn('catalog_items', 'fila_origen', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
  });

  await queryInterface.renameColumn('catalog_items', 'categoria', 'capitulo');
  await queryInterface.renameColumn('catalog_items', 'precio', 'precio_referencia');
  await queryInterface.changeColumn('catalog_items', 'precio_referencia', {
    type: DataTypes.DECIMAL(14, 2),
    allowNull: false,
  });
  await queryInterface.addIndex('catalog_items', ['lista', 'fila_origen'], {
    unique: true,
    name: 'catalog_items_lista_fila_origen_unique',
  });
}
