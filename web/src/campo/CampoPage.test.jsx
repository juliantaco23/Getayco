import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import {
  apiError,
  callsTo,
  emptyResponse,
  jsonResponse,
  mockApi,
} from '../../test/helpers/apiMock.js';
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_SECONDS,
  MAX_PHOTOS,
  compressImageFile,
} from './media.js';

vi.mock('./media.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    compressImageFile: vi.fn(),
  };
});

const WORKER = { id: 5, nombre: 'Trabajador Ficticio' };
const OTHER_WORKER = { id: 6, nombre: 'Otro Trabajador' };

const ACTIVITY_ONE = {
  id: 101,
  descripcion: 'Actividad ficticia única',
  unidad: 'M²',
};
const ACTIVITY_TWO = {
  id: 102,
  descripcion: 'Segunda actividad ficticia',
  unidad: 'UN',
};

const SINGLE_CASE = {
  id: 50,
  codigo: 'CASO-2026-000050',
  nombre: 'Caso ficticio único',
  lugar: 'Sitio ficticio norte',
  fecha_solicitud: '2026-12-01',
  fecha_limite: '2026-12-11',
  fecha_cierre: null,
  fecha_cierre_gestora: null,
  actividades: [ACTIVITY_ONE],
};

const MULTI_CASE = {
  ...SINGLE_CASE,
  id: 51,
  codigo: 'CASO-2026-000051',
  nombre: 'Caso ficticio múltiple',
  actividades: [ACTIVITY_ONE, ACTIVITY_TWO],
};

let previewCounter = 0;
let mediaCleanup = null;

function stubMediaRecorder({ size = 64 } = {}) {
  const track = { stop: vi.fn() };
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }));
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  mediaCleanup = () => {
    if (descriptor) {
      Object.defineProperty(navigator, 'mediaDevices', descriptor);
    } else {
      delete navigator.mediaDevices;
    }
  };

  class FakeMediaRecorder {
    static isTypeSupported(type) {
      return type === 'audio/webm;codecs=opus' || type === 'audio/webm';
    }

    constructor(stream, options = {}) {
      this.stream = stream;
      this.mimeType = options.mimeType ?? 'audio/webm';
      this.state = 'inactive';
      this.ondataavailable = null;
      this.onstop = null;
      this.onerror = null;
    }

    start() {
      this.state = 'recording';
    }

    stop() {
      if (this.state === 'inactive') {
        return;
      }
      this.state = 'inactive';
      if (size > 0) {
        this.ondataavailable?.({
          data: new Blob([new Uint8Array(size)], { type: 'audio/webm' }),
        });
      }
      this.onstop?.();
    }
  }

  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  return { getUserMedia, track };
}

