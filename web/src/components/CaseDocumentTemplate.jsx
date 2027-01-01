import { forwardRef } from 'react';

const FONT_STACK =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

const cellStyle = {
  padding: '10px 8px',
  borderBottom: '1px solid #e2e8f0',
  verticalAlign: 'top',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
  lineHeight: 1.45,
};

const headerCellStyle = {
  ...cellStyle,
  borderBottom: '2px solid #cbd5e1',
  backgroundColor: '#f8fafc',
  color: '#475569',
  fontSize: '12px',
  fontWeight: 700,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  tableLayout: 'fixed',
  fontSize: '13px',
  color: '#1e293b',
};

const CaseDocumentTemplate = forwardRef(function CaseDocumentTemplate(
  { document: model },
  ref,
) {
  return (
    <div
      ref={ref}
      data-case-document="true"
      style={{
        boxSizing: 'border-box',
        width: '1100px',
        padding: '48px',
        backgroundColor: '#ffffff',
        color: '#0f172a',
        fontFamily: FONT_STACK,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '24px',
          paddingBottom: '20px',
          borderBottom: '3px solid #d97706',
        }}
      >
        <div>
          <div
            style={{
              color: '#b45309',
              fontSize: '13px',
              fontWeight: 800,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
            }}
          >
            Getayco
          </div>
          <h1 style={{ margin: '6px 0 0', fontSize: '30px', lineHeight: 1.15 }}>
            Reporte de sesiones
          </h1>
        </div>
        <div style={{ textAlign: 'right', fontSize: '12px', color: '#475569' }}>
          <div>Generado: {model.generado_at}</div>
          <div>Hora de Colombia (America/Bogota)</div>
        </div>
      </div>

      <div style={{ marginTop: '22px', display: 'grid', gap: '6px', fontSize: '14px' }}>
        <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          <strong>Código:</strong> <span style={{ fontFamily: MONO_STACK }}>{model.codigo}</span>
        </div>
        <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          <strong>Caso:</strong> {model.nombre}
        </div>
        <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          <strong>Lugar:</strong> {model.lugar}
        </div>
      </div>

      <h2 style={{ margin: '30px 0 10px', fontSize: '18px' }}>
        Sesiones enviadas ({model.rows.length})
      </h2>
      <table style={tableStyle}>
        <colgroup>
          <col style={{ width: '125px' }} />
          <col style={{ width: '180px' }} />
          <col />
          <col style={{ width: '105px' }} />
          <col style={{ width: '75px' }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Fecha
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Trabajador
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Actividad
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'right' }}>
              Cantidad
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Unidad
            </th>
          </tr>
        </thead>
        <tbody>
          {model.rows.length === 0 ? (
            <tr>
              <td colSpan={5} style={{ ...cellStyle, color: '#64748b', textAlign: 'center' }}>
                Sin sesiones enviadas.
              </td>
            </tr>
          ) : (
            model.rows.map((row) => (
              <tr key={row.id}>
                <td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>{row.fecha}</td>
                <td style={cellStyle}>{row.trabajador}</td>
                <td style={cellStyle}>
                  <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                    {row.descripcion}
                  </div>
                  <div
                    style={{
                      marginTop: '3px',
                      color: '#64748b',
                      fontFamily: MONO_STACK,
                      fontSize: '11px',
                    }}
                  >
                    {row.codigo}
                  </div>
                </td>
                <td style={{ ...cellStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {row.cantidad}
                </td>
                <td style={{ ...cellStyle, overflowWrap: 'anywhere' }}>{row.unidad}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <h2 style={{ margin: '30px 0 10px', fontSize: '18px' }}>
        Totales por actividad y unidad
      </h2>
      <table style={tableStyle}>
        <colgroup>
          <col style={{ width: '110px' }} />
          <col />
          <col style={{ width: '90px' }} />
          <col style={{ width: '120px' }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Código
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Actividad
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'left' }}>
              Unidad
            </th>
            <th scope="col" style={{ ...headerCellStyle, textAlign: 'right' }}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {model.totals.length === 0 ? (
            <tr>
              <td colSpan={4} style={{ ...cellStyle, color: '#64748b', textAlign: 'center' }}>
                Sin cantidades para totalizar.
              </td>
            </tr>
          ) : (
            model.totals.map((row) => (
              <tr key={`${row.catalog_item_id ?? 'sin-actividad'}-${row.unidad}`}>
                <td
                  style={{
                    ...cellStyle,
                    fontFamily: MONO_STACK,
                    fontSize: '12px',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {row.codigo}
                </td>
                <td style={cellStyle}>
                  <div style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                    {row.descripcion}
                  </div>
                </td>
                <td style={{ ...cellStyle, overflowWrap: 'anywhere' }}>{row.unidad}</td>
                <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 700 }}>
                  {row.cantidad}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <p style={{ margin: '24px 0 0', fontSize: '11px', color: '#64748b' }}>
        Documento sin precios. Solo incluye sesiones enviadas que no fueron anuladas.
      </p>
    </div>
  );
});

export default CaseDocumentTemplate;
