import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  apiError,
  callsTo,
  jsonResponse,
  mockApi,
} from '../test/helpers/apiMock.js';
import {
  ACTIVITY_A,
  ACTIVITY_B,
  makeCase,
} from '../test/helpers/fixtures.js';

const exportMocks = vi.hoisted(() => ({ toPng: vi.fn(), toJpeg: vi.fn() }));

vi.mock('html-to-image', () => ({
  toPng: exportMocks.toPng,
  toJpeg: exportMocks.toJpeg,
}));

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };
const DETAIL = makeCase({ actividades: [ACTIVITY_A, ACTIVITY_B] });

function makeSession(overrides = {}) {
  return {
    id: 1,
    case_id: 50,
    created_at: '2027-01-01T04:30:00.000Z',
    trabajador: { id: 10, nombre: 'Trabajador Uno' },
    actividad: {
      id: ACTIVITY_A.id,
      codigo: ACTIVITY_A.codigo,
      descripcion: ACTIVITY_A.descripcion,
    },
    unidad: ACTIVITY_A.unidad,
    cantidad: '5.25',
    tiene_novedad: true,
    estado: 'enviada',
    anulada: false,
    anulada_por: null,
    anulada_at: null,
    correcciones: [],
    archivos: [],
    ...overrides,
  };
}

function makeTotals(overrides = {}) {
  return [
    {
      catalog_item_id: ACTIVITY_A.id,
      codigo: ACTIVITY_A.codigo,
      descripcion: ACTIVITY_A.descripcion,
      unidad: ACTIVITY_A.unidad,
      cantidad: '5.25',
      ...overrides,
    },
  ];
}

function baseHandler(sessions, totals) {
  return ({ url, method }) => {
    if (method === 'GET' && url === '/api/auth/me') {
      return jsonResponse({ user: ADMIN });
    }
    if (method === 'GET' && url === '/api/cases/50') {
      return jsonResponse({ case: DETAIL });
    }
    if (method === 'GET' && url === '/api/cases/50/sessions') {
      return jsonResponse({ sessions, totals });
    }
    throw new Error(`Petición inesperada: ${method} ${url}`);
  };
}

let downloads = [];
let clickSpy;

beforeEach(() => {
  downloads = [];
  exportMocks.toPng.mockReset().mockResolvedValue('data:image/png;base64,WEVT');
  exportMocks.toJpeg.mockReset().mockResolvedValue('data:image/jpeg;base64,SlBH');
  clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function click() {
      downloads.push({
        download: this.download,
        href: this.getAttribute('href'),
      });
    });
});

afterEach(() => {
  clickSpy.mockRestore();
  vi.unstubAllGlobals();
});

