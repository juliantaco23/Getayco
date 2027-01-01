import { useEffect, useRef, useState } from 'react';
import Button from './Button.jsx';
import CaseDocumentTemplate from './CaseDocumentTemplate.jsx';
import { Alert, ErrorPanel, PageLoader } from './Feedback.jsx';
import { SelectField, TextField } from './FormControls.jsx';
import Modal, { ConfirmDialog } from './Modal.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import {
  buildCaseDocument,
  caseDocumentFileName,
} from '../lib/caseDocument.js';
import { exportCaseDocument } from '../lib/caseDocumentExport.js';
import { formatBogotaDateTime, formatQuantity } from '../lib/format.js';
import { fieldErrorsFrom } from '../lib/validation.js';

const CORRECTION_FIELDS = ['catalog_item_id', 'cantidad'];

function validateCorrectionQuantity(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) {
    return 'La cantidad es obligatoria.';
  }
  if (!/^\d{1,10}(\.\d{1,2})?$/u.test(text)) {
    return 'Ingresa una cantidad mayor que cero con hasta 2 decimales.';
  }
  if (/^0+(\.0{1,2})?$/u.test(text)) {
    return 'La cantidad debe ser mayor que cero.';
  }
  return '';
}

function fileContentUrl(caseId, sessionId, fileId) {
  return `/api/cases/${caseId}/sessions/${sessionId}/files/${fileId}/content`;
}