function setupBackend(options = {}) {
  let nextSessionId = 100;
  let nextFileId = 500;
  const sessions = new Map();
  const sessionsByUuid = new Map();
  const storedFiles = [];
  const state = {
    lostCreate: Boolean(options.loseCreateOnce),
    lostUpload: Boolean(options.loseUploadOnce),
    submitFailures: [...(options.submitFailures ?? [])],
  };
  const backend = {
    sessions,
    storedFiles,
    calls: null,
  };

  const { calls } = mockApi(async ({ url, method, body, formData, options: requestOptions }) => {
    if (method === 'POST' && url === '/api/auth/worker-login') {
      if (options.loginHandler) {
        return options.loginHandler(body, state);
      }
      const worker = options.resolveWorker
        ? options.resolveWorker(body)
        : WORKER;
      return jsonResponse({ worker });
    }

    if (method === 'GET' && url.startsWith('/api/cases?')) {
      backend.casesRequests = (backend.casesRequests ?? 0) + 1;
      if (options.casesHandler) {
        const override = options.casesHandler();
        if (override !== undefined) {
          return override;
        }
      }
      if (options.casesError) {
        return apiError(500, 'INTERNAL_ERROR', options.casesError);
      }
      const cases = options.cases ?? [SINGLE_CASE];
      return jsonResponse({ cases, total: cases.length, limit: 100, offset: 0 });
    }

    if (method === 'POST' && url === '/api/work-sessions') {
      if (options.createHandler) {
        const override = options.createHandler(body, state);
        if (override !== undefined) {
          return override;
        }
      }
      const existing = sessionsByUuid.get(body.client_uuid);
      if (existing) {
        return jsonResponse({ session: existing }, { status: 200 });
      }
      const session = {
        id: nextSessionId,
        ...body,
        estado: 'borrador',
        files: [],
      };
      nextSessionId += 1;
      sessions.set(session.id, session);
      sessionsByUuid.set(session.client_uuid, session);
      if (state.lostCreate) {
        state.lostCreate = false;
        throw new Error('network');
      }
      return jsonResponse({ session }, { status: 201 });
    }

    const fileMatch = url.match(/^\/api\/work-sessions\/(\d+)\/files$/u);
    if (method === 'POST' && fileMatch) {
      const sessionId = Number(fileMatch[1]);
      const session = sessions.get(sessionId);
      if (!session) {
        return apiError(404, 'NOT_FOUND', 'Sesión no encontrada.');
      }
      const key = requestOptions.headers?.['Idempotency-Key'];
      const tipo = formData?.get('tipo');
      const existing = storedFiles.find(
        (entry) => entry.session_id === sessionId && entry.key === key,
      );
      if (existing) {
        return jsonResponse({ file: existing.file }, { status: 200 });
      }
      const file = {
        id: nextFileId,
        tipo,
        mime: tipo === 'foto' ? 'image/jpeg' : 'audio/webm',
        bytes: 10,
        subido: true,
      };
      nextFileId += 1;
      storedFiles.push({ session_id: sessionId, key, file });
      session.files.push(file);
      if (state.lostUpload) {
        state.lostUpload = false;
        throw new Error('network');
      }
      return jsonResponse({ file }, { status: 201 });
    }

    const submitMatch = url.match(/^\/api\/work-sessions\/(\d+)\/submit$/u);
    if (method === 'POST' && submitMatch) {
      const sessionId = Number(submitMatch[1]);
      const session = sessions.get(sessionId);
      if (!session) {
        return apiError(404, 'NOT_FOUND', 'Sesión no encontrada.');
      }
      if (state.submitFailures.length > 0) {
        const failure = state.submitFailures.shift();
        if (failure === 'network') {
          throw new Error('network');
        }
        return apiError(failure.status, failure.code, failure.message);
      }
      session.estado = 'enviada';
      return jsonResponse({ session });
    }

    if (method === 'POST' && url === '/api/auth/logout') {
      return emptyResponse();
    }

    throw new Error(`Petición inesperada: ${method} ${url}`);
  });

  backend.calls = calls;
  return backend;
}

function goToCampo() {
  window.history.pushState({}, '', '/campo');
}

async function renderCampo() {
  render(<App />);
  return screen.findByRole('heading', { name: 'Nombre y PIN' });
}

function fillLogin({ nombre = WORKER.nombre, pin = '1234' } = {}) {
  fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: nombre } });
  fireEvent.change(screen.getByLabelText(/^PIN/), { target: { value: pin } });
}

async function login(options) {
  fillLogin(options);
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
}

function selectCase(caseItem = SINGLE_CASE) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(caseItem.nombre) }));
}

function addPhotoFiles(count = 1, prefix = 'foto') {
  const input = screen.getByLabelText('Seleccionar fotos de galería');
  const files = Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return new File([new Uint8Array([1, 2, 3, number])], `${prefix}-${number}.jpg`, {
      type: 'image/jpeg',
    });
  });
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  fireEvent.change(input);
}

