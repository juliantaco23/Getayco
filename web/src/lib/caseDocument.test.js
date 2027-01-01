import { describe, expect, it } from 'vitest';
import { buildCaseDocument, caseDocumentFileName } from './caseDocument.js';

const CASE_DETAIL = {
  codigo: 'CASO-2026-000050',
  nombre: 'Caso ficticio',
  lugar: 'Lugar ficticio',
};

function makeSession(overrides = {}) {
  return {
    id: 1,
    estado: 'enviada',
    anulada: false,
    created_at: '2027-01-01T04:30:00.000Z',
    trabajador: { id: 10, nombre: 'Trabajador Uno' },
    actividad: {
      id: 101,
      codigo: '1.01',
      descripcion: 'Actividad ficticia A',
    },
    unidad: 'M²',
    cantidad: '2.50',
    ...overrides,
  };
}

describe('modelo del documento del caso', () => {
  it('excluye anuladas y borradores, usa Bogotá y suma decimales exactos', () => {
    const model = buildCaseDocument({
      caseDetail: CASE_DETAIL,
      generatedAt: new Date('2027-01-01T04:30:00.000Z'),
      sessions: [
        makeSession({ id: 1, cantidad: '2.50' }),
        makeSession({ id: 2, cantidad: '0.10', created_at: '2027-01-01T05:00:00.000Z' }),
        makeSession({
          id: 3,
          cantidad: '0.20',
          actividad: {
            id: 102,
            codigo: '1.02',
            descripcion: 'Actividad ficticia B',
          },
          unidad: 'UN',
        }),
        makeSession({ id: 4, cantidad: '99.00', anulada: true }),
        makeSession({ id: 5, cantidad: '50.00', estado: 'borrador' }),
      ],
    });

    expect(model.codigo).toBe('CASO-2026-000050');
    expect(model.lugar).toBe('Lugar ficticio');
    expect(model.generado_at).toBe('31/12/2026 23:30');
    expect(model.rows.map((row) => row.id)).toEqual([1, 2, 3]);
    expect(model.rows[0]).toMatchObject({
      fecha: '31/12/2026',
      fecha_hora: '31/12/2026 23:30',
      trabajador: 'Trabajador Uno',
      descripcion: 'Actividad ficticia A',
      cantidad: '2,50',
      unidad: 'M²',
    });
    expect(model.rows[1].fecha).toBe('01/01/2027');
    expect(model.totals).toEqual([
      {
        catalog_item_id: 101,
        codigo: '1.01',
        descripcion: 'Actividad ficticia A',
        unidad: 'M²',
        cantidad: '2,60',
      },
      {
        catalog_item_id: 102,
        codigo: '1.02',
        descripcion: 'Actividad ficticia B',
        unidad: 'UN',
        cantidad: '0,20',
      },
    ]);
    expect(model.rows.some((row) => row.id === 4 || row.id === 5)).toBe(false);
  });

  it('incluye muchas filas y textos largos sin recortar', () => {
    const longDescription = `${'Descripción muy larga con espacios y detalle técnico '.repeat(14)}FIN-DESCRIPCION`;
    const longWorker = `${'Nombre de trabajador extenso '.repeat(8)}FIN-TRABAJADOR`;
    const sessions = Array.from({ length: 220 }, (_, index) =>
      makeSession({
        id: index + 1,
        cantidad: '0.10',
        trabajador: { id: 10, nombre: index === 219 ? longWorker : `Trabajador ${index + 1}` },
        actividad: {
          id: 303,
          codigo: '3.03',
          descripcion: index === 219 ? longDescription : 'Actividad repetida',
        },
        unidad: 'UN',
      }),
    );

    const model = buildCaseDocument({ caseDetail: CASE_DETAIL, sessions });

    expect(model.rows).toHaveLength(220);
    expect(model.rows[0].id).toBe(1);
    expect(model.rows[219]).toMatchObject({
      id: 220,
      trabajador: longWorker,
      descripcion: longDescription,
      cantidad: '0,10',
    });
    expect(model.totals).toEqual([
      {
        catalog_item_id: 303,
        codigo: '3.03',
        descripcion: 'Actividad repetida',
        unidad: 'UN',
        cantidad: '22,00',
      },
    ]);
  });

  it('genera un nombre de archivo seguro para PNG y JPG', () => {
    expect(caseDocumentFileName('CASO-2026-000050', 'png')).toBe(
      'caso-CASO-2026-000050.png',
    );
    expect(caseDocumentFileName(' CODIGO/INVÁLIDO ', 'jpg')).toBe(
      'caso-CODIGO-INV-LIDO.jpg',
    );
    expect(caseDocumentFileName('', 'png')).toBe('caso-caso.png');
  });
});