function CorrectSessionModal({ caseId, session, activities, onClose, onSaved }) {
  const [activityId, setActivityId] = useState(String(session.actividad?.id ?? ''));
  const [quantity, setQuantity] = useState(session.cantidad ?? '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedActivity = activities.find(
    (activity) => String(activity.id) === activityId,
  );

  function clearError(field) {
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: '' }));
    }
    if (formError) {
      setFormError('');
    }
  }

  async function handleSubmit(event) {
    if (event) {
      event.preventDefault();
    }
    const nextErrors = {};
    if (!activityId) {
      nextErrors.catalog_item_id = 'Selecciona una actividad.';
    }
    const quantityError = validateCorrectionQuantity(quantity);
    if (quantityError) {
      nextErrors.cantidad = quantityError;
    }
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    try {
      const data = await apiRequest(`/cases/${caseId}/sessions/${session.id}`, {
        method: 'PATCH',
        body: {
          catalog_item_id: Number(activityId),
          cantidad: quantity.trim().replace(',', '.'),
        },
      });
      onSaved(data.session);
    } catch (error) {
      const mapped = fieldErrorsFrom(error, CORRECTION_FIELDS);
      if (Object.keys(mapped).length > 0) {
        setErrors(mapped);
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
      title="Corregir sesión"
      description={`${session.trabajador?.nombre ?? 'Trabajador'} · ${formatBogotaDateTime(session.created_at)}`}
      busy={busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar corrección'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? <Alert>{formError}</Alert> : null}
        <SelectField
          id="correction-activity"
          label="Actividad"
          value={activityId}
          onChange={(event) => {
            setActivityId(event.target.value);
            clearError('catalog_item_id');
          }}
          error={errors.catalog_item_id}
          disabled={busy}
          required
        >
          <option value="">Selecciona una actividad</option>
          {activities.map((activity) => (
            <option key={activity.id} value={String(activity.id)}>
              {activity.codigo} · {activity.descripcion} ({activity.unidad})
            </option>
          ))}
        </SelectField>
        <TextField
          id="correction-quantity"
          label="Cantidad"
          value={quantity}
          onChange={(event) => {
            setQuantity(event.target.value);
            clearError('cantidad');
          }}
          error={errors.cantidad}
          hint={
            selectedActivity
              ? `Unidad de la actividad: ${selectedActivity.unidad}`
              : 'Selecciona la actividad para conocer la unidad.'
          }
          inputMode="decimal"
          autoComplete="off"
          disabled={busy}
          required
        />
        <p className="text-xs leading-5 text-slate-500">
          Se conservarán los valores anteriores, quién hizo la corrección y la fecha. Solo se
          puede corregir la actividad o la cantidad de una sesión enviada no anulada.
        </p>
      </form>
    </Modal>
  );
}

function SessionFiles({ caseId, session }) {
  if (session.archivos.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 flex flex-wrap items-start gap-3">
      {session.archivos.map((file) => {
        const url = fileContentUrl(caseId, session.id, file.id);
        if (file.tipo === 'foto') {
          return (
            <a
              key={file.id}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label={`Abrir foto ${file.id}`}
            >
              <img
                src={url}
                alt={`Foto ${file.id} de la sesión`}
                loading="lazy"
                className="h-24 w-24 object-cover"
              />
            </a>
          );
        }
        return (
          <div key={file.id} className="min-w-56">
            <p className="mb-1 text-xs font-medium text-slate-500">Audio de novedad</p>
            <audio
              controls
              preload="none"
              src={url}
              aria-label={`Audio ${file.id} de la sesión`}
              className="h-9 w-64 max-w-full"
            />
          </div>
        );
      })}
    </div>
  );
}

function SessionCorrections({ corrections }) {
  if (corrections.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Historial de correcciones
      </h3>
      <ol className="mt-2 space-y-2">
        {corrections.map((correction) => (
          <li key={correction.id} className="text-xs leading-5 text-slate-600">
            <span className="font-semibold text-slate-700">
              {correction.corregida_por?.username ?? 'Usuario'}
            </span>{' '}
            ·{' '}
            <time dateTime={correction.corregida_at}>
              {formatBogotaDateTime(correction.corregida_at)}
            </time>
            <span className="block break-words [overflow-wrap:anywhere]">
              {correction.anterior.descripcion} ({correction.anterior.codigo}) ·{' '}
              {formatQuantity(correction.anterior.cantidad)} {correction.anterior.unidad} →{' '}
              {correction.nueva.descripcion} ({correction.nueva.codigo}) ·{' '}
              {formatQuantity(correction.nueva.cantidad)} {correction.nueva.unidad}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function SessionCard({ caseId, session, onCorrect, onVoid }) {
  return (
    <li
      className={`rounded-xl border p-4 ${
        session.anulada
          ? 'border-slate-200 bg-slate-50'
          : 'border-slate-200 bg-white shadow-sm'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              {session.trabajador?.nombre ?? 'Trabajador no disponible'}
            </span>
            {session.anulada ? (
              <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                Anulada
              </span>
            ) : null}
            {session.tiene_novedad ? (
              <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                Con novedad
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-700">
            <span className="font-mono text-xs font-semibold text-slate-600">
              {session.actividad?.codigo ?? '—'}
            </span>{' '}
            · {session.actividad?.descripcion ?? 'Sin actividad'}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-semibold tabular-nums text-slate-800">
              {formatQuantity(session.cantidad)}
            </span>{' '}
            {session.unidad} ·{' '}
            <time dateTime={session.created_at}>{formatBogotaDateTime(session.created_at)}</time>
          </p>
          {session.anulada ? (
            <p className="mt-1 text-xs text-slate-500">
              Anulada por {session.anulada_por?.username ?? 'usuario'} el{' '}
              {formatBogotaDateTime(session.anulada_at)}
            </p>
          ) : null}
        </div>
        {!session.anulada ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => onCorrect(session)}>
              Corregir
            </Button>
            <Button variant="dangerOutline" size="sm" onClick={() => onVoid(session)}>
              Anular
            </Button>
          </div>
        ) : null}
      </div>

      <SessionFiles caseId={caseId} session={session} />
      <SessionCorrections corrections={session.correcciones} />
    </li>
  );
}

export default function CaseSessionsSection({ caseDetail }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [correcting, setCorrecting] = useState(null);
  const [voiding, setVoiding] = useState(null);
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState('');
  const [exporting, setExporting] = useState(null);
  const [documentError, setDocumentError] = useState('');
  const documentRef = useRef(null);

  const requestKey = `${caseDetail.id}\u0000${reloadKey}`;
  const [result, setResult] = useState({
    key: null,
    status: 'loading',
    sessions: [],
    totals: [],
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest(`/cases/${caseDetail.id}/sessions`, { signal: controller.signal })
      .then((data) => {
        if (active) {
          setResult({
            key: requestKey,
            status: 'ready',
            sessions: data.sessions,
            totals: data.totals,
            error: '',
          });
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setResult({
            key: requestKey,
            status: 'error',
            sessions: [],
            totals: [],
            error: error.message,
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [caseDetail.id, requestKey]);

  const status = result.key === requestKey ? result.status : 'loading';
  const sessions = result.key === requestKey ? result.sessions : [];
  const totals = result.key === requestKey ? result.totals : [];
  const loadError = result.key === requestKey ? result.error : '';

  const documentModel =
    status === 'ready' ? buildCaseDocument({ caseDetail, sessions }) : null;

  function refresh(message) {
    if (message) {
      setNotice(message);
    }
    setReloadKey((current) => current + 1);
  }

  async function handleExport(format) {
    setExporting(format);
    setDocumentError('');
    try {
      await exportCaseDocument({
        node: documentRef.current,
        format,
        fileName: caseDocumentFileName(caseDetail.codigo, format),
      });
    } catch {
      setDocumentError('No fue posible generar el documento. Intenta de nuevo.');
    } finally {
      setExporting(null);
    }
  }

  async function confirmVoid() {
    if (!voiding) {
      return;
    }
    setVoidBusy(true);
    setVoidError('');
    try {
      await apiRequest(`/cases/${caseDetail.id}/sessions/${voiding.id}/void`, {
        method: 'POST',
      });
      setVoiding(null);
      refresh('Sesión anulada. Se conserva el registro y deja de sumar en los totales.');
    } catch (error) {
      setVoidError(error.message);
    } finally {
      setVoidBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Sesiones enviadas ({sessions.length})
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Solo se muestran sesiones enviadas. Las anuladas se conservan, pero no suman en los
            totales.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExport('png')}
            disabled={status !== 'ready' || exporting !== null}
          >
            {exporting === 'png' ? 'Generando…' : 'Documento PNG'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExport('jpg')}
            disabled={status !== 'ready' || exporting !== null}
          >
            {exporting === 'jpg' ? 'Generando…' : 'Documento JPG'}
          </Button>
        </div>
      </div>

      {notice ? (
        <Alert variant="success" className="mt-4">
          {notice}
        </Alert>
      ) : null}
      {documentError ? (
        <Alert className="mt-4">{documentError}</Alert>
      ) : null}

      {status === 'loading' ? (
        <PageLoader label="Cargando sesiones…" />
      ) : null}

      {status === 'error' ? (
        <div className="mt-4">
          <ErrorPanel
            title="No pudimos cargar las sesiones"
            message={loadError || 'Ocurrió un error inesperado.'}
            onRetry={() => refresh()}
          />
        </div>
      ) : null}

      {status === 'ready' ? (
        <>
          {sessions.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Sin sesiones enviadas.</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {sessions.map((session) => (
                <SessionCard
                  key={session.id}
                  caseId={caseDetail.id}
                  session={session}
                  onCorrect={setCorrecting}
                  onVoid={(target) => {
                    setVoidError('');
                    setVoiding(target);
                  }}
                />
              ))}
            </ul>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5">
            <h3 className="text-base font-semibold text-slate-900">
              Totales por actividad y unidad
            </h3>
            {totals.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Sin cantidades para totalizar.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Código
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Actividad
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Unidad
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {totals.map((total) => (
                      <tr key={`${total.catalog_item_id}-${total.unidad}`}>
                        <td className="whitespace-nowrap py-2.5 pr-4 font-mono text-xs font-semibold text-slate-700">
                          {total.codigo}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-800">{total.descripcion}</td>
                        <td className="whitespace-nowrap py-2.5 pr-4 text-slate-600">
                          {total.unidad}
                        </td>
                        <td className="whitespace-nowrap py-2.5 text-right font-semibold tabular-nums text-slate-900">
                          {formatQuantity(total.cantidad)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: '-10000px',
              top: 0,
              pointerEvents: 'none',
            }}
          >
            <CaseDocumentTemplate ref={documentRef} document={documentModel} />
          </div>
        </>
      ) : null}

      {correcting ? (
        <CorrectSessionModal
          key={correcting.id}
          caseId={caseDetail.id}
          session={correcting}
          activities={caseDetail.actividades ?? []}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null);
            refresh('Sesión corregida.');
          }}
        />
      ) : null}

      {voiding ? (
        <ConfirmDialog
          open
          title="Anular sesión"
          description={
            <>
              La sesión de{' '}
              <strong className="font-semibold text-slate-800">
                {voiding.trabajador?.nombre ?? 'Trabajador'}
              </strong>{' '}
              ({voiding.actividad?.descripcion ?? 'Sin actividad'} ·{' '}
              {formatQuantity(voiding.cantidad)} {voiding.unidad}) se marcará como anulada. No se
              borrará, pero dejará de sumar en los totales y ya no se podrá corregir. Esta acción
              no se puede deshacer.
            </>
          }
          confirmLabel="Anular sesión"
          variant="danger"
          busy={voidBusy}
          error={voidError}
          onConfirm={confirmVoid}
          onCancel={() => {
            if (!voidBusy) {
              setVoiding(null);
              setVoidError('');
            }
          }}
        />
      ) : null}
    </section>
  );
}
