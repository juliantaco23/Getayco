import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../components/Button.jsx';
import CaseStatusBadge from '../components/CaseStatusBadge.jsx';
import { Alert, EmptyState, ErrorPanel, PageLoader } from '../components/Feedback.jsx';
import { inputClass } from '../components/FormControls.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import { formatDateOnly } from '../lib/format.js';

const PAGE_SIZE = 20;
const actionLinkClass =
  'inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

function parseOffset(value) {
  const parsed = Number.parseInt(value ?? '0', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

export default function CasesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get('q') ?? '').trim();
  const estado = searchParams.get('estado') ?? '';
  const offset = parseOffset(searchParams.get('offset'));

  const [notice, setNotice] = useState(() => location.state?.notice ?? '');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const requestKey = `${q}\u0000${estado}\u0000${offset}\u0000${reloadKey}`;
  const [result, setResult] = useState({
    key: null,
    status: 'loading',
    cases: [],
    total: 0,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const params = new URLSearchParams();
    if (q) {
      params.set('q', q);
    }
    if (estado) {
      params.set('estado', estado);
    }
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));

    apiRequest(`/cases?${params.toString()}`, { signal: controller.signal })
      .then((data) => {
        if (active) {
          setResult({
            key: requestKey,
            status: 'ready',
            cases: data.cases,
            total: data.total,
            error: '',
          });
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setResult({
            key: requestKey,
            status: 'error',
            cases: [],
            total: 0,
            error: error.message,
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [q, estado, offset, requestKey]);

  const status = result.key === requestKey ? result.status : 'loading';
  const cases = result.key === requestKey ? result.cases : [];
  const total = result.key === requestKey ? result.total : 0;
  const loadError = result.key === requestKey ? result.error : '';
  const filtersActive = Boolean(q || estado);

  function updateParams(mutate) {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next);
  }

  function setFilter(name, value) {
    updateParams((params) => {
      if (value) {
        params.set(name, value);
      } else {
        params.delete(name);
      }
      params.delete('offset');
    });
  }

  function handleSearch(event) {
    event.preventDefault();
    const value = event.currentTarget.elements.namedItem('q').value.trim();
    setFilter('q', value);
  }

  function goToOffset(nextOffset) {
    updateParams((params) => {
      if (nextOffset > 0) {
        params.set('offset', String(nextOffset));
      } else {
        params.delete('offset');
      }
    });
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams());
  }

  async function confirmDelete() {
    if (!deleteTarget) {
      return;
    }
    const target = deleteTarget;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await apiRequest(`/cases/${target.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setNotice(`Caso eliminado: ${target.codigo}.`);
      if (cases.length === 1 && offset > 0) {
        goToOffset(Math.max(0, offset - PAGE_SIZE));
      } else {
        setReloadKey((current) => current + 1);
      }
    } catch (error) {
      setDeleteError(error.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Operación"
        title="Casos"
        description="Crea, consulta y administra los casos de obra asignados a los trabajadores."
        actions={<Button onClick={() => navigate('/admin/casos/nuevo')}>Nuevo caso</Button>}
      />

      {notice ? (
        <Alert variant="success" className="mb-5">
          {notice}
        </Alert>
      ) : null}

      <form
        onSubmit={handleSearch}
        noValidate
        className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_auto] lg:items-end"
      >
        <div>
          <label htmlFor="cases-search" className="mb-1.5 block text-sm font-medium text-slate-700">
            Buscar
          </label>
          <input
            key={q}
            id="cases-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Código, nombre o referencia externa"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="cases-estado" className="mb-1.5 block text-sm font-medium text-slate-700">
            Estado
          </label>
          <select
            id="cases-estado"
            className={inputClass}
            value={estado}
            onChange={(event) => setFilter('estado', event.target.value)}
          >
            <option value="">Todos</option>
            <option value="abierto">Abierto</option>
            <option value="cerrado">Cerrado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Buscar</Button>
          {filtersActive ? (
            <Button variant="secondary" onClick={clearFilters}>
              Limpiar
            </Button>
          ) : null}
        </div>
      </form>

      {status === 'loading' ? <PageLoader label="Cargando casos…" /> : null}

      {status === 'error' ? (
        <ErrorPanel
          title="No pudimos cargar los casos"
          message={loadError}
          onRetry={() => setReloadKey((current) => current + 1)}
        />
      ) : null}

      {status === 'ready' && cases.length === 0 ? (
        <EmptyState
          title={filtersActive ? 'No encontramos casos' : 'Aún no hay casos'}
          description={
            filtersActive
              ? 'Prueba con otro código, nombre, referencia externa o estado.'
              : 'Crea el primer caso para asignarlo a los trabajadores.'
          }
          action={
            filtersActive ? (
              <Button variant="secondary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            ) : (
              <Button onClick={() => navigate('/admin/casos/nuevo')}>Crear caso</Button>
            )
          }
        />
      ) : null}

      {status === 'ready' && cases.length > 0 ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Código</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Nombre</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Contrato</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Lugar</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Fecha límite</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cases.map((caseItem) => (
                    <tr key={caseItem.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Link
                          to={`/admin/casos/${caseItem.id}`}
                          className="font-mono text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
                        >
                          {caseItem.codigo}
                        </Link>
                      </td>
                      <td className="min-w-48 px-4 py-3.5 font-semibold text-slate-800">
                        {caseItem.nombre}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {caseItem.contrato?.nombre ?? '—'}
                      </td>
                      <td className="min-w-48 px-4 py-3.5 text-slate-600">{caseItem.lugar}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600">
                        {formatDateOnly(caseItem.fecha_limite)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <CaseStatusBadge status={caseItem.estado} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link
                            to={`/admin/casos/${caseItem.id}`}
                            className={actionLinkClass}
                            aria-label={`Ver caso ${caseItem.codigo}`}
                          >
                            Ver
                          </Link>
                          <Link
                            to={`/admin/casos/${caseItem.id}/editar`}
                            className={actionLinkClass}
                            aria-label={`Editar caso ${caseItem.codigo}`}
                          >
                            Editar
                          </Link>
                          <Button
                            variant="dangerOutline"
                            size="sm"
                            aria-label={`Eliminar caso ${caseItem.codigo}`}
                            onClick={() => {
                              setNotice('');
                              setDeleteError('');
                              setDeleteTarget(caseItem);
                            }}
                          >
                            Eliminar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination total={total} limit={PAGE_SIZE} offset={offset} onChange={goToOffset} />
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar caso"
        description={
          deleteTarget ? (
            <>
              El caso{' '}
              <strong className="font-semibold text-slate-800">
                {deleteTarget.codigo} · {deleteTarget.nombre}
              </strong>{' '}
              se eliminará de forma lógica: dejará de mostrarse en la lista y los trabajadores ya
              no podrán verlo. Sus datos se conservan en la base de datos.
            </>
          ) : null
        }
        confirmLabel="Eliminar caso"
        variant="danger"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleteBusy) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
      />
    </>
  );
}
