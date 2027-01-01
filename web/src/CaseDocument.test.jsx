import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CaseDocumentTemplate from './components/CaseDocumentTemplate.jsx';
import { buildCaseDocument } from './lib/caseDocument.js';

const CASE_DETAIL = {
  codigo: 'CASO-2026-000050',
  nombre: 'Caso ficticio con nombre largo',
  lugar: 'Lugar ficticio',
};

describe('Plantilla del documento', () => {
  it('renderiza muchas filas, textos largos, totales y ningún precio', () => {
    const longDescription = `${'Actividad con texto largo y detalle '.repeat(16)}FIN-LARGO`;
    const sessions = Array.from({ length: 140 }, (_, index) => ({
      id: index + 1,
      estado: 'enviada',
      anulada: false,
      created_at: '2027-01-01T04:30:00.000Z',
      trabajador: { id: 10, nombre: `Trabajador ${index + 1}` },
      actividad: {
        id: 101,
        codigo: '1.01',
        descripcion: index === 139 ? longDescription : 'Actividad ficticia A',
      },
      unidad: 'M²',
      cantidad: '1.25',
    }));
    const model = buildCaseDocument({
      caseDetail: CASE_DETAIL,
      sessions,
      generatedAt: new Date('2027-01-01T05:00:00.000Z'),
    });

    const { container } = render(<CaseDocumentTemplate document={model} />);

    expect(screen.getByText('Reporte de sesiones')).toBeInTheDocument();
    expect(container.textContent).toContain('CASO-2026-000050');
    expect(container.textContent).toContain('Lugar ficticio');
    expect(container.textContent).toContain('31/12/2026');
    expect(container.textContent).toContain('01/01/2027 00:00');
    expect(container.textContent).toContain(longDescription);
    expect(container.textContent).toContain('Trabajador 140');
    expect(container.textContent).toContain('175,00');
    expect(container.textContent).toContain('140');

    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(141);
    expect(container.textContent).not.toContain('$');
    expect(container.textContent).not.toContain('Precio unitario');
    expect(container.textContent).not.toContain('1250');
    const longCell = [...container.querySelectorAll('td')].find((cell) =>
      cell.textContent.includes(longDescription),
    );
    expect(longCell).toBeDefined();
    expect(longCell.style.whiteSpace).toBe('normal');
    expect(longCell.style.overflowWrap).toBe('anywhere');
  });

  it('muestra un mensaje cuando no hay sesiones', () => {
    const model = buildCaseDocument({ caseDetail: CASE_DETAIL, sessions: [] });
    render(<CaseDocumentTemplate document={model} />);
    expect(screen.getAllByText('Sin sesiones enviadas.')).toHaveLength(1);
    expect(screen.getByText('Sin cantidades para totalizar.')).toBeInTheDocument();
  });
});
