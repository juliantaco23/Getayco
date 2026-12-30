import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { uploadFile } from '../src/modules/files/file.service.js';
import { MAX_AUDIO_BYTES, MAX_PHOTO_BYTES } from '../src/modules/files/file-limits.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker, loginUser, loginWorker } from './helpers/auth.js';
import { clearBusinessTables, createCatalogItem } from './helpers/business.js';

const { Case, CaseActivity, CaseWorker, File, WorkSession } = models;

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x11)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x22),
]);
const WEBM = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(8),
  Buffer.from('webm'),
  Buffer.alloc(64, 0x33),
]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftyp'), Buffer.alloc(64, 0x44)]);

describe('sesiones de trabajo y archivos', () => {
  let app;
  let manager;
  let workerA;
  let workerB;
  let agentA;
  let agentB;
  let managerAgent;
  let itemA;
  let itemOther;
  let caseA;
  let caseB;
  let caseCounter = 0;

  async function createCaseRecord({
    workerId,
    activityIds,
    estado = 'abierto',
    deleted_at = null,
  }) {
    caseCounter += 1;
    const record = await Case.create({
      contract_id: 1,
      codigo: `CASO-PRUEBA-${caseCounter}`,
      nombre: `Caso de prueba ${caseCounter}`,
      lugar: 'Obra de prueba',
      estado,
      deleted_at,
      created_by: manager.id,
    });
    await CaseActivity.bulkCreate(
      activityIds.map((catalogItemId) => ({
        case_id: record.id,
        catalog_item_id: catalogItemId,
      })),
    );
    await CaseWorker.create({ case_id: record.id, worker_id: workerId });
    return record;
  }

  function sessionPayload(overrides = {}) {
    return {
      client_uuid: randomUUID(),
      case_id: caseA.id,
      catalog_item_id: itemA.id,
      cantidad: '2.5',
      tiene_novedad: false,
      ...overrides,
    };
  }

  async function createSession(agent = agentA, overrides = {}) {
    return agent.post('/api/work-sessions').send(sessionPayload(overrides));
  }

  function upload(agent, sessionId, { key = randomUUID(), tipo = 'foto', buffer = JPEG } = {}) {
    return agent
      .post(`/api/work-sessions/${sessionId}/files`)
      .set('Idempotency-Key', key)
      .field('tipo', tipo)
      .attach('archivo', buffer, {
        filename: tipo === 'foto' ? 'foto.jpg' : 'audio.webm',
        contentType: tipo === 'foto' ? 'image/jpeg' : 'audio/webm',
      });
  }

  async function storedFileExists(sessionId, key) {
    try {
      await fs.access(path.join(env.STORAGE_LOCAL_PATH, 'sessions', String(sessionId), key));
      return true;
    } catch {
      return false;
    }
  }

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await clearBusinessTables();
    app = createApp();

    manager = await createUser({ username: 'gerente', rol: 'gerente' });
    workerA = await createWorker({ nombre: 'Trabajador Alfa', pin: '1234' });
    workerB = await createWorker({ nombre: 'Trabajador Beta', pin: '5678' });
    agentA = (await loginWorker(app, 'Trabajador Alfa', '1234')).agent;
    agentB = (await loginWorker(app, 'Trabajador Beta', '5678')).agent;
    managerAgent = (await loginUser(app, 'gerente')).agent;

    itemA = await createCatalogItem({
      codigo: 'A-001',
      descripcion: 'Actividad principal',
      unidad: 'M²',
    });
    itemOther = await createCatalogItem({
      codigo: 'A-002',
      descripcion: 'Otra actividad',
      unidad: 'UN',
    });
    caseA = await createCaseRecord({
      workerId: workerA.id,
      activityIds: [itemA.id],
    });
    caseB = await createCaseRecord({
      workerId: workerB.id,
      activityIds: [itemA.id, itemOther.id],
    });
  });

  afterAll(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await sequelize.close();
  });

  it('crea, sube foto y audio, envía y responde de forma idempotente a los reintentos', async () => {
    const clientUuid = randomUUID();
    const created = await createSession(agentA, {
      client_uuid: clientUuid,
      cantidad: '2,5',
      tiene_novedad: true,
    });
    expect(created.status).toBe(201);
    expect(created.body.session).toMatchObject({
      case_id: caseA.id,
      catalog_item_id: itemA.id,
      unidad: 'M²',
      cantidad: '2.50',
      tiene_novedad: true,
      client_uuid: clientUuid,
      estado: 'borrador',
      files: [],
    });
    expect(created.body.session.created_at).toEqual(expect.any(String));
    expect(JSON.stringify(created.body)).not.toContain('storage_key');
    const sessionId = created.body.session.id;

    const photoKey = randomUUID();
    const photo = await upload(agentA, sessionId, { key: photoKey });
    expect(photo.status).toBe(201);
    expect(photo.body.file).toEqual({
      id: expect.any(Number),
      tipo: 'foto',
      mime: 'image/jpeg',
      bytes: JPEG.length,
      subido: true,
    });
    expect(await storedFileExists(sessionId, photoKey)).toBe(true);

    const retriedPhoto = await upload(agentA, sessionId, { key: photoKey });
    expect(retriedPhoto.status).toBe(200);
    expect(retriedPhoto.body.file.id).toBe(photo.body.file.id);
    expect(await File.count({ where: { session_id: sessionId } })).toBe(1);

    const reusedKey = await upload(agentA, sessionId, {
      key: photoKey,
      tipo: 'audio',
      buffer: WEBM,
    });
    expect(reusedKey.status).toBe(409);

    const audioKey = randomUUID();
    const audio = await upload(agentA, sessionId, {
      key: audioKey,
      tipo: 'audio',
      buffer: WEBM,
    });
    expect(audio.status).toBe(201);
    expect(audio.body.file).toMatchObject({
      tipo: 'audio',
      mime: 'audio/webm',
      bytes: WEBM.length,
      subido: true,
    });

    const submitted = await agentA.post(`/api/work-sessions/${sessionId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.session.estado).toBe('enviada');
    expect(submitted.body.session.files).toHaveLength(2);

    const repeatedSubmit = await agentA.post(`/api/work-sessions/${sessionId}/submit`);
    expect(repeatedSubmit.status).toBe(200);
    expect(repeatedSubmit.body.session.id).toBe(sessionId);
    expect(repeatedSubmit.body.session.estado).toBe('enviada');

    const repeatedCreate = await createSession(agentA, {
      client_uuid: clientUuid,
      cantidad: '2.50',
      tiene_novedad: true,
    });
    expect(repeatedCreate.status).toBe(200);
    expect(repeatedCreate.body.session.id).toBe(sessionId);
    expect(repeatedCreate.body.session.estado).toBe('enviada');
    expect(repeatedCreate.body.session.files).toHaveLength(2);

    expect(await WorkSession.count()).toBe(1);
    expect(await File.count({ where: { session_id: sessionId } })).toBe(2);
    expect((await WorkSession.findByPk(sessionId)).estado).toBe('enviada');
  });

  it('acepta PNG como foto y MP4 como audio', async () => {
    const created = await createSession(agentA, { tiene_novedad: true });
    const sessionId = created.body.session.id;

    const photo = await upload(agentA, sessionId, { buffer: PNG });
    expect(photo.status).toBe(201);
    expect(photo.body.file.mime).toBe('image/png');

    const audio = await upload(agentA, sessionId, { tipo: 'audio', buffer: MP4 });
    expect(audio.status).toBe(201);
    expect(audio.body.file.mime).toBe('audio/mp4');

    const submitted = await agentA.post(`/api/work-sessions/${sessionId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.session.estado).toBe('enviada');
  });

  it('valida los datos de la sesión y el acceso al caso y la actividad', async () => {
    for (const cantidad of ['0', '0.00', '-1', '1.234', 'abc', '', 0, 100000000000]) {
      const response = await createSession(agentA, { cantidad });
      expect(response.status).toBe(400);
      expect(response.body.error.fields.cantidad).toEqual(expect.any(String));
    }

    const extra = await agentA
      .post('/api/work-sessions')
      .send({ ...sessionPayload(), unidad: 'UN' });
    expect(extra.status).toBe(400);

    const missingNovelty = await agentA.post('/api/work-sessions').send({
      client_uuid: randomUUID(),
      case_id: caseA.id,
      catalog_item_id: itemA.id,
      cantidad: '1',
    });
    expect(missingNovelty.status).toBe(400);
    expect(missingNovelty.body.error.fields.tiene_novedad).toEqual(expect.any(String));

    const invalidUuid = await createSession(agentA, { client_uuid: 'no-es-uuid' });
    expect(invalidUuid.status).toBe(400);

    const foreignCase = await createSession(agentA, { case_id: caseB.id });
    expect(foreignCase.status).toBe(404);

    const wrongActivity = await createSession(agentA, { catalog_item_id: itemOther.id });
    expect(wrongActivity.status).toBe(400);
    expect(wrongActivity.body.error.fields.catalog_item_id).toEqual(expect.any(String));

    const closedCase = await createCaseRecord({
      workerId: workerA.id,
      activityIds: [itemA.id],
      estado: 'cerrado',
    });
    const closedResponse = await createSession(agentA, { case_id: closedCase.id });
    expect(closedResponse.status).toBe(404);

    const deletedCase = await createCaseRecord({
      workerId: workerA.id,
      activityIds: [itemA.id],
      deleted_at: new Date(),
    });
    const deletedResponse = await createSession(agentA, { case_id: deletedCase.id });
    expect(deletedResponse.status).toBe(404);

    expect(await WorkSession.count()).toBe(0);
  });

  it('no duplica la sesión si otro trabajador reutiliza el mismo client_uuid', async () => {
    const clientUuid = randomUUID();
    const created = await createSession(agentA, { client_uuid: clientUuid });
    expect(created.status).toBe(201);

    const samePayloadByB = await createSession(agentB, {
      client_uuid: clientUuid,
      case_id: caseB.id,
      catalog_item_id: itemA.id,
    });
    expect(samePayloadByB.status).toBe(409);
    expect(await WorkSession.count()).toBe(1);
    expect((await WorkSession.findOne({ where: { client_uuid: clientUuid } })).worker_id).toBe(
      workerA.id,
    );

    const sameUuidDifferentPayload = await createSession(agentA, {
      client_uuid: clientUuid,
      cantidad: '3',
    });
    expect(sameUuidDifferentPayload.status).toBe(409);
  });

  it('rechaza archivos inválidos por firma, tipo, tamaño y cabeceras', async () => {
    const created = await createSession(agentA, { tiene_novedad: true });
    const sessionId = created.body.session.id;

    const fakeImage = await upload(agentA, sessionId, {
      buffer: Buffer.from('contenido que no es una foto válida'),
    });
    expect(fakeImage.status).toBe(400);
    expect(fakeImage.body.error.fields.archivo).toEqual(expect.any(String));

    const mismatchedAudio = await upload(agentA, sessionId, {
      tipo: 'audio',
      buffer: JPEG,
    });
    expect(mismatchedAudio.status).toBe(400);

    const mismatchedPhoto = await upload(agentA, sessionId, { buffer: WEBM });
    expect(mismatchedPhoto.status).toBe(400);

    const emptyFile = await upload(agentA, sessionId, { buffer: Buffer.alloc(0) });
    expect(emptyFile.status).toBe(400);

    const missingKey = await agentA
      .post(`/api/work-sessions/${sessionId}/files`)
      .field('tipo', 'foto')
      .attach('archivo', JPEG, { filename: 'foto.jpg', contentType: 'image/jpeg' });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.fields.idempotency_key).toEqual(expect.any(String));

    const badKey = await upload(agentA, sessionId, { key: 'no-es-uuid' });
    expect(badKey.status).toBe(400);

    const badType = await upload(agentA, sessionId, { tipo: 'video' });
    expect(badType.status).toBe(400);

    const missingFile = await agentA
      .post(`/api/work-sessions/${sessionId}/files`)
      .set('Idempotency-Key', randomUUID())
      .field('tipo', 'foto');
    expect(missingFile.status).toBe(400);

    const oversizedPhoto = await upload(agentA, sessionId, {
      buffer: Buffer.concat([JPEG, Buffer.alloc(MAX_PHOTO_BYTES)]),
    });
    expect(oversizedPhoto.status).toBe(400);
    expect(oversizedPhoto.body.error.fields.archivo).toEqual(expect.any(String));

    const oversizedAudio = await upload(agentA, sessionId, {
      tipo: 'audio',
      buffer: Buffer.concat([WEBM, Buffer.alloc(MAX_AUDIO_BYTES)]),
    });
    expect(oversizedAudio.status).toBe(400);
    expect(oversizedAudio.body.error.fields.archivo).toEqual(expect.any(String));

    expect(await File.count({ where: { session_id: sessionId } })).toBe(0);
  });

  it('limita a 10 fotos y un audio, y exige coherencia con la novedad', async () => {
    const withoutNovelty = await createSession(agentA, { tiene_novedad: false });
    const noNoveltyId = withoutNovelty.body.session.id;
    const audioNotAllowed = await upload(agentA, noNoveltyId, {
      tipo: 'audio',
      buffer: WEBM,
    });
    expect(audioNotAllowed.status).toBe(400);
    expect(audioNotAllowed.body.error.fields.archivo).toEqual(expect.any(String));

    const withNovelty = await createSession(agentA, { tiene_novedad: true });
    const sessionId = withNovelty.body.session.id;
    for (let index = 0; index < 10; index += 1) {
      const response = await upload(agentA, sessionId);
      expect(response.status).toBe(201);
    }
    const eleventhPhoto = await upload(agentA, sessionId);
    expect(eleventhPhoto.status).toBe(400);
    expect(eleventhPhoto.body.error.fields.archivo).toEqual(expect.any(String));

    const firstAudio = await upload(agentA, sessionId, { tipo: 'audio', buffer: WEBM });
    expect(firstAudio.status).toBe(201);
    const secondAudio = await upload(agentA, sessionId, { tipo: 'audio', buffer: WEBM });
    expect(secondAudio.status).toBe(400);
    expect(secondAudio.body.error.fields.archivo).toEqual(expect.any(String));
  });

  it('solo pasa a enviada cuando los archivos están completos', async () => {
    const plain = await createSession(agentA, { tiene_novedad: false });
    const plainId = plain.body.session.id;

    const noPhotos = await agentA.post(`/api/work-sessions/${plainId}/submit`);
    expect(noPhotos.status).toBe(409);
    expect((await WorkSession.findByPk(plainId)).estado).toBe('borrador');

    const photo = await upload(agentA, plainId);
    expect(photo.status).toBe(201);
    const sentPlain = await agentA.post(`/api/work-sessions/${plainId}/submit`);
    expect(sentPlain.status).toBe(200);
    expect(sentPlain.body.session.estado).toBe('enviada');

    const uploadAfterSent = await upload(agentA, plainId);
    expect(uploadAfterSent.status).toBe(409);

    const withNovelty = await createSession(agentA, { tiene_novedad: true });
    const noveltyId = withNovelty.body.session.id;
    const noAudioPhoto = await upload(agentA, noveltyId);
    expect(noAudioPhoto.status).toBe(201);
    const missingAudio = await agentA.post(`/api/work-sessions/${noveltyId}/submit`);
    expect(missingAudio.status).toBe(409);
    expect((await WorkSession.findByPk(noveltyId)).estado).toBe('borrador');

    const audio = await upload(agentA, noveltyId, { tipo: 'audio', buffer: WEBM });
    expect(audio.status).toBe(201);
    const sentNovelty = await agentA.post(`/api/work-sessions/${noveltyId}/submit`);
    expect(sentNovelty.status).toBe(200);
    expect(sentNovelty.body.session.estado).toBe('enviada');
  });

  it('impide que otros trabajadores o roles administrativos operen sesiones ajenas', async () => {
    const created = await createSession(agentA);
    const sessionId = created.body.session.id;

    const foreignUpload = await upload(agentB, sessionId);
    expect(foreignUpload.status).toBe(404);

    const foreignSubmit = await agentB.post(`/api/work-sessions/${sessionId}/submit`);
    expect(foreignSubmit.status).toBe(404);

    const managerCreate = await createSession(managerAgent, {
      case_id: caseB.id,
      catalog_item_id: itemA.id,
    });
    expect(managerCreate.status).toBe(403);

    const managerUpload = await upload(managerAgent, sessionId);
    expect(managerUpload.status).toBe(403);

    const managerSubmit = await managerAgent.post(`/api/work-sessions/${sessionId}/submit`);
    expect(managerSubmit.status).toBe(403);

    const anonymous = request(app);
    expect((await anonymous.post('/api/work-sessions').send(sessionPayload())).status).toBe(401);
    expect((await anonymous.post(`/api/work-sessions/${sessionId}/files`)).status).toBe(401);
    expect((await anonymous.post(`/api/work-sessions/${sessionId}/submit`)).status).toBe(401);

    expect(await File.count()).toBe(0);
    expect((await WorkSession.findByPk(sessionId)).estado).toBe('borrador');
  });

  it('no deja filas ni archivos consistentes si falla el almacenamiento o la base', async () => {
    const created = await createSession(agentA);
    const sessionId = created.body.session.id;

    const failingStorage = {
      async put() {
        throw new Error('almacenamiento caído');
      },
      async remove() {},
    };
    await expect(
      uploadFile({
        sessionId,
        workerId: workerA.id,
        idempotencyKey: randomUUID(),
        tipo: 'foto',
        buffer: JPEG,
        storage: failingStorage,
      }),
    ).rejects.toThrow('almacenamiento caído');
    expect(await File.count({ where: { session_id: sessionId } })).toBe(0);

    const removedKeys = [];
    const storage = {
      async put() {},
      async remove(key) {
        removedKeys.push(key);
      },
    };
    const createSpy = vi.spyOn(File, 'create').mockRejectedValueOnce(new Error('base caída'));
    try {
      await expect(
        uploadFile({
          sessionId,
          workerId: workerA.id,
          idempotencyKey: randomUUID(),
          tipo: 'foto',
          buffer: JPEG,
          storage,
        }),
      ).rejects.toThrow('base caída');
    } finally {
      createSpy.mockRestore();
    }
    expect(removedKeys).toHaveLength(1);
    expect(await File.count({ where: { session_id: sessionId } })).toBe(0);
  });
});
