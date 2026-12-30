import { DataTypes } from 'sequelize';

async function assertNoLegacyCases(queryInterface) {
  const [[counts]] = await queryInterface.sequelize.query(
    'SELECT COUNT(*) AS cases FROM cases',
  );
  if (Number(counts.cases) > 0) {
    throw new Error(
      'La base contiene casos del modelo anterior. Reinicia la base de desarrollo antes de migrar.',
    );
  }
}

export async function up({ context: queryInterface }) {
  await assertNoLegacyCases(queryInterface);

  await queryInterface.addColumn('cases', 'contract_id', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
  });
  await queryInterface.addConstraint('cases', {
    fields: ['contract_id'],
    type: 'foreign key',
    name: 'cases_contract_id_fkey',
    references: { table: 'contracts', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'CASCADE',
  });
  await queryInterface.addIndex('cases', ['contract_id'], {
    name: 'cases_contract_id_index',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.removeConstraint('cases', 'cases_contract_id_fkey');
  await queryInterface.removeIndex('cases', 'cases_contract_id_index');
  await queryInterface.removeColumn('cases', 'contract_id');
}
