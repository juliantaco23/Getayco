import { sequelize } from '../db/sequelize.js';
import { defineUser } from './user.js';
import { defineWorker } from './worker.js';
import { defineSession } from './session.js';
import { defineLoginAttempt } from './login-attempt.js';
import { defineOffice } from './office.js';
import { defineContract } from './contract.js';
import { defineCatalogItem } from './catalog-item.js';
import { defineCase } from './case.js';
import { defineCaseActivity } from './case-activity.js';
import { defineCaseWorker } from './case-worker.js';
import { defineWorkSession } from './work-session.js';
import { defineWorkSessionCorrection } from './work-session-correction.js';
import { defineFile } from './file.js';

export function createModels(db = sequelize) {
  const User = defineUser(db);
  const Worker = defineWorker(db);
  const Session = defineSession(db);
  const LoginAttempt = defineLoginAttempt(db);
  const Office = defineOffice(db);
  const Contract = defineContract(db);
  const CatalogItem = defineCatalogItem(db);
  const Case = defineCase(db);
  const CaseActivity = defineCaseActivity(db);
  const CaseWorker = defineCaseWorker(db);
  const WorkSession = defineWorkSession(db);
  const WorkSessionCorrection = defineWorkSessionCorrection(db);
  const File = defineFile(db);

  User.hasMany(Session, { as: 'auth_sessions', foreignKey: 'user_id' });
  Session.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
  Worker.hasMany(Session, { as: 'auth_sessions', foreignKey: 'worker_id' });
  Session.belongsTo(Worker, { as: 'worker', foreignKey: 'worker_id' });

  Office.hasMany(Case, { as: 'cases', foreignKey: 'office_id' });
  Case.belongsTo(Office, { as: 'office', foreignKey: 'office_id' });

  Contract.hasMany(CatalogItem, { as: 'catalog_items', foreignKey: 'contract_id' });
  CatalogItem.belongsTo(Contract, { as: 'contract', foreignKey: 'contract_id' });
  Contract.hasMany(Case, { as: 'cases', foreignKey: 'contract_id' });
  Case.belongsTo(Contract, { as: 'contract', foreignKey: 'contract_id' });

  User.hasMany(Case, { as: 'created_cases', foreignKey: 'created_by' });
  Case.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });

  Case.belongsToMany(CatalogItem, {
    through: CaseActivity,
    as: 'activities',
    foreignKey: 'case_id',
    otherKey: 'catalog_item_id',
  });
  CatalogItem.belongsToMany(Case, {
    through: CaseActivity,
    as: 'cases',
    foreignKey: 'catalog_item_id',
    otherKey: 'case_id',
  });
  Case.hasMany(CaseActivity, { as: 'case_activities', foreignKey: 'case_id' });
  CaseActivity.belongsTo(Case, { as: 'case', foreignKey: 'case_id' });
  CatalogItem.hasMany(CaseActivity, { as: 'case_activities', foreignKey: 'catalog_item_id' });
  CaseActivity.belongsTo(CatalogItem, { as: 'catalog_item', foreignKey: 'catalog_item_id' });

  Case.belongsToMany(Worker, {
    through: CaseWorker,
    as: 'workers',
    foreignKey: 'case_id',
    otherKey: 'worker_id',
  });
  Worker.belongsToMany(Case, {
    through: CaseWorker,
    as: 'cases',
    foreignKey: 'worker_id',
    otherKey: 'case_id',
  });
  Case.hasMany(CaseWorker, { as: 'case_workers', foreignKey: 'case_id' });
  CaseWorker.belongsTo(Case, { as: 'case', foreignKey: 'case_id' });
  Worker.hasMany(CaseWorker, { as: 'case_workers', foreignKey: 'worker_id' });
  CaseWorker.belongsTo(Worker, { as: 'worker', foreignKey: 'worker_id' });

  Case.hasMany(WorkSession, { as: 'sessions', foreignKey: 'case_id' });
  WorkSession.belongsTo(Case, { as: 'case', foreignKey: 'case_id' });
  Worker.hasMany(WorkSession, { as: 'sessions', foreignKey: 'worker_id' });
  WorkSession.belongsTo(Worker, { as: 'worker', foreignKey: 'worker_id' });
  CatalogItem.hasMany(WorkSession, { as: 'sessions', foreignKey: 'catalog_item_id' });
  WorkSession.belongsTo(CatalogItem, { as: 'catalog_item', foreignKey: 'catalog_item_id' });

  User.hasMany(WorkSession, { as: 'edited_sessions', foreignKey: 'edited_by' });
  WorkSession.belongsTo(User, { as: 'editor', foreignKey: 'edited_by' });
  User.hasMany(WorkSession, { as: 'voided_sessions', foreignKey: 'voided_by' });
  WorkSession.belongsTo(User, { as: 'voider', foreignKey: 'voided_by' });

  WorkSession.hasMany(File, { as: 'files', foreignKey: 'session_id' });
  File.belongsTo(WorkSession, { as: 'session', foreignKey: 'session_id' });

  WorkSession.hasMany(WorkSessionCorrection, {
    as: 'corrections',
    foreignKey: 'work_session_id',
  });
  WorkSessionCorrection.belongsTo(WorkSession, { as: 'session', foreignKey: 'work_session_id' });
  User.hasMany(WorkSessionCorrection, { as: 'session_corrections', foreignKey: 'corrected_by' });
  WorkSessionCorrection.belongsTo(User, { as: 'corrector', foreignKey: 'corrected_by' });

  return {
    User,
    Worker,
    Session,
    LoginAttempt,
    Office,
    Contract,
    CatalogItem,
    Case,
    CaseActivity,
    CaseWorker,
    WorkSession,
    WorkSessionCorrection,
    File,
  };
}

export const models = createModels();

export default models;
