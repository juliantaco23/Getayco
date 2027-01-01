import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Button from '../components/Button.jsx';
import CaseSessionsSection from '../components/CaseSessionsSection.jsx';
import CaseStatusBadge from '../components/CaseStatusBadge.jsx';
import { Alert, EmptyState, ErrorPanel, PageLoader } from '../components/Feedback.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import {
  formatDateOnly,
  formatMoney,
  formatOfficeLabel,
} from '../lib/format.js';

const secondaryLinkClass =
  'inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';
const primaryLinkClass =
  'inline-flex items-center justify-center rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

function ActiveBadge({ active }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        active
          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
          : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-400'}`}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function DetailItem({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm leading-6 text-slate-800">{children}</dd>
    </div>
  );
}

export default function CaseDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [notice] = useState(() => location.state?.notice ?? '');
  const [reloadKey, setReloadKey] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const requestKey = `${id}\u0000${reloadKey}`;
  const [result, setResult] = useState({
    key: null,
    status: 'loading',
    detail: null,
    error: '',
    errorStatus: 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest(`/cases/${id}`, { signal: controller.signal })
      .then((data) => {
        if (active) {
          setResult({
            key: requestKey,
            status: 'ready',
            detail: data.case,
            error: '',
            errorStatus: 0,
          });
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setResult({
            key: requestKey,
            status: 'error',
            detail: null,
            error: error.message,
            errorStatus: error.status ?? 0,
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, requestKey]);

  const status = result.key === requestKey ? result.status : 'loading';
  const detail = result.key === requestKey ? result.detail : null;
  const loadError = result.key === requestKey ? result.error : '';
  const errorStatus = result.key === requestKey ? result.errorStatus : 0;

  async function confirmDelete() {
    if (!detail) {
      return;
    }
    const target = detail;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await apiRequest(`/cases/${target.id}`, { method: 'DELETE' });
      navigate('/admin/casos', {
        replace: true,
        state: { notice: `Caso eliminado: ${target.codigo}.` },
      });
    } catch (error) {
      setDeleteError(error.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  if (status === 'loading') {
    return <PageLoader label="Cargando caso…" />;
  }

  if (status === 'error' && errorStatus === 404) {
    return (
      <EmptyState
        title="Caso no encontrado"
        description="El caso no existe o fue eliminado."
        action={
          <Button onClick={() => navigate('/admin/casos')}>Volver a casos</Button>
        }
      />
    );
  }

  if (status === 'error' || !detail) {
    return (
      <ErrorPanel
        title="No pudimos cargar el caso"
        message={loadError || 'Ocurrió un error inesperado.'}
        onRetry={() => setReloadKey((current) => current + 1)}
      />
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={`Caso ${detail.codigo}`}
        title={detail.nombre}
        description={`${detail.contrato?.nombre ?? 'Sin contrato'} · ${detail.lugar}`}
        actions={
          <>
            <Link to="/admin/casos" className={secondaryLinkClass}>
              Volver a casos
            </Link>
            <Link to={`/admin/casos/${detail.id}/editar`} className={primaryLinkClass}>
              Editar
            </Link>
            <Button
              variant="dangerOutline"
              onClick={() => {
                setDeleteError('');
                setDeleteOpen(true);
              }}
            >
              Eliminar
            </Button>
          </>
        }
      />

      {notice ? (
        <Alert variant="success" className="mb-5">
          {notice}
        </Alert>
      ) : null}

      <div className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Información general</h2>
          <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailItem label="ID">
              <span className="tabular-nums">{detail.id}</span>
            </DetailItem>
            <DetailItem label="Código">
              <span className="font-mono text-xs font-semibold text-slate-700">
                {detail.codigo}
              </span>
            </DetailItem>
            <DetailItem label="Estado">
              <CaseStatusBadge status={detail.estado} />
            </DetailItem>
            <DetailItem label="Contrato">
              {detail.contrato
                ? `${detail.contrato.nombre} (${detail.contrato.clave})`
                : '—'}
            </DetailItem>
            <DetailItem label="Grupo de búsqueda">
              {detail.contrato?.grupo_busqueda ?? '—'}
            </DetailItem>
            <DetailItem label="Lugar">{detail.lugar}</DetailItem>
            <DetailItem label="Oficina">
              {detail.oficina ? formatOfficeLabel(detail.oficina) : 'Sin oficina vinculada'}
            </DetailItem>
            <DetailItem label="Referencia externa">{detail.ref_externa || '—'}</DetailItem>
            <DetailItem label="Fecha de solicitud">
              {formatDateOnly(detail.fecha_solicitud)}
            </DetailItem>
            <DetailItem label="Fecha límite">{formatDateOnly(detail.fecha_limite)}</DetailItem>
            <DetailItem label="Fecha de cierre">{formatDateOnly(detail.fecha_cierre)}</DetailItem>
            <DetailItem label="Fecha de cierre por gestora">
              {formatDateOnly(detail.fecha_cierre_gestora)}
            </DetailItem>
            <DetailItem label="Creado por">
              {detail.created_by ? `Usuario #${detail.created_by}` : '—'}
            </DetailItem>
          </dl>
        </section>

        <CaseSessionsSection caseDetail={detail} />

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Actividades ({detail.actividades.length})
          </h2>
          {detail.actividades.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Sin actividades registradas.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-semibold">Código</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Descripción</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Categoría</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Contrato</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Unidad</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Precio</th>
                    <th scope="col" className="py-2 font-semibold">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.actividades.map((activity) => (
                    <tr key={activity.id}>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-semibold text-slate-700">
                        {activity.codigo}
                      </td>
                      <td className="min-w-48 py-3 pr-4 text-slate-800">
                        {activity.descripcion}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{activity.categoria}</td>
                      <td className="py-3 pr-4 text-slate-600">
                        {activity.contrato?.nombre ?? '—'}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-slate-600">
                        {activity.unidad}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 tabular-nums text-slate-800">
                        {formatMoney(activity.precio)}
                      </td>
                      <td className="whitespace-nowrap py-3">
                        <ActiveBadge active={activity.activo} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Trabajadores ({detail.trabajadores.length})
          </h2>
          {detail.trabajadores.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Sin trabajadores asignados.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {detail.trabajadores.map((worker) => (
                <li
                  key={worker.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <span className="font-semibold text-slate-800">{worker.nombre}</span>
                  <ActiveBadge active={worker.activo} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Eliminar caso"
        description={
          <>
            El caso{' '}
            <strong className="font-semibold text-slate-800">
              {detail.codigo} · {detail.nombre}
            </strong>{' '}
            se eliminará de forma lógica: dejará de mostrarse en la lista y los trabajadores ya no
            podrán verlo. Sus datos se conservan en la base de datos.
          </>
        }
        confirmLabel="Eliminar caso"
        variant="danger"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleteBusy) {
            setDeleteOpen(false);
            setDeleteError('');
          }
        }}
      />
    </>
  );
}
