import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Button from '../components/Button.jsx';
import {
  Alert,
  EmptyState,
  ErrorPanel,
  PageLoader,
  Spinner,
} from '../components/Feedback.jsx';
import { SelectField, TextField } from '../components/FormControls.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import { formatOfficeLabel, isExactCodeMatch } from '../lib/format.js';
import { fieldErrorsFrom } from '../lib/validation.js';

const CASE_FIELD_NAMES = [
  'contract_id',
  'codigo',
  'nombre',
  'lugar',
  'office_id',
  'ref_externa',
  'fecha_solicitud',
  'fecha_limite',
  'fecha_cierre',
  'fecha_cierre_gestora',
  'estado',
  'actividades',
  'trabajadores',
];

function buildInitialValues(caseData) {
  return {
    contractId: caseData?.contract_id ? String(caseData.contract_id) : '',
    codeMode: caseData ? 'manual' : 'auto',
    codigo: caseData?.codigo ?? '',
    nombre: caseData?.nombre ?? '',
    lugar: caseData?.lugar ?? '',
    officeId: caseData?.office_id ?? null,
    selectedOffice: caseData?.oficina ?? null,
    refExterna: caseData?.ref_externa ?? '',
    fechaSolicitud: caseData?.fecha_solicitud ?? '',
    fechaLimite: caseData?.fecha_limite ?? '',
    fechaCierre: caseData?.fecha_cierre ?? '',
    fechaCierreGestora: caseData?.fecha_cierre_gestora ?? '',
    estado: caseData?.estado ?? 'abierto',
    selectedActivities: caseData?.actividades ?? [],
    selectedWorkerIds: (caseData?.trabajadores ?? []).map((worker) => worker.id),
  };
}

function formFingerprint(values) {
  return JSON.stringify({
    contractId: values.contractId,
    codeMode: values.codeMode,
    codigo: values.codigo,
    nombre: values.nombre,
    lugar: values.lugar,
    officeId: values.officeId,
    refExterna: values.refExterna,
    fechaSolicitud: values.fechaSolicitud,
    fechaLimite: values.fechaLimite,
    fechaCierre: values.fechaCierre,
    fechaCierreGestora: values.fechaCierreGestora,
    estado: values.estado,
    actividades: values.selectedActivities.map((item) => item.id).sort((a, b) => a - b),
    trabajadores: [...values.selectedWorkerIds].sort((a, b) => a - b),
  });
}

function validateCaseForm(values, editing) {
  const errors = {};

  if (!values.contractId) {
    errors.contract_id = 'Selecciona un contrato.';
  }

  if (editing || values.codeMode === 'manual') {
    const codigo = values.codigo.trim();
    if (!codigo) {
      errors.codigo = 'El código es obligatorio.';
    } else if (codigo.length > 50) {
      errors.codigo = 'El código no puede superar 50 caracteres.';
    }
  }

  const nombre = values.nombre.trim();
  if (!nombre) {
    errors.nombre = 'El nombre es obligatorio.';
  } else if (nombre.length > 200) {
    errors.nombre = 'El nombre no puede superar 200 caracteres.';
  }

  const lugar = values.lugar.trim();
  if (!lugar) {
    errors.lugar = 'El lugar es obligatorio.';
  } else if (lugar.length > 255) {
    errors.lugar = 'El lugar no puede superar 255 caracteres.';
  }

  if (values.refExterna.trim().length > 100) {
    errors.ref_externa = 'La referencia externa no puede superar 100 caracteres.';
  }

  if (values.selectedActivities.length === 0) {
    errors.actividades = 'Selecciona al menos una actividad.';
  }

  if (values.selectedWorkerIds.length === 0) {
    errors.trabajadores = 'Selecciona al menos un trabajador.';
  }

  return errors;
}

function buildPayload(values, editing) {
  const payload = {
    contract_id: Number(values.contractId),
    nombre: values.nombre.trim(),
    lugar: values.lugar.trim(),
    office_id: values.officeId ?? null,
    ref_externa: values.refExterna.trim() || null,
    fecha_solicitud: values.fechaSolicitud || null,
    fecha_cierre: values.fechaCierre || null,
    fecha_cierre_gestora: values.fechaCierreGestora || null,
    estado: values.estado,
    actividades: values.selectedActivities.map((activity) => activity.id),
    trabajadores: values.selectedWorkerIds,
  };

  if (editing) {
    payload.codigo = values.codigo.trim();
    payload.fecha_limite = values.fechaLimite || null;
  } else {
    if (values.codeMode === 'manual') {
      payload.codigo = values.codigo.trim();
    }
    if (values.fechaLimite) {
      payload.fecha_limite = values.fechaLimite;
    }
  }

  return payload;
}

