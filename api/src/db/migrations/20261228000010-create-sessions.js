import { DataTypes, literal } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'sessions',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      token_hash: { type: DataTypes.CHAR(64), allowNull: false },
      user_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      worker_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'workers', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
      expires_at: { type: DataTypes.DATE, allowNull: false },
    },
    tableOptions,
  );

  await queryInterface.addIndex('sessions', ['token_hash'], {
    unique: true,
    name: 'sessions_token_hash_unique',
  });
  await queryInterface.addIndex('sessions', ['user_id'], { name: 'sessions_user_id_index' });
  await queryInterface.addIndex('sessions', ['worker_id'], { name: 'sessions_worker_id_index' });
  await queryInterface.addIndex('sessions', ['expires_at'], { name: 'sessions_expires_at_index' });

  await queryInterface.sequelize.query(
    `ALTER TABLE sessions
     ADD CONSTRAINT sessions_single_principal
     CHECK (
       (user_id IS NOT NULL AND worker_id IS NULL)
       OR (user_id IS NULL AND worker_id IS NOT NULL)
     )`,
  );
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('sessions');
}