async function recordAudio() {
  fireEvent.click(screen.getByRole('button', { name: 'Grabar audio' }));
  await screen.findByRole('button', { name: 'Detener grabación' });
  fireEvent.click(screen.getByRole('button', { name: 'Detener grabación' }));
}

async function goToSummary({
  caseItem = SINGLE_CASE,
  quantity = '2,5',
  includePhoto = true,
  novelty = false,
} = {}) {
  await login();
  await screen.findByRole('heading', { name: 'Elige el caso' });
  selectCase(caseItem);
  if ((caseItem.actividades ?? []).length > 1) {
    await screen.findByRole('heading', { name: 'Elige la actividad' });
    fireEvent.click(screen.getByLabelText(new RegExp(ACTIVITY_ONE.descripcion)));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  }
  await screen.findByRole('heading', { name: 'Cantidad' });
  fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: quantity } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  await screen.findByRole('heading', { name: 'Fotos' });
  if (includePhoto) {
    addPhotoFiles(1);
    await screen.findByText('1 de 10 fotos');
  }
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  await screen.findByRole('heading', { name: '¿Hubo novedad?' });
  fireEvent.click(screen.getByLabelText(novelty ? 'Sí' : 'No'));
  if (novelty) {
    await recordAudio();
    await screen.findByRole('button', { name: 'Regrabar audio' });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  await screen.findByRole('heading', { name: 'Resumen' });
}