function CaseForm({ editing, caseData, contracts, workers }) {
  const navigate = useNavigate();
  const [initialValues] = useState(() => buildInitialValues(caseData));
  const [values, setValues] = useState(initialValues);
  const [initialFingerprint] = useState(() => formFingerprint(initialValues));
  const dirty = formFingerprint(values) !== initialFingerprint;

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activityQuery, setActivityQuery] = useState('');
  const [pendingContractChange, setPendingContractChange] = useState(null);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const [activityReloadKey, setActivityReloadKey] = useState(0);
  const [officeReloadKey, setOfficeReloadKey] = useState(0);
  const [officesResult, setOfficesResult] = useState({
    key: null,
    status: 'loading',
    items: [],
    error: '',
  });
  const [activitiesResult, setActivitiesResult] = useState({
    key: null,
    status: 'idle',
    items: [],
    error: '',
    query: '',
  });

  const officeQuery = values.lugar.trim();
  const officeRequestKey = `${officeQuery}\u0000${officeReloadKey}`;
  const officeStatus = officesResult.key === officeRequestKey ? officesResult.status : 'loading';
  const offices = officeStatus === 'ready' ? officesResult.items : [];

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      const path = officeQuery ? `/offices?q=${encodeURIComponent(officeQuery)}` : '/offices';
      apiRequest(path, { signal: controller.signal })
        .then((data) => {
          if (active) {
            setOfficesResult({
              key: officeRequestKey,
              status: 'ready',
              items: data.offices,
              error: '',
            });
          }
        })
        .catch((error) => {
          if (active && !isAbortError(error)) {
            setOfficesResult({
              key: officeRequestKey,
              status: 'error',
              items: [],
              error: error.message,
            });
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [officeQuery, officeRequestKey]);

  const selectedContract =
    contracts.find((contract) => String(contract.id) === values.contractId) ?? null;
  const trimmedActivityQuery = activityQuery.trim();
  const activityRequestKey = `${values.contractId}\u0000${trimmedActivityQuery}\u0000${activityReloadKey}`;

  useEffect(() => {
    if (!selectedContract || !trimmedActivityQuery) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    const params = new URLSearchParams();
    params.set('contract_id', values.contractId);
    params.set('q', trimmedActivityQuery);
    apiRequest(`/catalog-items/search?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (active) {
          setActivitiesResult({
            key: activityRequestKey,
            status: 'ready',
            items: data.items,
            error: '',
            query: trimmedActivityQuery,
          });
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setActivitiesResult({
            key: activityRequestKey,
            status: 'error',
            items: [],
            error: error.message,
            query: trimmedActivityQuery,
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    selectedContract,
    trimmedActivityQuery,
    values.contractId,
    activityRequestKey,
  ]);

  const activityStatus =
    !selectedContract || !trimmedActivityQuery
      ? 'idle'
      : activitiesResult.key === activityRequestKey
        ? activitiesResult.status
        : 'loading';
  const sortedActivities =
    activityStatus === 'ready'
      ? [...activitiesResult.items].sort(
          (left, right) =>
            Number(isExactCodeMatch(right.codigo, activitiesResult.query)) -
            Number(isExactCodeMatch(left.codigo, activitiesResult.query)),
        )
      : [];
  const selectedActivityIds = new Set(values.selectedActivities.map((item) => item.id));

  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    function handleClick(event) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const element = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!element || element.target === '_blank' || element.hasAttribute('download')) {
        return;
      }
      const url = new URL(element.getAttribute('href'), window.location.origin);
      if (url.origin !== window.location.origin) {
        return;
      }
      const current = `${window.location.pathname}${window.location.search}`;
      const target = `${url.pathname}${url.search}`;
      if (target === current) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingNavigation(`${url.pathname}${url.search}${url.hash}`);
    }
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [dirty]);

  function clearErrors(...fields) {
    setErrors((current) => {
      let changed = false;
      const next = { ...current };
      for (const field of fields) {
        if (next[field]) {
          next[field] = '';
          changed = true;
        }
      }
      return changed ? next : current;
    });
    setFormError('');
  }

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    clearErrors(field);
  }

  function requestNavigate(to) {
    if (dirty) {
      setPendingNavigation(to);
      return;
    }
    navigate(to);
  }

  function handleLugarChange(value) {
    setValues((current) => ({
      ...current,
      lugar: value,
      officeId: current.officeId !== null ? null : current.officeId,
      selectedOffice: current.officeId !== null ? null : current.selectedOffice,
    }));
    clearErrors('lugar', 'office_id');
  }

  function handleSelectOffice(office) {
    setValues((current) => ({
      ...current,
      lugar: formatOfficeLabel(office),
      officeId: office.id,
      selectedOffice: office,
    }));
    clearErrors('lugar', 'office_id');
  }

  function unlinkOffice() {
    setValues((current) => ({ ...current, officeId: null, selectedOffice: null }));
    clearErrors('office_id');
  }

  function applyContractChange(contractId) {
    setValues((current) => ({ ...current, contractId }));
    clearErrors('contract_id', 'actividades');
  }

  function handleContractChange(event) {
    const nextId = event.target.value;
    if (!nextId) {
      applyContractChange('');
      return;
    }
    const nextContract = contracts.find((contract) => String(contract.id) === nextId);
    if (!nextContract) {
      return;
    }
    const incompatible = values.selectedActivities.filter(
      (activity) => activity.contrato?.grupo_busqueda !== nextContract.grupo_busqueda,
    );
    if (incompatible.length > 0) {
      setPendingContractChange({ contractId: nextId, contract: nextContract, incompatible });
      return;
    }
    applyContractChange(nextId);
  }

  function confirmContractChange() {
    if (!pendingContractChange) {
      return;
    }
    const { contractId, incompatible } = pendingContractChange;
    const incompatibleIds = new Set(incompatible.map((item) => item.id));
    setValues((current) => ({
      ...current,
      contractId,
      selectedActivities: current.selectedActivities.filter(
        (item) => !incompatibleIds.has(item.id),
      ),
    }));
    setPendingContractChange(null);
    clearErrors('contract_id', 'actividades');
  }

  function addActivity(item) {
    setValues((current) => {
      if (current.selectedActivities.some((activity) => activity.id === item.id)) {
        return current;
      }
      return { ...current, selectedActivities: [...current.selectedActivities, item] };
    });
    clearErrors('actividades');
  }

  function removeActivity(id) {
    setValues((current) => ({
      ...current,
      selectedActivities: current.selectedActivities.filter((item) => item.id !== id),
    }));
    clearErrors('actividades');
  }

  function toggleWorker(id) {
    setValues((current) => ({
      ...current,
      selectedWorkerIds: current.selectedWorkerIds.includes(id)
        ? current.selectedWorkerIds.filter((workerId) => workerId !== id)
        : [...current.selectedWorkerIds, id],
    }));
    clearErrors('trabajadores');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateCaseForm(values, editing);
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    try {
      const payload = buildPayload(values, editing);
      if (editing) {
        const data = await apiRequest(`/cases/${caseData.id}`, {
          method: 'PATCH',
          body: payload,
        });
        navigate(`/admin/casos/${data.case.id}`, {
          replace: true,
          state: { notice: 'Caso actualizado.' },
        });
      } else {
        const data = await apiRequest('/cases', { method: 'POST', body: payload });
        navigate(`/admin/casos/${data.case.id}`, {
          replace: true,
          state: { notice: 'Caso creado.' },
        });
      }
    } catch (error) {
      const mapped = fieldErrorsFrom(error, CASE_FIELD_NAMES);
      if (Object.keys(mapped).length > 0) {
        setErrors((current) => ({ ...current, ...mapped }));
      } else if (error.status === 409) {
        setErrors((current) => ({ ...current, codigo: error.message }));
      } else {
        setFormError(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const cancelTarget = editing ? `/admin/casos/${caseData.id}` : '/admin/casos';
  const cardClass = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm';

  return (
    <>
      <PageHeader
        eyebrow="Casos"
        title={editing ? 'Editar caso' : 'Nuevo caso'}
        description={
          editing
            ? `Actualiza los datos de ${caseData.codigo}.`
            : 'Completa los datos obligatorios y asigna al menos una actividad y un trabajador.'
        }
        actions={
          <Button
            variant="secondary"
            onClick={() => requestNavigate(cancelTarget)}
            disabled={busy}
          >
            {editing ? 'Volver al caso' : 'Volver a casos'}
          </Button>
        }
      />

      {formError ? (
        <Alert className="mb-5">{formError}</Alert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <section className={cardClass}>
          <h2 className="text-base font-semibold text-slate-900">Contrato y código</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <SelectField
              id="case-contract"
              label="Contrato"
              value={values.contractId}
              onChange={handleContractChange}
              error={errors.contract_id}
              hint={
                contracts.length === 0
                  ? 'No hay contratos configurados.'
                  : 'Las actividades deben pertenecer al grupo de búsqueda del contrato.'
              }
              disabled={busy}
              required
            >
              <option value="">Selecciona un contrato</option>
              {contracts.map((contract) => (
                <option key={contract.id} value={String(contract.id)}>
                  {contract.nombre}
                </option>
              ))}
            </SelectField>

            <div className="space-y-2">
              {editing ? (
                <TextField
                  id="case-code"
                  label="Código"
                  value={values.codigo}
                  onChange={(event) => update('codigo', event.target.value)}
                  error={errors.codigo}
                  hint="El código es único; puedes corregirlo si es necesario."
                  maxLength={50}
                  autoComplete="off"
                  disabled={busy}
                  required
                />
              ) : (
                <>
                  <div className="pt-1">
                    <label
                      htmlFor="case-auto-code"
                      className="flex items-start gap-2 text-sm font-medium text-slate-700"
                    >
                      <input
                        id="case-auto-code"
                        type="checkbox"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        checked={values.codeMode === 'auto'}
                        onChange={(event) => {
                          update('codeMode', event.target.checked ? 'auto' : 'manual');
                          clearErrors('codigo');
                        }}
                        disabled={busy}
                      />
                      <span>Generar código automáticamente</span>
                    </label>
                    <p className="mt-1.5 pl-6 text-xs text-slate-500">
                      Se asignará un código único con formato CASO-AAAA-XXXXXX.
                    </p>
                  </div>
                  {values.codeMode === 'manual' ? (
                    <TextField
                      id="case-code"
                      label="Código manual"
                      value={values.codigo}
                      onChange={(event) => update('codigo', event.target.value)}
                      error={errors.codigo}
                      hint="Debe ser único."
                      maxLength={50}
                      autoComplete="off"
                      disabled={busy}
                      required
                    />
                  ) : null}
                </>
              )}
            </div>
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-base font-semibold text-slate-900">Datos del caso</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <TextField
              id="case-name"
              label="Nombre"
              value={values.nombre}
              onChange={(event) => update('nombre', event.target.value)}
              error={errors.nombre}
              maxLength={200}
              autoComplete="off"
              disabled={busy}
              required
            />
            <SelectField
              id="case-status"
              label="Estado"
              value={values.estado}
              onChange={(event) => update('estado', event.target.value)}
              error={errors.estado}
              disabled={busy}
            >
              <option value="abierto">Abierto</option>
              <option value="cerrado">Cerrado</option>
              <option value="cancelado">Cancelado</option>
            </SelectField>
          </div>

          <div className="mt-4">
            <TextField
              id="case-place"
              label="Lugar"
              value={values.lugar}
              onChange={(event) => handleLugarChange(event.target.value)}
              error={errors.lugar}
              hint="Texto libre. Puedes seleccionar una oficina sugerida para vincularla."
              maxLength={255}
              autoComplete="off"
              disabled={busy}
              required
            />
            {errors.office_id ? (
              <p className="mt-1.5 text-sm text-red-600">{errors.office_id}</p>
            ) : null}
            {values.officeId !== null ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
                <span>
                  Oficina vinculada:{' '}
                  <strong className="font-semibold">
                    {values.selectedOffice
                      ? formatOfficeLabel(values.selectedOffice)
                      : `#${values.officeId}`}
                  </strong>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={unlinkOffice}
                  disabled={busy}
                >
                  Quitar vínculo
                </Button>
              </div>
            ) : null}

            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Sugerencias de oficinas
                </p>
                {officeStatus === 'loading' ? (
                  <span className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Spinner className="h-3.5 w-3.5" />
                    Buscando…
                  </span>
                ) : null}
              </div>
              {officeStatus === 'error' ? (
                <div className="px-3 py-3 text-sm text-red-700">
                  No pudimos cargar las oficinas: {officesResult.error || 'revisa tu conexión.'}{' '}
                  <button
                    type="button"
                    onClick={() => setOfficeReloadKey((current) => current + 1)}
                    className="font-semibold underline hover:no-underline"
                  >
                    Reintentar
                  </button>
                </div>
              ) : null}
              {officeStatus === 'ready' && offices.length === 0 ? (
                <p className="px-3 py-3 text-sm text-slate-500">
                  No hay oficinas que coincidan con el lugar escrito.
                </p>
              ) : null}
              {officeStatus === 'ready' && offices.length > 0 ? (
                <ul className="max-h-44 divide-y divide-slate-200 overflow-y-auto">
                  {offices.map((office) => {
                    const linked = values.officeId === office.id;
                    return (
                      <li key={office.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectOffice(office)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition hover:bg-brand-50 ${
                            linked ? 'bg-brand-50 text-brand-900' : 'text-slate-700'
                          }`}
                          disabled={busy}
                        >
                          <span>{formatOfficeLabel(office)}</span>
                          {linked ? (
                            <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-bold text-brand-800 ring-1 ring-brand-200">
                              Vinculada
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </div>

          <div className="mt-4">
            <TextField
              id="case-ref"
              label="Referencia externa"
              value={values.refExterna}
              onChange={(event) => update('refExterna', event.target.value)}
              error={errors.ref_externa}
              hint="Opcional (por ejemplo, INM o BDB)."
              maxLength={100}
              autoComplete="off"
              disabled={busy}
            />
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-base font-semibold text-slate-900">Fechas</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <TextField
              id="case-request-date"
              label="Fecha de solicitud"
              type="date"
              value={values.fechaSolicitud}
              onChange={(event) => update('fechaSolicitud', event.target.value)}
              error={errors.fecha_solicitud}
              disabled={busy}
            />
            <TextField
              id="case-deadline-date"
              label="Fecha límite"
              type="date"
              value={values.fechaLimite}
              onChange={(event) => update('fechaLimite', event.target.value)}
              error={errors.fecha_limite}
              hint={
                editing
                  ? 'En edición no se recalcula automáticamente.'
                  : 'Si la dejas vacía y hay fecha de solicitud, la API calculará solicitud + 10 días.'
              }
              disabled={busy}
            />
            <TextField
              id="case-close-date"
              label="Fecha de cierre"
              type="date"
              value={values.fechaCierre}
              onChange={(event) => update('fechaCierre', event.target.value)}
              error={errors.fecha_cierre}
              disabled={busy}
            />
            <TextField
              id="case-manager-close-date"
              label="Fecha de cierre por gestora"
              type="date"
              value={values.fechaCierreGestora}
              onChange={(event) => update('fechaCierreGestora', event.target.value)}
              error={errors.fecha_cierre_gestora}
              disabled={busy}
            />
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-base font-semibold text-slate-900">Actividades</h2>
          <p className="mt-1 text-sm text-slate-500">
            Selecciona una o varias actividades del mismo grupo de búsqueda del contrato.
          </p>

          <div className="mt-4">
            <TextField
              id="case-activity-search"
              label="Buscar actividades"
              value={activityQuery}
              onChange={(event) => {
                setActivityQuery(event.target.value);
                clearErrors('actividades');
              }}
              disabled={!selectedContract || busy}
              hint={
                selectedContract
                  ? 'Desde 1 carácter se busca por código. Con 4 o más, también por descripción. La coma y el punto se equivalen.'
                  : 'Selecciona un contrato para buscar actividades.'
              }
              autoComplete="off"
            />
          </div>

          {errors.actividades ? (
            <p className="mt-2 text-sm text-red-600">{errors.actividades}</p>
          ) : null}

          <div className="mt-3">
            {!selectedContract ? (
              <p className="text-sm text-slate-500">
                Selecciona un contrato para habilitar la búsqueda de actividades.
              </p>
            ) : null}
            {selectedContract && !trimmedActivityQuery ? (
              <p className="text-sm text-slate-500">
                Escribe al menos un carácter para buscar actividades.
              </p>
            ) : null}
            {selectedContract && trimmedActivityQuery && activityStatus === 'loading' ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-500"
              >
                <Spinner className="h-4 w-4" />
                Buscando actividades…
              </div>
            ) : null}
            {selectedContract && trimmedActivityQuery && activityStatus === 'error' ? (
              <Alert>
                No pudimos buscar actividades: {activitiesResult.error || 'revisa tu conexión.'}{' '}
                <button
                  type="button"
                  onClick={() => setActivityReloadKey((current) => current + 1)}
                  className="font-semibold underline hover:no-underline"
                >
                  Reintentar
                </button>
              </Alert>
            ) : null}
            {selectedContract &&
            trimmedActivityQuery &&
            activityStatus === 'ready' &&
            sortedActivities.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-500">
                No hay actividades que coincidan con la búsqueda.
              </p>
            ) : null}
            {selectedContract &&
            trimmedActivityQuery &&
            activityStatus === 'ready' &&
            sortedActivities.length > 0 ? (
              <ul
                aria-label="Resultados de actividades"
                className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200"
              >
                {sortedActivities.map((item) => {
                  const selected = selectedActivityIds.has(item.id);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-700">
                            {item.codigo}
                          </span>
                          {isExactCodeMatch(item.codigo, activitiesResult.query) ? (
                            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800 ring-1 ring-brand-200">
                              Coincidencia exacta
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm font-medium text-slate-800">{item.descripcion}</p>
                        <p className="text-xs text-slate-500">
                          {item.categoria} · {item.unidad} · {item.contrato?.nombre ?? '—'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={selected ? 'secondary' : 'primary'}
                        disabled={selected || busy}
                        onClick={() => addActivity(item)}
                        aria-label={
                          selected
                            ? `Actividad ${item.codigo} ya agregada`
                            : `Agregar actividad ${item.codigo}: ${item.descripcion}`
                        }
                      >
                        {selected ? 'Agregada' : 'Agregar'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <div className="mt-5">
            <h3 className="text-sm font-semibold text-slate-800">
              Actividades seleccionadas ({values.selectedActivities.length})
            </h3>
            {values.selectedActivities.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-500">
                Aún no has agregado actividades.
              </p>
            ) : (
              <ul
                aria-label="Actividades seleccionadas"
                className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200"
              >
                {values.selectedActivities.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {item.codigo}
                        </span>
                        {item.activo === false ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                            Inactiva
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-slate-800">{item.descripcion}</p>
                      <p className="text-xs text-slate-500">
                        {item.categoria} · {item.unidad} · {item.contrato?.nombre ?? '—'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => removeActivity(item.id)}
                      disabled={busy}
                      aria-label={`Quitar actividad ${item.codigo}: ${item.descripcion}`}
                    >
                      Quitar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={cardClass}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Trabajadores</h2>
            <p className="text-sm text-slate-500">
              Seleccionados: {values.selectedWorkerIds.length}
            </p>
          </div>
          <p className="mt-1 text-sm text-slate-500">Debes asignar al menos un trabajador activo.</p>

          {workers.length === 0 ? (
            <Alert variant="info" className="mt-4">
              No hay trabajadores registrados.{' '}
              <Link to="/admin/trabajadores" className="font-semibold underline">
                Crea un trabajador
              </Link>{' '}
              para poder asignarlo.
            </Alert>
          ) : (
            <fieldset className="mt-4">
              <legend className="sr-only">Trabajadores</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {workers.map((worker) => {
                  const assignedInitially = initialValues.selectedWorkerIds.includes(worker.id);
                  const disabled = busy || (!worker.activo && !assignedInitially);
                  const checked = values.selectedWorkerIds.includes(worker.id);
                  return (
                    <label
                      key={worker.id}
                      htmlFor={`case-worker-${worker.id}`}
                      className={`flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm ${
                        disabled
                          ? 'bg-slate-50 text-slate-400'
                          : 'cursor-pointer bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        id={`case-worker-${worker.id}`}
                        type="checkbox"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleWorker(worker.id)}
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{worker.nombre}</span>
                        <span className="block text-xs text-slate-500">
                          {worker.activo
                            ? 'Activo'
                            : assignedInitially
                              ? 'Inactivo · asignado actualmente'
                              : 'Inactivo'}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          {errors.trabajadores ? (
            <p className="mt-2 text-sm text-red-600">{errors.trabajadores}</p>
          ) : null}
        </section>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            onClick={() => requestNavigate(cancelTarget)}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear caso'}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingContractChange)}
        title="Cambiar contrato del caso"
        description={
          pendingContractChange ? (
            <>
              <p>
                El contrato seleccionado es{' '}
                <strong className="font-semibold text-slate-800">
                  {pendingContractChange.contract.nombre}
                </strong>
                . Estas actividades no pertenecen a su grupo de búsqueda y se quitarán si continúas:
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {pendingContractChange.incompatible.map((item) => (
                  <li key={item.id}>
                    <strong className="font-semibold text-slate-800">{item.codigo}</strong> ·{' '}
                    {item.descripcion}
                  </li>
                ))}
              </ul>
              <p>Las demás actividades se conservarán. Si cancelas, no cambia nada.</p>
            </>
          ) : null
        }
        confirmLabel="Quitar actividades y cambiar contrato"
        variant="danger"
        onConfirm={confirmContractChange}
        onCancel={() => setPendingContractChange(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingNavigation)}
        title="Cambios sin guardar"
        description="Si sales ahora se perderán los cambios que no has guardado."
        confirmLabel="Salir sin guardar"
        variant="danger"
        onConfirm={() => {
          const destination = pendingNavigation;
          setPendingNavigation(null);
          navigate(destination);
        }}
        onCancel={() => setPendingNavigation(null)}
      />
    </>
  );
}

export default function CaseFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${id ?? 'nuevo'}\u0000${reloadKey}`;
  const [result, setResult] = useState({
    key: null,
    status: 'loading',
    contracts: [],
    workers: [],
    caseData: null,
    error: '',
    errorStatus: 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const requests = [
      apiRequest('/contracts', { signal: controller.signal }),
      apiRequest('/workers', { signal: controller.signal }),
    ];
    if (editing) {
      requests.push(apiRequest(`/cases/${id}`, { signal: controller.signal }));
    }

    Promise.all(requests)
      .then(([contractsData, workersData, caseResponse]) => {
        if (active) {
          setResult({
            key: requestKey,
            status: 'ready',
            contracts: contractsData.contracts,
            workers: workersData.workers,
            caseData: editing ? caseResponse.case : null,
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
            contracts: [],
            workers: [],
            caseData: null,
            error: error.message,
            errorStatus: error.status ?? 0,
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [editing, id, requestKey]);

  const status = result.key === requestKey ? result.status : 'loading';
  const errorStatus = result.key === requestKey ? result.errorStatus : 0;
  const loadError = result.key === requestKey ? result.error : '';

  if (status === 'loading') {
    return (
      <>
        <PageHeader
          eyebrow="Casos"
          title={editing ? 'Editar caso' : 'Nuevo caso'}
          description="Preparando la información necesaria para el formulario."
        />
        <PageLoader label="Cargando datos del formulario…" />
      </>
    );
  }

  if (status === 'error' && errorStatus === 404) {
    return (
      <EmptyState
        title="Caso no encontrado"
        description="El caso no existe o fue eliminado."
        action={<Button onClick={() => navigate('/admin/casos')}>Volver a casos</Button>}
      />
    );
  }

  if (status === 'error') {
    return (
      <>
        <PageHeader
          eyebrow="Casos"
          title={editing ? 'Editar caso' : 'Nuevo caso'}
        />
        <ErrorPanel
          title="No pudimos preparar el formulario"
          message={loadError || 'Ocurrió un error inesperado.'}
          onRetry={() => setReloadKey((current) => current + 1)}
        />
      </>
    );
  }

  return (
    <CaseForm
      key={editing ? `edit-${result.caseData.id}` : 'create'}
      editing={editing}
      caseData={result.caseData}
      contracts={result.contracts}
      workers={result.workers}
    />
  );
}
