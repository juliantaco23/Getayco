import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Button from '../components/Button.jsx';
import { Alert, EmptyState, ErrorPanel, Spinner } from '../components/Feedback.jsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  inputClass,
} from '../components/FormControls.jsx';
import Modal, { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import { isDecimalText } from '../lib/catalog.js';
import { formatMoney } from '../lib/format.js';
import { fieldErrorsFrom } from '../lib/validation.js';

const PAGE_SIZE = 20;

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

function parseOffset(value) {
  const parsed = Number.parseInt(value ?? '0', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function validateCatalogForm(values) {
  const errors = {};
  if (!values.contract_id) {
    errors.contract_id = 'Selecciona un contrato.';
  }

  const codigo = values.codigo.trim();
  if (!codigo) {
    errors.codigo = 'El código es obligatorio.';
  } else if (codigo.length > 100) {
    errors.codigo = 'El código no puede superar 100 caracteres.';
  }

  const categoria = values.categoria.trim();
  if (!categoria) {
    errors.categoria = 'La categoría es obligatoria.';
  } else if (categoria.length > 255) {
    errors.categoria = 'La categoría no puede superar 255 caracteres.';
  }

  const descripcion = values.descripcion.trim();
  if (!descripcion) {
    errors.descripcion = 'La descripción es obligatoria.';
  } else if (descripcion.length > 2000) {
    errors.descripcion = 'La descripción no puede superar 2000 caracteres.';
  }

  const unidad = values.unidad.trim();
  if (!unidad) {
    errors.unidad = 'La unidad es obligatoria.';
  } else if (unidad.length > 20) {
    errors.unidad = 'La unidad no puede superar 20 caracteres.';
  }

  const precio = values.precio.trim();
  if (!precio) {
    errors.precio = 'El precio es obligatorio.';
  } else if (!isDecimalText(precio)) {
    errors.precio = 'Debe ser un decimal no negativo de hasta 12 enteros y 3 decimales.';
  }

  return errors;
}

function CatalogItemFormModal({
  item,
  contracts,
  contractsStatus,
  contractsError,
  onRetryContracts,
  onClose,
  onSaved,
}) {
  const editing = Boolean(item);
  const [values, setValues] = useState(() => ({
    contract_id: item?.contract_id ? String(item.contract_id) : '',
    codigo: item?.codigo ?? '',
    categoria: item?.categoria ?? '',
    descripcion: item?.descripcion ?? '',
    unidad: item?.unidad ?? '',
    precio: item?.precio ?? '',
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function setField(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => (current[field] ? { ...current, [field]: '' } : current));
    setFormError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateCatalogForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const body = {
      contract_id: Number(values.contract_id),
      codigo: values.codigo.trim(),
      categoria: values.categoria.trim(),
      descripcion: values.descripcion.trim(),
      unidad: values.unidad.trim(),
      precio: values.precio.trim(),
    };

    setBusy(true);
    setFormError('');
    try {
      if (editing) {
        await apiRequest(`/catalog-items/${item.id}`, { method: 'PATCH', body });
      } else {
        await apiRequest('/catalog-items', { method: 'POST', body });
      }
      await onSaved(editing ? 'Ítem de catálogo actualizado.' : 'Ítem de catálogo creado.');
    } catch (error) {
      const mapped = fieldErrorsFrom(error, [
        'contract_id',
        'codigo',
        'categoria',
        'descripcion',
        'unidad',
        'precio',
      ]);
      if (Object.keys(mapped).length > 0) {
        setErrors((current) => ({ ...current, ...mapped }));
      } else {
        setFormError(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      title={editing ? 'Editar ítem de catálogo' : 'Nuevo ítem de catálogo'}
      description="El código no es único. La unidad se normaliza al guardar cuando corresponde a una unidad conocida."
    >
      {formError ? <Alert className="mb-4">{formError}</Alert> : null}
      {contractsStatus === 'error' ? (
        <Alert className="mb-4">
          No pudimos cargar los contratos: {contractsError || 'Revisa tu conexión.'}{' '}
          <button
            type="button"
            onClick={onRetryContracts}
            className="font-semibold underline hover:no-underline"
          >
            Reintentar
          </button>
        </Alert>
      ) : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="catalog-contract"
            label="Contrato"
            value={values.contract_id}
            onChange={(event) => setField('contract_id', event.target.value)}
            error={errors.contract_id}
            disabled={busy || contractsStatus !== 'ready'}
            required
          >
            <option value="">
              {contractsStatus === 'loading' ? 'Cargando contratos…' : 'Selecciona un contrato'}
            </option>
            {contracts.map((contract) => (
              <option key={contract.id} value={String(contract.id)}>
                {contract.nombre}
              </option>
            ))}
          </SelectField>
          <TextField
            id="catalog-code"
            label="Código"
            value={values.codigo}
            onChange={(event) => setField('codigo', event.target.value)}
            error={errors.codigo}
            hint="Acepta coma o punto decimal."
            maxLength={100}
            autoComplete="off"
            autoFocus
            required
          />
        </div>
        <TextField
          id="catalog-category"
          label="Categoría"
          value={values.categoria}
          onChange={(event) => setField('categoria', event.target.value)}
          error={errors.categoria}
          maxLength={255}
          autoComplete="off"
          required
        />
        <TextAreaField
          id="catalog-description"
          label="Descripción"
          value={values.descripcion}
          onChange={(event) => setField('descripcion', event.target.value)}
          error={errors.descripcion}
          rows={3}
          maxLength={2000}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="catalog-unit"
            label="Unidad"
            value={values.unidad}
            onChange={(event) => setField('unidad', event.target.value)}
            error={errors.unidad}
            hint="Ejemplo: m2 se guarda como M²; kg como KG."
            maxLength={20}
            autoComplete="off"
            required
          />
          <TextField
            id="catalog-price"
            label="Precio"
            value={values.precio}
            onChange={(event) => setField('precio', event.target.value)}
            error={errors.precio}
            hint="Decimal de hasta 12 enteros y 3 decimales, sin separador de miles."
            inputMode="decimal"
            autoComplete="off"
            required
          />
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy || contractsStatus !== 'ready'}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear ítem'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawQ = searchParams.get('q') ?? '';
  const q = rawQ.trim();
  const rawContract = searchParams.get('contrato') ?? '';
  const contrato = /^\d+$/u.test(rawContract) ? rawContract : '';
  const rawActive = searchParams.get('activo');
  const activo = rawActive === 'true' || rawActive === 'false' ? rawActive : '';
  const offset = parseOffset(searchParams.get('offset'));

  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [toggleError, setToggleError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const requestKey = `${q}\u0000${contrato}\u0000${activo}\u0000${offset}\u0000${reloadKey}`;
  const [result, setResult] = useState({
    key: null,
    status: 'loading',
    items: [],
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
    if (contrato) {
      params.set('contract_id', contrato);
    }
    if (activo) {
      params.set('activo', activo);
    }
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));

    apiRequest(`/catalog-items?${params.toString()}`, { signal: controller.signal })
      .then((data) => {
        if (active) {
          setResult({
            key: requestKey,
            status: 'ready',
            items: data.items,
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
            items: [],
            total: 0,
            error: error.message,
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [q, contrato, activo, offset, requestKey]);

  const [contractsReloadKey, setContractsReloadKey] = useState(0);
  const contractsKey = `contracts\u0000${contractsReloadKey}`;
  const [contractsResult, setContractsResult] = useState({
    key: null,
    status: 'loading',
    items: [],
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest('/contracts', { signal: controller.signal })
      .then((data) => {
        if (active) {
          setContractsResult({
            key: contractsKey,
            status: 'ready',
            items: data.contracts,
            error: '',
          });
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setContractsResult({
            key: contractsKey,
            status: 'error',
            items: [],
            error: error.message,
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [contractsKey]);

  const contractsStatus = contractsResult.key === contractsKey ? contractsResult.status : 'loading';
  const contracts = contractsResult.key === contractsKey ? contractsResult.items : [];
  const contractsError = contractsResult.key === contractsKey ? contractsResult.error : '';

  const status = result.key === requestKey ? result.status : 'loading';
  const items = result.key === requestKey ? result.items : [];
  const total = result.key === requestKey ? result.total : 0;
  const loadError = result.key === requestKey ? result.error : '';
  const filtersActive = Boolean(q || contrato || activo);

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

  function handleSaved(message) {
    setModal(null);
    setNotice(message);
    setReloadKey((current) => current + 1);
  }

  async function confirmToggle() {
    if (!toggleTarget) {
      return;
    }
    const wasActive = toggleTarget.activo;
    setToggleBusy(true);
    setToggleError('');
    try {
      await apiRequest(`/catalog-items/${toggleTarget.id}`, {
        method: 'PATCH',
        body: { activo: !wasActive },
      });
      setToggleTarget(null);
      setNotice(
        wasActive
          ? `Ítem desactivado: ${toggleTarget.codigo}.`
          : `Ítem reactivado: ${toggleTarget.codigo}.`,
      );
      if (items.length === 1 && offset > 0) {
        goToOffset(Math.max(0, offset - PAGE_SIZE));
      } else {
        setReloadKey((current) => current + 1);
      }
    } catch (error) {
      setToggleError(error.message);
    } finally {
      setToggleBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Gestión"
        title="Catálogo"
        description="Consulta y administra las actividades y precios organizados por contrato."
        actions={
          <Button
            onClick={() => {
              setNotice('');
              setModal({ type: 'create' });
            }}
          >
            Nuevo ítem
          </Button>
        }
      />

      <Alert variant="warning" className="mb-5">
        <strong className="font-semibold">Importante:</strong> la próxima importación de los CSV
        del catálogo sobrescribe los cambios hechos desde la aplicación y desactiva los ítems
        propios que no estén en el CSV.
      </Alert>

      {notice ? (
        <Alert variant="success" className="mb-5">
          {notice}
        </Alert>
      ) : null}

      <form
        onSubmit={handleSearch}
        noValidate
        className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_160px_auto] lg:items-end"
      >
        <div>
          <label htmlFor="catalog-search" className="mb-1.5 block text-sm font-medium text-slate-700">
            Buscar
          </label>
          <input
            key={q}
            id="catalog-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Código o descripción"
            className={inputClass}
          />
        </div>
        <div>
          <label
            htmlFor="catalog-contract-filter"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Contrato
          </label>
          <select
            id="catalog-contract-filter"
            className={inputClass}
            value={contrato}
            onChange={(event) => setFilter('contrato', event.target.value)}
          >
            <option value="">Todos</option>
            {contracts.map((contract) => (
              <option key={contract.id} value={String(contract.id)}>
                {contract.nombre}
              </option>
            ))}
            {contrato && !contracts.some((contract) => String(contract.id) === contrato) ? (
              <option value={contrato}>Contrato #{contrato}</option>
            ) : null}
          </select>
        </div>
        <div>
          <label
            htmlFor="catalog-active-filter"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Estado
          </label>
          <select
            id="catalog-active-filter"
            className={inputClass}
            value={activo}
            onChange={(event) => setFilter('activo', event.target.value)}
          >
            <option value="">Todos</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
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

      {contractsStatus === 'error' ? (
        <Alert className="mb-5">
          No pudimos cargar los contratos para los filtros: {contractsError || 'Revisa tu conexión.'}{' '}
          <button
            type="button"
            onClick={() => setContractsReloadKey((current) => current + 1)}
            className="font-semibold underline hover:no-underline"
          >
            Reintentar
          </button>
        </Alert>
      ) : null}

      {status === 'loading' ? (
        <div role="status" className="flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner />
          <span className="text-sm font-medium">Cargando catálogo…</span>
        </div>
      ) : null}

      {status === 'error' ? (
        <ErrorPanel
          title="No pudimos cargar el catálogo"
          message={loadError}
          onRetry={() => setReloadKey((current) => current + 1)}
        />
      ) : null}

      {status === 'ready' && items.length === 0 ? (
        <EmptyState
          title={filtersActive ? 'No encontramos ítems' : 'El catálogo está vacío'}
          description={
            filtersActive
              ? 'Prueba con otro código, descripción, contrato o estado.'
              : 'Crea un ítem manualmente o importa los CSV del catálogo.'
          }
          action={
            filtersActive ? (
              <Button variant="secondary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            ) : (
              <Button onClick={() => setModal({ type: 'create' })}>Crear ítem</Button>
            )
          }
        />
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Código</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Descripción</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Contrato</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Categoría</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Unidad</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Precio</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                        {item.codigo}
                      </td>
                      <td className="min-w-64 px-4 py-3.5 text-slate-800">
                        <p className="max-w-md break-words">{item.descripcion}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {item.contrato?.nombre ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{item.categoria}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600">
                        {item.unidad}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 tabular-nums text-slate-800">
                        {formatMoney(item.precio)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <ActiveBadge active={item.activo} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Editar ${item.codigo} - ${item.descripcion}`}
                            onClick={() => {
                              setNotice('');
                              setModal({ type: 'edit', item });
                            }}
                          >
                            Editar
                          </Button>
                          {item.activo ? (
                            <Button
                              variant="dangerOutline"
                              size="sm"
                              aria-label={`Desactivar ${item.codigo} - ${item.descripcion}`}
                              onClick={() => {
                                setNotice('');
                                setToggleError('');
                                setToggleTarget(item);
                              }}
                            >
                              Desactivar
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Reactivar ${item.codigo} - ${item.descripcion}`}
                              onClick={() => {
                                setNotice('');
                                setToggleError('');
                                setToggleTarget(item);
                              }}
                            >
                              Reactivar
                            </Button>
                          )}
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

      {modal?.type === 'create' ? (
        <CatalogItemFormModal
          contracts={contracts}
          contractsStatus={contractsStatus}
          contractsError={contractsError}
          onRetryContracts={() => setContractsReloadKey((current) => current + 1)}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {modal?.type === 'edit' ? (
        <CatalogItemFormModal
          item={modal.item}
          contracts={contracts}
          contractsStatus={contractsStatus}
          contractsError={contractsError}
          onRetryContracts={() => setContractsReloadKey((current) => current + 1)}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.activo ? 'Desactivar ítem' : 'Reactivar ítem'}
        description={
          toggleTarget ? (
            toggleTarget.activo ? (
              <>
                <strong className="font-semibold text-slate-800">
                  {toggleTarget.codigo} · {toggleTarget.descripcion}
                </strong>{' '}
                quedará inactivo y dejará de aparecer en la búsqueda de actividades de los casos.
                Podrás reactivarlo más adelante.
              </>
            ) : (
              <>
                <strong className="font-semibold text-slate-800">
                  {toggleTarget.codigo} · {toggleTarget.descripcion}
                </strong>{' '}
                volverá a estar activo y disponible en la búsqueda de actividades.
              </>
            )
          ) : null
        }
        confirmLabel={toggleTarget?.activo ? 'Desactivar' : 'Reactivar'}
        variant={toggleTarget?.activo ? 'danger' : 'primary'}
        busy={toggleBusy}
        error={toggleError}
        onConfirm={confirmToggle}
        onCancel={() => {
          if (!toggleBusy) {
            setToggleTarget(null);
            setToggleError('');
          }
        }}
      />
    </>
  );
}