beforeEach(() => {
  previewCounter = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-preview-${++previewCounter}`);
  URL.revokeObjectURL = vi.fn();
  compressImageFile.mockReset();
  compressImageFile.mockImplementation(async (file) => ({
    blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], {
      type: 'image/jpeg',
    }),
    previewUrl: `blob:photo-${file.name}-${++previewCounter}`,
    width: 100,
    height: 100,
  }));
});

afterEach(() => {
  if (mediaCleanup) {
    mediaCleanup();
    mediaCleanup = null;
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('/campo', () => {
  it('valida el ingreso y muestra los errores de la API sin cambiar de pantalla', async () => {
    goToCampo();
    const backend = setupBackend({
      loginHandler: () =>
        apiError(429, 'ACCOUNT_LOCKED', 'La cuenta está bloqueada temporalmente.', {
          headers: { 'Retry-After': '900' },
        }),
    });
    await renderCampo();

    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('El nombre es obligatorio.')).toBeInTheDocument();
    expect(screen.getByText('El PIN debe tener exactamente 4 dígitos.')).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/auth/worker-login')).toHaveLength(0);

    fillLogin({ pin: '12' });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('El PIN debe tener exactamente 4 dígitos.')).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/auth/worker-login')).toHaveLength(0);

    fillLogin({ pin: '1234' });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La cuenta está bloqueada temporalmente. Podrás intentarlo de nuevo en 15 minutos.',
    );
    expect(callsTo(backend.calls, 'POST', '/api/auth/worker-login')[0].body).toEqual({
      nombre: WORKER.nombre,
      pin: '1234',
    });
  });

  it('muestra el error al cargar casos y permite reintentar', async () => {
    goToCampo();
    let fail = true;
    setupBackend({
      casesError: null,
      casesHandler: () => {
        if (fail) {
          fail = false;
          return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar la lista.');
        }
        return jsonResponse({ cases: [SINGLE_CASE], total: 1, limit: 100, offset: 0 });
      },
    });
    await renderCampo();
    await login();

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar los casos' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudo consultar la lista.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(SINGLE_CASE.nombre)).toBeInTheDocument();
  });

  it('completa el flujo de una actividad con foto y audio, envía y muestra la confirmación', async () => {
    stubMediaRecorder();
    goToCampo();
    const backend = setupBackend();
    await renderCampo();
    await login();

    expect(await screen.findByRole('heading', { name: 'Elige el caso' })).toBeInTheDocument();
    expect(backend.casesRequests).toBe(1);
    selectCase();

    expect(await screen.findByRole('heading', { name: 'Cantidad' })).toBeInTheDocument();
    expect(screen.getByText('Unidad: M²')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('La cantidad es obligatoria.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('La cantidad debe ser mayor que cero.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '1,234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(
      await screen.findByText('Ingresa una cantidad mayor que cero con hasta 2 decimales.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '2,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: 'Fotos' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Agrega al menos una foto.')).toBeInTheDocument();

    addPhotoFiles(2);
    expect(await screen.findByText('2 de 10 fotos')).toBeInTheDocument();
    expect(screen.getByAltText('Foto 1')).toBeInTheDocument();
    expect(screen.getByAltText('Foto 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar foto 1' }));
    expect(await screen.findByText('1 de 10 fotos')).toBeInTheDocument();
    expect(screen.queryByAltText('Foto 2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: '¿Hubo novedad?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Indica si hubo novedad.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Sí'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Debes grabar el audio de la novedad.')).toBeInTheDocument();

    await recordAudio();
    expect(await screen.findByRole('button', { name: 'Regrabar audio' })).toBeInTheDocument();
    expect(screen.getByLabelText('Reproducir audio de la novedad')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Regrabar audio' }));
    await screen.findByRole('button', { name: 'Detener grabación' });
    fireEvent.click(screen.getByRole('button', { name: 'Detener grabación' }));
    await screen.findByRole('button', { name: 'Regrabar audio' });
    fireEvent.click(screen.getByRole('button', { name: 'Borrar audio' }));
    expect(await screen.findByRole('button', { name: 'Grabar audio' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Debes grabar el audio de la novedad.')).toBeInTheDocument();
    await recordAudio();
    await screen.findByRole('button', { name: 'Regrabar audio' });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.getAllByText(WORKER.nombre).length).toBeGreaterThan(0);
    expect(screen.getByText(SINGLE_CASE.nombre)).toBeInTheDocument();
    expect(screen.getByText('2,5 M²')).toBeInTheDocument();
    expect(screen.getByText('Sí')).toBeInTheDocument();
    expect(screen.getByLabelText('Audio de la novedad')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));

    expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
    expect(
      screen.getByText('El reporte se registró correctamente. Puedes registrar otro avance cuando quieras.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Tu sesión sigue activa.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a mis casos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nombre y PIN' })).not.toBeInTheDocument();
    expect(backend.sessions.size).toBe(1);
    expect(backend.sessions.get(100).estado).toBe('enviada');
    const createCall = callsTo(backend.calls, 'POST', '/api/work-sessions')[0];
    expect(createCall.body).toMatchObject({
      case_id: SINGLE_CASE.id,
      catalog_item_id: ACTIVITY_ONE.id,
      cantidad: '2.5',
      tiene_novedad: true,
    });
    expect(createCall.body.client_uuid).toMatch(/^[0-9a-f-]{36}$/u);

    const uploadCalls = backend.calls.filter((call) =>
      call.url.includes('/files'),
    );
    expect(uploadCalls).toHaveLength(2);
    expect(uploadCalls.map((call) => call.formData.get('tipo'))).toEqual(['foto', 'audio']);
    for (const uploadCall of uploadCalls) {
      expect(uploadCall.options.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/u);
    }
    expect(
      backend.calls.some((call) => call.method === 'POST' && call.url.endsWith('/submit')),
    ).toBe(true);
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(0);
  });

  it('no omite la actividad cuando el caso tiene varias y permite volver', async () => {
    goToCampo();
    const backend = setupBackend({ cases: [MULTI_CASE] });
    await renderCampo();
    await login();

    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase(MULTI_CASE);
    expect(await screen.findByRole('heading', { name: 'Elige la actividad' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Selecciona una actividad.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(new RegExp(ACTIVITY_TWO.descripcion)));
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(await screen.findByRole('heading', { name: 'Elige el caso' })).toBeInTheDocument();

    selectCase(MULTI_CASE);
    expect(await screen.findByRole('heading', { name: 'Elige la actividad' })).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(ACTIVITY_TWO.descripcion))).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: 'Cantidad' });
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    await screen.findByRole('heading', { name: 'Elige la actividad' });
    expect(backend.sessions.size).toBe(0);
  });

  it(`limita las fotos a ${MAX_PHOTOS} y permite eliminar`, async () => {
    goToCampo();
    setupBackend();
    await renderCampo();
    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: 'Fotos' });

    addPhotoFiles(MAX_PHOTOS + 1, 'máxima');
    expect(await screen.findByText(`${MAX_PHOTOS} de ${MAX_PHOTOS} fotos`)).toBeInTheDocument();
    expect(await screen.findByText(`Solo puedes agregar hasta ${MAX_PHOTOS} fotos.`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tomar foto' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Elegir de la galería' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: `Eliminar foto ${MAX_PHOTOS}` }));
    expect(await screen.findByText(`${MAX_PHOTOS - 1} de ${MAX_PHOTOS} fotos`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tomar foto' })).not.toBeDisabled();
  });

  it('rechaza el audio de más de 5 MB y permite volver a grabar', async () => {
    stubMediaRecorder({ size: MAX_AUDIO_BYTES + 1 });
    goToCampo();
    setupBackend();
    await renderCampo();
    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: 'Fotos' });
    addPhotoFiles(1);
    await screen.findByText('1 de 10 fotos');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: '¿Hubo novedad?' });
    fireEvent.click(screen.getByLabelText('Sí'));

    await recordAudio();
    expect(
      await screen.findByText('El audio no puede superar 5 MB. Intenta con una grabación más corta.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grabar audio' })).toBeInTheDocument();
  });

  it('detiene automáticamente la grabación al llegar a 2 minutos', async () => {
    stubMediaRecorder();
    goToCampo();
    setupBackend();
    await renderCampo();
    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: 'Fotos' });
    addPhotoFiles(1);
    await screen.findByText('1 de 10 fotos');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByRole('heading', { name: '¿Hubo novedad?' });
    fireEvent.click(screen.getByLabelText('Sí'));

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Grabar audio' }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'Detener grabación' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(MAX_AUDIO_SECONDS * 1000);
    });

    expect(
      screen.getByText('La grabación se detuvo al alcanzar el máximo de 2 minutos.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Regrabar audio' })).toBeInTheDocument();
  });

  it('reintenta el envío con los mismos identificadores sin duplicar sesión ni archivos', async () => {
    goToCampo();
    const backend = setupBackend({
      loseCreateOnce: true,
      loseUploadOnce: true,
    });
    await renderCampo();
    await goToSummary();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(await screen.findByText('No pudimos enviar el reporte.')).toBeInTheDocument();
    expect(screen.getByText('Reintentar envío')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.getByText(SINGLE_CASE.nombre)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar envío' }));
    await waitFor(() => {
      expect(backend.calls.filter((call) => call.url.includes('/files'))).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reintentar envío' })).toBeEnabled();
    });
    expect(screen.getByText('No pudimos enviar el reporte.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar envío' }));
    expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(0);

    const createCalls = callsTo(backend.calls, 'POST', '/api/work-sessions');
    expect(createCalls).toHaveLength(3);
    const clientUuids = new Set(createCalls.map((call) => call.body.client_uuid));
    expect(clientUuids.size).toBe(1);
    const uploadCalls = backend.calls.filter((call) => call.url.includes('/files'));
    expect(uploadCalls).toHaveLength(2);
    const uploadKeys = new Set(
      uploadCalls.map((call) => call.options.headers['Idempotency-Key']),
    );
    expect(uploadKeys.size).toBe(1);
    expect(backend.sessions.size).toBe(1);
    expect(backend.storedFiles).toHaveLength(1);
    expect(backend.sessions.get(100).estado).toBe('enviada');
  });

  it('muestra el rechazo definitivo y permite descartar y empezar de nuevo', async () => {
    goToCampo();
    const backend = setupBackend({
      submitFailures: [
        {
          status: 409,
          code: 'CONFLICT',
          message: 'La sesión ya fue enviada.',
        },
      ],
    });
    await renderCampo();
    await goToSummary();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(await screen.findByText('El servidor rechazó el reporte.')).toBeInTheDocument();
    expect(screen.getByText('La sesión ya fue enviada.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Descartar y empezar de nuevo' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Descartar y empezar de nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Elige el caso' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumen' })).not.toBeInTheDocument();
    expect(backend.casesRequests).toBe(2);

    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('');
  });

  it('ante 401 conserva los datos y continúa automáticamente con el mismo trabajador', async () => {
    goToCampo();
    let createAttempts = 0;
    const backend = setupBackend({
      createHandler: () => {
        createAttempts += 1;
        if (createAttempts === 1) {
          return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
        }
        return undefined;
      },
    });
    await renderCampo();
    await goToSummary();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(
      await screen.findByText('Tu sesión venció. Ingresa de nuevo para continuar.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Nombre y PIN' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue(WORKER.nombre);

    fireEvent.change(screen.getByLabelText(/^PIN/), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
    const createCalls = callsTo(backend.calls, 'POST', '/api/work-sessions');
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0].body.client_uuid).toBe(createCalls[1].body.client_uuid);
    expect(backend.sessions.size).toBe(1);
    expect(backend.sessions.get(100).estado).toBe('enviada');
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(0);
  });

  it('ante 401 descarta los datos si ingresa otro trabajador', async () => {
    goToCampo();
    let createAttempts = 0;
    const backend = setupBackend({
      resolveWorker: (body) =>
        body.nombre === OTHER_WORKER.nombre ? OTHER_WORKER : WORKER,
      createHandler: () => {
        createAttempts += 1;
        if (createAttempts === 1) {
          return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
        }
        return undefined;
      },
    });
    await renderCampo();
    await goToSummary();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    await screen.findByText('Tu sesión venció. Ingresa de nuevo para continuar.');
    fireEvent.change(screen.getByLabelText(/^Nombre/), {
      target: { value: OTHER_WORKER.nombre },
    });
    fireEvent.change(screen.getByLabelText(/^PIN/), { target: { value: '5678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByRole('heading', { name: 'Elige el caso' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumen' })).not.toBeInTheDocument();
    expect(screen.getByText(OTHER_WORKER.nombre)).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/work-sessions')).toHaveLength(1);
    expect(backend.sessions.size).toBe(0);
    expect(backend.casesRequests).toBe(2);
  });

  it('avisa antes de recargar o salir cuando hay datos sin enviar', async () => {
    goToCampo();
    setupBackend();
    await renderCampo();

    const emptyEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(emptyEvent);
    expect(emptyEvent.defaultPrevented).toBe(false);

    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });

    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const link = document.createElement('a');
    link.href = '/admin';
    link.textContent = 'Salir';
    document.body.appendChild(link);
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    link.dispatchEvent(clickEvent);
    expect(confirmSpy).toHaveBeenCalledWith(
      'Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?',
    );
    expect(clickEvent.defaultPrevented).toBe(true);
    link.remove();

    window.history.pushState({}, '', '/admin');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(window.location.pathname).toBe('/campo');
    expect(screen.getByRole('heading', { name: 'Cantidad' })).toBeInTheDocument();
  });

  it('permite registrar dos reportes seguidos con identificadores nuevos y sin datos del anterior', async () => {
    goToCampo();
    const backend = setupBackend();
    await renderCampo();
    await goToSummary({ quantity: '2,5', novelty: false });

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();
    expect(backend.sessions.size).toBe(1);
    expect(backend.sessions.get(100).estado).toBe('enviada');

    fireEvent.click(screen.getByRole('button', { name: 'Volver a mis casos' }));
    expect(await screen.findByRole('heading', { name: 'Elige el caso' })).toBeInTheDocument();
    expect(backend.casesRequests).toBe(2);

    selectCase();
    expect(await screen.findByRole('heading', { name: 'Cantidad' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('');
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: 'Fotos' })).toBeInTheDocument();
    expect(screen.getByText('0 de 10 fotos')).toBeInTheDocument();
    addPhotoFiles(1, 'segunda');
    await screen.findByText('1 de 10 fotos');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: '¿Hubo novedad?' })).toBeInTheDocument();
    expect(screen.getByLabelText('Sí')).not.toBeChecked();
    expect(screen.getByLabelText('No')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('No'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.getByText('7 M²')).toBeInTheDocument();
    expect(screen.queryByText('2,5 M²')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    expect(await screen.findByRole('heading', { name: 'Reporte enviado' })).toBeInTheDocument();

    expect(backend.sessions.size).toBe(2);
    expect([...backend.sessions.values()].every((session) => session.estado === 'enviada')).toBe(
      true,
    );
    const createCalls = callsTo(backend.calls, 'POST', '/api/work-sessions');
    expect(createCalls).toHaveLength(2);
    const [firstUuid, secondUuid] = createCalls.map((call) => call.body.client_uuid);
    expect(firstUuid).toMatch(/^[0-9a-f-]{36}$/u);
    expect(secondUuid).toMatch(/^[0-9a-f-]{36}$/u);
    expect(secondUuid).not.toBe(firstUuid);
    expect(createCalls[1].body).toMatchObject({
      case_id: SINGLE_CASE.id,
      catalog_item_id: ACTIVITY_ONE.id,
      cantidad: '7',
      tiene_novedad: false,
    });
    const uploadCalls = backend.calls.filter((call) => call.url.includes('/files'));
    expect(uploadCalls).toHaveLength(2);
    const uploadKeys = uploadCalls.map(
      (call) => call.options.headers['Idempotency-Key'],
    );
    expect(new Set(uploadKeys).size).toBe(2);
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(0);
  });

  it('muestra Salir en el flujo autenticado y cierra la sesión sin datos sin pedir confirmación', async () => {
    goToCampo();
    const backend = setupBackend();
    await renderCampo();
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument();

    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(await screen.findByRole('heading', { name: 'Nombre y PIN' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('');
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(1);
  });

  it('pide confirmación al salir con datos sin enviar y permite cancelar o descartar', async () => {
    goToCampo();
    const backend = setupBackend();
    await renderCampo();
    await login();
    await screen.findByRole('heading', { name: 'Elige el caso' });
    selectCase();
    await screen.findByRole('heading', { name: 'Cantidad' });
    fireEvent.change(screen.getByLabelText(/^Cantidad/), { target: { value: '3' } });

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(confirmSpy).toHaveBeenCalledWith(
      'Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?',
    );
    expect(screen.getByRole('heading', { name: 'Cantidad' })).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(0);

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(await screen.findByRole('heading', { name: 'Nombre y PIN' })).toBeInTheDocument();
    expect(callsTo(backend.calls, 'POST', '/api/auth/logout')).toHaveLength(1);
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('');
  });

  it('deshabilita Salir mientras se envía el reporte', async () => {
    goToCampo();
    let releaseCreate;
    setupBackend({
      createHandler: () =>
        new Promise((resolve) => {
          releaseCreate = () =>
            resolve(apiError(500, 'INTERNAL_ERROR', 'Fallo simulado.'));
        }),
    });
    await renderCampo();
    await goToSummary();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Salir' })).toBeDisabled();
    });

    await act(async () => {
      releaseCreate();
      await Promise.resolve();
    });

    expect(await screen.findByText('No pudimos enviar el reporte.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir' })).not.toBeDisabled();
  });
});
