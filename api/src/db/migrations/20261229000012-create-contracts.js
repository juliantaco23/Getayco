import { DataTypes } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

const CONTRACTS = [
  {
    id: 1,
    clave: 'obras_civiles_menores',
    nombre: 'Obras civiles menores',
    grupo_busqueda: 'menores',
  },
  {
    id: 2,
    clave: 'obras_civiles_mayores',
    nombre: 'Obras civiles mayores',
    grupo_busqueda: 'obras_civiles_mayores',
  },
  {
    id: 3,
    clave: 'obras_electricas_menores',
    nombre: 'Obras eléctricas menores',
    grupo_busqueda: 'menores',
  },
  {
    id: 4,
    clave: 'cajeros',
    nombre: 'Cajeros',
    grupo_busqueda: 'cajeros',
  },
  {
    id: 5,
    clave: 'levantamiento',
    nombre: 'Levantamiento',
    grupo_busqueda: 'levantamiento',
  },
];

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

  await queryInterface.createTable(
    'contracts',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      clave: { type: DataTypes.STRING(50), allowNull: false },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      grupo_busqueda: { type: DataTypes.STRING(50), allowNull: false },
    },
    tableOptions,
  );

  await queryInterface.addIndex('contracts', ['clave'], {
    unique: true,
    name: 'contracts_clave_unique',
  });
  await queryInterface.addIndex('contracts', ['grupo_busqueda'], {
    name: 'contracts_grupo_busqueda_index',
  });
  await queryInterface.bulkInsert('contracts', CONTRACTS);
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('contracts');
}
