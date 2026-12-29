import { DataTypes, literal } from 'sequelize';

const tableOptions = {
  engine: 'InnoDB',
  charset: 'utf8mb4',
  collate: 'utf8mb4_0900_ai_ci',
};

export async function up({ context: queryInterface }) {
  await queryInterface.createTable(
    'login_attempts',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      scope: {
        type: DataTypes.ENUM('user', 'worker', 'ip'),
        allowNull: false,
      },
      identifier: { type: DataTypes.STRING(191), allowNull: false },
      failed_attempts: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      lock_count: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      locked_until: { type: DataTypes.DATE, allowNull: true },
      permanently_locked: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      window_started_at: { type: DataTypes.DATE, allowNull: true },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: literal('CURRENT_TIMESTAMP'),
      },
    },
    tableOptions,
  );

  await queryInterface.addIndex('login_attempts', ['scope', 'identifier'], {
    unique: true,
    name: 'login_attempts_scope_identifier_unique',
  });
}

export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('login_attempts');
}