describe('Sesiones y documento en el detalle del caso', () => {
  it('muestra sesiones enviadas, archivos, correcciones, totales y fechas de Bogotá', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    const sent = makeSession({
      id: 1,
      archivos: [
        { id: 7, tipo: 'foto', mime: 'image/jpeg', bytes: 1000 },
        { id: 8, tipo: 'audio', mime: 'audio/webm', bytes: 2000 },
      ],
      correcciones: [
        {
          id: 3,
          corregida_por: { id: 2, username: 'gerente' },
          corregida_at: '2027-01-01T05:00:00.000Z',
          anterior: {
            catalog_item_id: ACTIVITY_A.id,
            codigo: ACTIVITY_A.codigo,
            descripcion: ACTIVITY_A.descripcion,
            unidad: ACTIVITY_A.unidad,
            cantidad: '2.50',
          },
          nueva: {
            catalog_item_id: ACTIVITY_A.id,
            codigo: ACTIVITY_A.codigo,
            descripcion: ACTIVITY_A.descripcion,
            unidad: ACTIVITY_A.unidad,
            cantidad: '5.25',
          },
        },
      ],
    });
    const voided = makeSession({
      id: 2,
      cantidad: '99.00',
      anulada: true,
      anulada_por: { id: 1, username: 'admin' },
      anulada_at: '2027-01-01T05:00:00.000Z',
      actividad: {
        id: 999,
        codigo: '9.99',
        descripcion: 'Actividad anulada única',
      },
      unidad: 'UN',
    });
    mockApi(baseHandler([sent, voided], makeTotals()));

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Sesiones enviadas (2)' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('31/12/2026 23:30').length).toBeGreaterThan(0);
    expect(screen.getAllByText('01/01/2027 00:00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Trabajador Uno').length).toBeGreaterThan(0);
    expect(screen.getByText(/Actividad anulada única/)).toBeInTheDocument();
    expect(screen.getByText('Anulada')).toBeInTheDocument();
    expect(screen.getByText(/Anulada por admin el 01\/01\/2027 00:00/)).toBeInTheDocument();
    expect(screen.getByText('Historial de correcciones')).toBeInTheDocument();
    expect(screen.getAllByText(/gerente/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Actividad ficticia A \(1\.01\) · 2,50 M² → Actividad ficticia A/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('5,25').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Totales por actividad y unidad').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Actividad ficticia A').length).toBeGreaterThan(0);

    const photo = screen.getByAltText('Foto 7 de la sesión');
    expect(photo).toHaveAttribute(
      'src',
      '/api/cases/50/sessions/1/files/7/content',
    );
    expect(screen.getByLabelText('Audio 8 de la sesión')).toHaveAttribute(
      'src',
      '/api/cases/50/sessions/1/files/8/content',
    );

    const template = document.querySelector('[data-case-document]');
    expect(template).not.toBeNull();
    expect(template.textContent).toContain('Trabajador Uno');
    expect(template.textContent).toContain('Actividad ficticia A');
    expect(template.textContent).toContain('31/12/2026');
    expect(template.textContent).not.toContain('Actividad anulada única');
    expect(template.textContent).not.toContain('$');
    expect(template.textContent).not.toContain('1.250');
  });

  it('valida y guarda una corrección de actividad y cantidad', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    let corrected = false;
    const initial = makeSession({ cantidad: '2.50', tiene_novedad: false });
    const updated = makeSession({
      cantidad: '3.75',
      unidad: ACTIVITY_B.unidad,
      actividad: {
        id: ACTIVITY_B.id,
        codigo: ACTIVITY_B.codigo,
        descripcion: ACTIVITY_B.descripcion,
      },
      tiene_novedad: false,
    });
    const { calls } = mockApi(({ url, method, body }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: DETAIL });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({
          sessions: [corrected ? updated : initial],
          totals: makeTotals({
            catalog_item_id: corrected ? ACTIVITY_B.id : ACTIVITY_A.id,
            codigo: corrected ? ACTIVITY_B.codigo : ACTIVITY_A.codigo,
            descripcion: corrected ? ACTIVITY_B.descripcion : ACTIVITY_A.descripcion,
            unidad: corrected ? ACTIVITY_B.unidad : ACTIVITY_A.unidad,
            cantidad: corrected ? '3.75' : '2.50',
          }),
        });
      }
      if (method === 'PATCH' && url === '/api/cases/50/sessions/1') {
        corrected = true;
        return jsonResponse({ session: updated });
      }
      throw new Error(`Petición inesperada: ${method} ${url} ${JSON.stringify(body)}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Sesiones enviadas (1)' });

    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Corregir sesión' });
    const quantityInput = within(dialog).getByLabelText(/Cantidad/);
    expect(quantityInput).toHaveValue('2.50');

    fireEvent.change(quantityInput, { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar corrección' }));
    expect(within(dialog).getByText('La cantidad es obligatoria.')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/cases/50/sessions/1')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText(/Actividad/), {
      target: { value: String(ACTIVITY_B.id) },
    });
    fireEvent.change(quantityInput, { target: { value: '3,75' } });
    expect(within(dialog).getByText('Unidad de la actividad: UN')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar corrección' }));

    await waitFor(() => {
      expect(callsTo(calls, 'PATCH', '/api/cases/50/sessions/1')).toHaveLength(1);
    });
    expect(callsTo(calls, 'PATCH', '/api/cases/50/sessions/1')[0].body).toEqual({
      catalog_item_id: ACTIVITY_B.id,
      cantidad: '3.75',
    });
    expect(await screen.findByText('Sesión corregida.')).toBeInTheDocument();
    await waitFor(() => {
      expect(callsTo(calls, 'GET', '/api/cases/50/sessions')).toHaveLength(2);
    });
    const sessionsSection = screen
      .getByRole('heading', { name: 'Sesiones enviadas (1)' })
      .closest('section');
    expect(within(sessionsSection).getAllByText(/Actividad ficticia B/).length).toBeGreaterThan(0);
    expect(within(sessionsSection).getAllByText('3,75').length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog', { name: 'Corregir sesión' })).not.toBeInTheDocument();
  });

  it('muestra errores de validación del servidor al corregir', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: DETAIL });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({ sessions: [makeSession()], totals: makeTotals() });
      }
      if (method === 'PATCH' && url === '/api/cases/50/sessions/1') {
        return apiError(400, 'VALIDATION_ERROR', 'Revisa los datos.', {
          fields: {
            catalog_item_id: 'La actividad seleccionada no pertenece al caso.',
          },
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Sesiones enviadas (1)' });
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Corregir sesión' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar corrección' }));

    expect(
      await within(dialog).findByText('La actividad seleccionada no pertenece al caso.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Corregir sesión' })).toBeInTheDocument();
  });

  it('anula una sesión sin borrarla y actualiza totales', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    let voided = false;
    const active = makeSession({ cantidad: '5.00' });
    const voidedSession = makeSession({
      cantidad: '5.00',
      anulada: true,
      anulada_por: { id: 1, username: 'admin' },
      anulada_at: '2027-01-01T05:00:00.000Z',
    });
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: DETAIL });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({
          sessions: [voided ? voidedSession : active],
          totals: voided ? [] : makeTotals({ cantidad: '5.00' }),
        });
      }
      if (method === 'POST' && url === '/api/cases/50/sessions/1/void') {
        voided = true;
        return jsonResponse({ session: voidedSession });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Sesiones enviadas (1)' });
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }));
    const dialog = await screen.findByRole('dialog', { name: 'Anular sesión' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anular sesión' }));

    await waitFor(() => {
      expect(callsTo(calls, 'POST', '/api/cases/50/sessions/1/void')).toHaveLength(1);
    });
    expect(
      await screen.findByText(
        'Sesión anulada. Se conserva el registro y deja de sumar en los totales.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(callsTo(calls, 'GET', '/api/cases/50/sessions')).toHaveLength(2);
    });
    expect(await screen.findByText('Anulada')).toBeInTheDocument();
    expect(screen.getByText(/Anulada por admin el 01\/01\/2027 00:00/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument();
    expect(
      screen.getAllByText('Sin cantidades para totalizar.').length,
    ).toBeGreaterThan(0);
  });

  it('descarga el documento en PNG y JPG y muestra el error si falla', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    mockApi(baseHandler([makeSession()], makeTotals()));

    render(<App />);
    await screen.findByRole('heading', { name: 'Sesiones enviadas (1)' });
    const template = document.querySelector('[data-case-document]');
    Object.defineProperty(template, 'scrollHeight', {
      value: 2000,
      configurable: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Documento PNG' }));
    await waitFor(() => {
      expect(exportMocks.toPng).toHaveBeenCalledTimes(1);
    });
    const [pngNode, pngOptions] = exportMocks.toPng.mock.calls[0];
    expect(pngNode).toBe(template);
    expect(pngNode.parentElement.style.position).toBe('fixed');
    expect(pngNode.style.position).toBe('');
    expect(pngOptions).toEqual({
      backgroundColor: '#ffffff',
      pixelRatio: 2,
    });
    expect(downloads).toEqual([
      {
        download: 'caso-CASO-2026-000050.png',
        href: 'data:image/png;base64,WEVT',
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Documento JPG' }));
    await waitFor(() => {
      expect(exportMocks.toJpeg).toHaveBeenCalledTimes(1);
    });
    expect(exportMocks.toJpeg.mock.calls[0][1]).toEqual({
      backgroundColor: '#ffffff',
      pixelRatio: 2,
      quality: 0.95,
    });
    expect(downloads[1]).toEqual({
      download: 'caso-CASO-2026-000050.jpg',
      href: 'data:image/jpeg;base64,SlBH',
    });

    exportMocks.toPng.mockRejectedValueOnce(new Error('canvas no disponible'));
    fireEvent.click(screen.getByRole('button', { name: 'Documento PNG' }));
    expect(
      await screen.findByText('No fue posible generar el documento. Intenta de nuevo.'),
    ).toBeInTheDocument();
    expect(downloads).toHaveLength(2);
  });
});
