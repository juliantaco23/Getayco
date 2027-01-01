import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import {
  Alert,
  EmptyState,
  ErrorPanel,
  PageLoader,
  Spinner,
} from '../components/Feedback.jsx';
import { PasswordField, TextField } from '../components/FormControls.jsx';
import { apiRequest } from '../lib/api.js';
import { formatDateOnly } from '../lib/format.js';
import { fieldErrorsFrom, validatePin, validateWorkerName } from '../lib/validation.js';
import AudioRecorder from './AudioRecorder.jsx';
import {
  MAX_AUDIO_SECONDS,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  compressImageFile,
  newUuid,
  revokePreviewUrl,
} from './media.js';

const FLOW_WITHOUT_ACTIVITY = ['caso', 'cantidad', 'fotos', 'novedad', 'resumen'];
const FLOW_WITH_ACTIVITY = ['caso', 'actividad', 'cantidad', 'fotos', 'novedad', 'resumen'];

function waitText(seconds) {
  if (!seconds) {
    return '';
  }
  if (seconds < 60) {
    return ` Podrás intentarlo de nuevo en ${seconds} segundos.`;
  }
  const minutes = Math.ceil(seconds / 60);
  return ` Podrás intentarlo de nuevo en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`;
}

export function validateCampoQuantity(value) {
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

export function isPermanentFailure(error) {
  const status = Number(error?.status ?? 0);
  return (
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 408 &&
    status !== 429
  );
}

function normalizeQuantity(value) {
  return String(value ?? '').trim().replace(',', '.');
}

function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function CampoBrand() {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-brand-700 text-lg font-black text-white shadow-md shadow-brand-900/15 ring-1 ring-brand-700/20"
      >
        G
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-base font-extrabold tracking-tight text-slate-900">Getayco</span>
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
          Trabajo de campo
        </span>
      </span>
    </div>
  );
}

function SummaryRow({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm leading-6 text-slate-800">{children}</dd>
    </div>
  );
}

function StepHeading({ title, question, hint }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
      {question ? <p className="mt-1.5 text-sm leading-6 text-slate-600">{question}</p> : null}
      {hint ? <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p> : null}
    </div>
  );
}

async function uploadSessionFile(sessionId, { key, tipo, blob, filename }) {
  const formData = new FormData();
  formData.append('tipo', tipo);
  formData.append('archivo', blob, filename);
  return apiRequest(`/work-sessions/${sessionId}/files`, {
    method: 'POST',
    formData,
    headers: { 'Idempotency-Key': key },
  });
}

export default function CampoPage() {
  const [step, setStep] = useState('login');
  const [worker, setWorker] = useState(null);
  const [reauth, setReauth] = useState(null);
  const [loginValues, setLoginValues] = useState({ nombre: '', pin: '' });
  const [loginErrors, setLoginErrors] = useState({});
  const [loginFormError, setLoginFormError] = useState('');
  const [loginNotice, setLoginNotice] = useState(null);
  const [loginBusy, setLoginBusy] = useState(false);

  const [casesState, setCasesState] = useState({
    status: 'idle',
    items: [],
    error: '',
  });
  const [caseError, setCaseError] = useState('');
  const [selectedCase, setSelectedCase] = useState(null);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [photos, setPhotos] = useState([]);
  const [audio, setAudio] = useState(null);
  const [hasNovelty, setHasNovelty] = useState(null);
  const [errors, setErrors] = useState({});
  const [photoError, setPhotoError] = useState('');
  const [processingPhotos, setProcessingPhotos] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState('');
  const [submitError, setSubmitError] = useState(null);
  const [sentReport, setSentReport] = useState(null);

  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const clientUuidRef = useRef(null);
  const casesRequestRef = useRef(0);
  const photosRef = useRef(photos);
  const audioRef = useRef(audio);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    audioRef.current = audio;
  }, [audio]);

  useEffect(
    () => () => {
      for (const photo of photosRef.current) {
        revokePreviewUrl(photo.previewUrl);
      }
      if (audioRef.current?.previewUrl) {
        revokePreviewUrl(audioRef.current.previewUrl);
      }
    },
    [],
  );

  function clearError(field) {
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: '' }));
    }
  }

  function invalidateSubmissionIdentity() {
    clientUuidRef.current = null;
    if (submitError) {
      setSubmitError(null);
    }
  }

  function clearDependentData() {
    for (const photo of photos) {
      revokePreviewUrl(photo.previewUrl);
    }
    if (audio?.previewUrl) {
      revokePreviewUrl(audio.previewUrl);
    }
    setPhotos([]);
    setAudio(null);
    setSelectedActivity(null);
    setQuantity('');
    setHasNovelty(null);
    setErrors({});
    setPhotoError('');
    setSubmitError(null);
    setSubmitProgress('');
    clientUuidRef.current = null;
  }

  function clearDraftData() {
    setSelectedCase(null);
    setCaseError('');
    clearDependentData();
  }

  function handleSessionExpired({ workerId, workerName, resumeStep }) {
    setReauth({ workerId, resumeStep });
    setLoginValues({ nombre: workerName ?? '', pin: '' });
    setLoginErrors({});
    setLoginFormError('');
    setLoginNotice({
      variant: 'info',
      text: 'Tu sesión venció. Ingresa de nuevo para continuar.',
    });
    setStep('login');
  }

  async function loadCases(workerId, workerName) {
    const requestId = casesRequestRef.current + 1;
    casesRequestRef.current = requestId;
    setCasesState({ status: 'loading', items: [], error: '' });
    try {
      const items = [];
      let offset = 0;
      while (true) {
        const data = await apiRequest(`/cases?estado=abierto&limit=100&offset=${offset}`);
        if (requestId !== casesRequestRef.current) {
          return;
        }
        const page = data?.cases ?? [];
        items.push(...page);
        offset = items.length;
        const total = Number(data?.total ?? items.length);
        if (page.length === 0 || offset >= total) {
          break;
        }
      }
      if (requestId !== casesRequestRef.current) {
        return;
      }
      setCasesState({ status: 'ready', items, error: '' });
    } catch (error) {
      if (requestId !== casesRequestRef.current) {
        return;
      }
      if (error?.status === 401) {
        handleSessionExpired({ workerId, workerName, resumeStep: 'caso' });
        return;
      }
      setCasesState({
        status: 'error',
        items: [],
        error: error?.message || 'No pudimos cargar los casos.',
      });
    }
  }

  async function submitReport(activeWorker) {
    if (submitting || !activeWorker || !selectedCase || !selectedActivity) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setSubmitProgress('Creando reporte…');

    const clientUuid = clientUuidRef.current ?? newUuid();
    clientUuidRef.current = clientUuid;

    try {
      const created = await apiRequest('/work-sessions', {
        method: 'POST',
        body: {
          client_uuid: clientUuid,
          case_id: selectedCase.id,
          catalog_item_id: selectedActivity.id,
          cantidad: normalizeQuantity(quantity),
          tiene_novedad: hasNovelty === true,
        },
      });
      const sessionId = created.session.id;

      for (let index = 0; index < photos.length; index += 1) {
        const photo = photos[index];
        setSubmitProgress(`Subiendo foto ${index + 1} de ${photos.length}…`);
        await uploadSessionFile(sessionId, {
          key: photo.key,
          tipo: 'foto',
          blob: photo.blob,
          filename: 'foto.jpg',
        });
      }

      if (hasNovelty) {
        setSubmitProgress('Subiendo audio de la novedad…');
        await uploadSessionFile(sessionId, {
          key: audio.key,
          tipo: 'audio',
          blob: audio.blob,
          filename: audio.mime === 'audio/mp4' ? 'audio.mp4' : 'audio.webm',
        });
      }

      setSubmitProgress('Enviando reporte…');
      await apiRequest(`/work-sessions/${sessionId}/submit`, { method: 'POST' });

      setSentReport({
        caseName: selectedCase.nombre,
        caseCode: selectedCase.codigo,
        activityDescription: selectedActivity.descripcion,
        quantity: quantity.trim(),
        unit: selectedActivity.unidad,
        photosCount: photos.length,
        hasNovelty: hasNovelty === true,
      });
      setReauth(null);
      clearDraftData();
      setStep('confirmacion');
    } catch (error) {
      if (error?.status === 401) {
        handleSessionExpired({
          workerId: activeWorker.id,
          workerName: activeWorker.nombre,
          resumeStep: 'resumen',
        });
        return;
      }
      if (isPermanentFailure(error)) {
        setSubmitError({
          kind: 'permanent',
          message: error?.message || 'El servidor rechazó el reporte.',
        });
      } else {
        setSubmitError({
          kind: 'retry',
          message: error?.message || 'No pudimos enviar el reporte.',
        });
      }
    } finally {
      setSubmitting(false);
      setSubmitProgress('');
    }
  }

  function updateLogin(field, value) {
    setLoginValues((current) => ({ ...current, [field]: value }));
    if (loginErrors[field]) {
      setLoginErrors((current) => ({ ...current, [field]: '' }));
    }
    if (loginFormError) {
      setLoginFormError('');
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const nameError = validateWorkerName(loginValues.nombre);
    if (nameError) {
      nextErrors.nombre = nameError;
    }
    const pinError = validatePin(loginValues.pin);
    if (pinError) {
      nextErrors.pin = pinError;
    }
    setLoginErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setLoginBusy(true);
    setLoginFormError('');
    try {
      const data = await apiRequest('/auth/worker-login', {
        method: 'POST',
        body: { nombre: loginValues.nombre.trim(), pin: loginValues.pin },
        auth: false,
      });
      const logged = data.worker;
      const pending = reauth;
      const sameWorker = Boolean(pending && logged.id === pending.workerId);
      const canResumeSubmission = Boolean(
        sameWorker &&
          pending.resumeStep === 'resumen' &&
          selectedCase &&
          selectedActivity &&
          hasNovelty !== null &&
          photos.length > 0 &&
          (!hasNovelty || audio),
      );

      setLoginValues({ nombre: '', pin: '' });
      setLoginErrors({});
      setLoginFormError('');
      setLoginNotice(null);
      setReauth(null);
      setWorker(logged);

      if (canResumeSubmission) {
        setStep('resumen');
        void submitReport(logged);
        return;
      }

      if (!sameWorker || pending.resumeStep === 'resumen') {
        clearDraftData();
      }

      setStep('caso');
      void loadCases(logged.id, logged.nombre);
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error, ['nombre', 'pin']);
      if (Object.keys(fieldErrors).length > 0) {
        setLoginErrors(fieldErrors);
      } else {
        setLoginFormError(`${error?.message ?? 'No pudimos iniciar sesión.'}${waitText(error?.retryAfterSeconds)}`);
      }
    } finally {
      setLoginBusy(false);
    }
  }

  function selectCase(caseItem) {
    const activities = caseItem.actividades ?? [];
    if (activities.length === 0) {
      setCaseError('Este caso no tiene actividades disponibles.');
      return;
    }
    const changingCase = Boolean(selectedCase && selectedCase.id !== caseItem.id);
    if (changingCase) {
      clearDependentData();
    }
    setCaseError('');
    setSelectedCase(caseItem);
    setErrors({});
    if (activities.length === 1) {
      setSelectedActivity(activities[0]);
      setStep('cantidad');
      return;
    }
    if (
      changingCase ||
      !selectedActivity ||
      !activities.some((activity) => activity.id === selectedActivity.id)
    ) {
      setSelectedActivity(null);
    }
    setStep('actividad');
  }

  function selectActivity(activity) {
    if (selectedActivity?.id !== activity.id) {
      invalidateSubmissionIdentity();
    }
    setSelectedActivity(activity);
    clearError('actividad');
  }

  function handleQuantityChange(value) {
    if (value !== quantity) {
      invalidateSubmissionIdentity();
    }
    setQuantity(value);
    clearError('cantidad');
  }

  async function handlePhotoFiles(fileList) {
    if (processingPhotos) {
      return;
    }
    const files = Array.from(fileList ?? []);
    if (files.length === 0) {
      return;
    }
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`Ya tienes ${MAX_PHOTOS} fotos, el máximo permitido.`);
      return;
    }
    const acceptedFiles = files.slice(0, remaining);
    const limitMessage =
      files.length > remaining ? `Solo puedes agregar hasta ${MAX_PHOTOS} fotos.` : '';

    setProcessingPhotos(true);
    setPhotoError('');
    const added = [];
    let processError = '';
    for (const file of acceptedFiles) {
      try {
        const compressed = await compressImageFile(file);
        if (compressed.blob.size > MAX_PHOTO_BYTES) {
          throw new Error('La foto no puede superar 10 MB.');
        }
        added.push({
          key: newUuid(),
          blob: compressed.blob,
          previewUrl: compressed.previewUrl,
        });
      } catch (error) {
        processError =
          error?.message || 'No pudimos procesar una de las fotos. Intenta con otra.';
      }
    }

    if (added.length > 0) {
      invalidateSubmissionIdentity();
      setPhotos((current) => {
        const room = MAX_PHOTOS - current.length;
        const accepted = added.slice(0, room);
        for (const rejected of added.slice(room)) {
          revokePreviewUrl(rejected.previewUrl);
        }
        return [...current, ...accepted];
      });
      clearError('fotos');
      setPhotoError('');
    }
    if (processError) {
      setPhotoError(processError);
    } else if (limitMessage) {
      setPhotoError(limitMessage);
    }
    setProcessingPhotos(false);
  }

  function removePhoto(key) {
    const target = photos.find((photo) => photo.key === key);
    if (target) {
      revokePreviewUrl(target.previewUrl);
    }
    setPhotos((current) => current.filter((photo) => photo.key !== key));
    invalidateSubmissionIdentity();
  }

  function handleNoveltyChange(value) {
    if (value !== hasNovelty) {
      invalidateSubmissionIdentity();
    }
    setHasNovelty(value);
    clearError('novedad');
    if (value === false && audio) {
      revokePreviewUrl(audio.previewUrl);
      setAudio(null);
    }
  }

  function handleAudioRecorded(recorded) {
    if (audio?.previewUrl) {
      revokePreviewUrl(audio.previewUrl);
    }
    invalidateSubmissionIdentity();
    setAudio(recorded);
    clearError('novedad');
  }

  function handleAudioRemove() {
    if (audio?.previewUrl) {
      revokePreviewUrl(audio.previewUrl);
    }
    setAudio(null);
    invalidateSubmissionIdentity();
  }

  function goNextFromActivity() {
    if (!selectedActivity) {
      setErrors({ actividad: 'Selecciona una actividad.' });
      return;
    }
    setErrors({});
    setStep('cantidad');
  }

  function goNextFromQuantity() {
    const error = validateCampoQuantity(quantity);
    if (error) {
      setErrors({ cantidad: error });
      return;
    }
    setErrors({});
    setStep('fotos');
  }

  function goNextFromPhotos() {
    if (processingPhotos) {
      return;
    }
    if (photos.length === 0) {
      setErrors({ fotos: 'Agrega al menos una foto.' });
      return;
    }
    if (photos.length > MAX_PHOTOS) {
      setErrors({ fotos: `El máximo es ${MAX_PHOTOS} fotos.` });
      return;
    }
    setErrors({});
    setStep('novedad');
  }

  function goNextFromNovelty() {
    if (hasNovelty === null) {
      setErrors({ novedad: 'Indica si hubo novedad.' });
      return;
    }
    if (hasNovelty && !audio) {
      setErrors({ novedad: 'Debes grabar el audio de la novedad.' });
      return;
    }
    setErrors({});
    setStep('resumen');
  }

  function goBackFromSummary() {
    setSubmitError(null);
    setStep('novedad');
  }

  function discardReport() {
    if (submitting) {
      return;
    }
    clearDraftData();
    setStep('caso');
    if (worker) {
      void loadCases(worker.id, worker.nombre);
    }
  }

  function handleReturnToCases() {
    if (!worker) {
      return;
    }
    setSentReport(null);
    setStep('caso');
    void loadCases(worker.id, worker.nombre);
  }

  async function handleExit() {
    if (submitting || !worker) {
      return;
    }
    if (
      hasUnsavedData &&
      !window.confirm('Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?')
    ) {
      return;
    }
    try {
      await apiRequest('/auth/logout', { method: 'POST', auth: false });
    } catch {
      // Aunque falle el cierre de sesión en el servidor, se limpia la sesión local.
    }
    clearDraftData();
    setSentReport(null);
    setWorker(null);
    setReauth(null);
    setCasesState({ status: 'idle', items: [], error: '' });
    setLoginValues({ nombre: '', pin: '' });
    setLoginErrors({});
    setLoginFormError('');
    setLoginNotice(null);
    setStep('login');
  }

  const hasUnsavedData = Boolean(
    selectedCase ||
      selectedActivity ||
      quantity.trim() !== '' ||
      photos.length > 0 ||
      audio ||
      hasNovelty !== null,
  );

  useEffect(() => {
    if (!hasUnsavedData) {
      return undefined;
    }
    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedData]);

  useEffect(() => {
    if (!hasUnsavedData) {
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
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || anchor.target || anchor.hasAttribute('download')) {
        return;
      }
      let url;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) {
        return;
      }
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash === window.location.hash
      ) {
        return;
      }
      if (!window.confirm('Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [hasUnsavedData]);

  useEffect(() => {
    if (!hasUnsavedData) {
      return undefined;
    }
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    function handlePopState(event) {
      if (window.confirm('Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?')) {
        return;
      }
      event.stopImmediatePropagation();
      window.history.pushState(null, '', currentUrl);
    }
    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, [hasUnsavedData]);

  const activities = selectedCase?.actividades ?? [];
  const hasMultipleActivities = activities.length > 1;
  const flowSteps = hasMultipleActivities ? FLOW_WITH_ACTIVITY : FLOW_WITHOUT_ACTIVITY;
  const currentStepIndex = flowSteps.indexOf(step);

  function renderLogin() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5">
        {loginNotice ? (
          <Alert variant={loginNotice.variant} className="mb-4">
            {loginNotice.text}
          </Alert>
        ) : null}
        <StepHeading
          title="Nombre y PIN"
          question={
            reauth
              ? 'Ingresa de nuevo para continuar con tu reporte.'
              : 'Ingresa con tu nombre y PIN para reportar un avance.'
          }
        />
        {loginFormError ? (
          <Alert variant="error" className="mb-4">
            {loginFormError}
          </Alert>
        ) : null}
        <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
          <TextField
            id="campo-nombre"
            label="Nombre"
            name="nombre"
            value={loginValues.nombre}
            onChange={(event) => updateLogin('nombre', event.target.value)}
            error={loginErrors.nombre}
            autoComplete="username"
            autoFocus
            required
          />
          <PasswordField
            id="campo-pin"
            label="PIN"
            name="pin"
            value={loginValues.pin}
            onChange={(event) => updateLogin('pin', event.target.value)}
            error={loginErrors.pin}
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            required
          />
          <Button type="submit" size="lg" className="w-full" disabled={loginBusy}>
            {loginBusy ? 'Ingresando…' : 'Ingresar'}
          </Button>
        </form>
      </div>
    );
  }

  function renderCaseStep() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading title="Elige el caso" question="¿En qué caso vas a trabajar?" />
        {caseError ? (
          <Alert variant="error" className="mb-4">
            {caseError}
          </Alert>
        ) : null}
        {(casesState.status === 'idle' || casesState.status === 'loading') && (
          <PageLoader label="Cargando casos…" />
        )}
        {casesState.status === 'error' ? (
          <ErrorPanel
            title="No pudimos cargar los casos"
            message={casesState.error || 'Revisa tu conexión e intenta de nuevo.'}
            onRetry={() => {
              if (worker) {
                void loadCases(worker.id, worker.nombre);
              }
            }}
          />
        ) : null}
        {casesState.status === 'ready' && casesState.items.length === 0 ? (
          <EmptyState
            title="No tienes casos abiertos"
            description="Cuando te asignen un caso abierto aparecerá aquí."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  if (worker) {
                    void loadCases(worker.id, worker.nombre);
                  }
                }}
              >
                Actualizar
              </Button>
            }
          />
        ) : null}
        {casesState.status === 'ready' && casesState.items.length > 0 ? (
          <ul className="space-y-2.5">
            {casesState.items.map((caseItem) => (
              <li key={caseItem.id}>
                <button
                  type="button"
                  onClick={() => selectCase(caseItem)}
                  className={`w-full rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    selectedCase?.id === caseItem.id
                      ? 'border-brand-400 bg-brand-50'
                      : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/50'
                  }`}
                >
                  <span className="block text-sm font-bold leading-5 text-slate-900">
                    {caseItem.nombre}
                  </span>
                  <span className="mt-1 block text-xs font-bold uppercase tracking-wide text-brand-800">
                    {caseItem.codigo}
                  </span>
                  <span className="mt-1.5 block text-sm leading-5 text-slate-600">
                    {caseItem.lugar}
                  </span>
                  {caseItem.fecha_limite ? (
                    <span className="mt-1 block text-xs text-slate-500">
                      Fecha límite: {formatDateOnly(caseItem.fecha_limite)}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  function renderActivityStep() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading
          title="Elige la actividad"
          question="¿Qué actividad vas a reportar?"
        />
        <fieldset>
          <legend className="sr-only">Actividad</legend>
          <div className="space-y-2.5">
            {activities.map((activity) => {
              const checked = selectedActivity?.id === activity.id;
              return (
                <label
                  key={activity.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    checked
                      ? 'border-brand-400 bg-brand-50'
                      : 'border-slate-200 bg-white hover:border-brand-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="actividad"
                    value={activity.id}
                    checked={checked}
                    onChange={() => selectActivity(activity)}
                    className="mt-1 h-4 w-4 accent-brand-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-5 text-slate-900">
                      {activity.descripcion}
                    </span>
                    <span className="mt-1 block text-xs font-medium text-slate-500">
                      Unidad: {activity.unidad}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {errors.actividad ? (
          <p className="mt-2 text-sm text-red-600" role="alert">
            {errors.actividad}
          </p>
        ) : null}
        <div className="mt-6 flex gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={() => {
              setErrors({});
              setStep('caso');
            }}
          >
            Volver
          </Button>
          <Button size="lg" className="flex-1" onClick={goNextFromActivity}>
            Continuar
          </Button>
        </div>
      </div>
    );
  }

  function renderQuantityStep() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading title="Cantidad" question="¿Cuánto avanzaste?" />
        <div className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 ring-1 ring-brand-200">
          <p className="font-semibold">{selectedActivity?.descripcion}</p>
          <p className="mt-0.5 text-xs font-medium text-brand-800">
            Unidad: {selectedActivity?.unidad}
          </p>
        </div>
        <TextField
          id="campo-cantidad"
          label={`Cantidad (${selectedActivity?.unidad ?? ''})`}
          name="cantidad"
          value={quantity}
          onChange={(event) => handleQuantityChange(event.target.value)}
          error={errors.cantidad}
          hint="Número mayor que cero con hasta 2 decimales."
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          autoFocus
          required
        />
        <div className="mt-6 flex gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={() => {
              setErrors({});
              setStep(hasMultipleActivities ? 'actividad' : 'caso');
            }}
          >
            Volver
          </Button>
          <Button size="lg" className="flex-1" onClick={goNextFromQuantity}>
            Continuar
          </Button>
        </div>
      </div>
    );
  }

  function renderPhotosStep() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading
          title="Fotos"
          question="Agrega las fotos del avance"
          hint={`Mínimo 1, máximo ${MAX_PHOTOS}. Se guardan en la misma sesión de trabajo.`}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-700" aria-live="polite">
            {photos.length} de {MAX_PHOTOS} fotos
          </p>
          {processingPhotos ? (
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
              <Spinner className="h-4 w-4" /> Procesando…
            </span>
          ) : null}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            size="lg"
            className="w-full"
            onClick={() => cameraInputRef.current?.click()}
            disabled={processingPhotos || photos.length >= MAX_PHOTOS}
          >
            Tomar foto
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={() => galleryInputRef.current?.click()}
            disabled={processingPhotos || photos.length >= MAX_PHOTOS}
          >
            Elegir de la galería
          </Button>
        </div>
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-label="Seleccionar foto de cámara"
          onChange={(event) => {
            const files = event.target.files;
            void handlePhotoFiles(files);
            event.target.value = '';
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          aria-label="Seleccionar fotos de galería"
          onChange={(event) => {
            const files = event.target.files;
            void handlePhotoFiles(files);
            event.target.value = '';
          }}
        />

        {photoError ? (
          <Alert variant="error" className="mt-3">
            {photoError}
          </Alert>
        ) : null}
        {errors.fotos ? (
          <p className="mt-3 text-sm text-red-600" role="alert">
            {errors.fotos}
          </p>
        ) : null}

        {photos.length > 0 ? (
          <ul className="mt-4 grid grid-cols-2 gap-3">
            {photos.map((photo, index) => (
              <li
                key={photo.key}
                className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
              >
                <div className="aspect-square w-full bg-slate-200">
                  {photo.previewUrl ? (
                    <img
                      src={photo.previewUrl}
                      alt={`Foto ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs font-medium text-slate-500">
                      Foto {index + 1}
                    </div>
                  )}
                </div>
                <Button
                  variant="dangerOutline"
                  size="sm"
                  className="w-full rounded-none border-x-0 border-b-0"
                  onClick={() => removePhoto(photo.key)}
                  aria-label={`Eliminar foto ${index + 1}`}
                >
                  Eliminar
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-6 flex gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={() => {
              setErrors({});
              setStep('cantidad');
            }}
            disabled={processingPhotos}
          >
            Volver
          </Button>
          <Button
            size="lg"
            className="flex-1"
            onClick={goNextFromPhotos}
            disabled={processingPhotos}
          >
            Continuar
          </Button>
        </div>
      </div>
    );
  }

  function renderNoveltyStep() {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading title="¿Hubo novedad?" question="Indica si ocurrió algo durante el trabajo." />
        <fieldset>
          <legend className="sr-only">¿Hubo novedad?</legend>
          <div className="grid grid-cols-2 gap-2">
            <label
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                hasNovelty === true
                  ? 'border-brand-400 bg-brand-50 text-brand-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300'
              }`}
            >
              <input
                type="radio"
                name="novedad"
                value="si"
                checked={hasNovelty === true}
                onChange={() => handleNoveltyChange(true)}
                className="h-4 w-4 accent-brand-600"
              />
              Sí
            </label>
            <label
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                hasNovelty === false
                  ? 'border-brand-400 bg-brand-50 text-brand-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300'
              }`}
            >
              <input
                type="radio"
                name="novedad"
                value="no"
                checked={hasNovelty === false}
                onChange={() => handleNoveltyChange(false)}
                className="h-4 w-4 accent-brand-600"
              />
              No
            </label>
          </div>
        </fieldset>
        {errors.novedad ? (
          <p className="mt-3 text-sm text-red-600" role="alert">
            {errors.novedad}
          </p>
        ) : null}
        {hasNovelty === true ? (
          <AudioRecorder
            audio={audio}
            onRecorded={handleAudioRecorded}
            onRemove={handleAudioRemove}
          />
        ) : null}
        <div className="mt-6 flex gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={() => {
              setErrors({});
              setStep('fotos');
            }}
          >
            Volver
          </Button>
          <Button size="lg" className="flex-1" onClick={goNextFromNovelty}>
            Continuar
          </Button>
        </div>
      </div>
    );
  }

  function renderSummaryStep() {
    const permanent = submitError?.kind === 'permanent';
    const retry = submitError?.kind === 'retry';
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading title="Resumen" question="Revisa la información antes de enviar." />

        <dl className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <SummaryRow label="Trabajador">{worker?.nombre}</SummaryRow>
          <SummaryRow label="Caso">
            <span className="block font-semibold text-slate-900">{selectedCase?.nombre}</span>
            <span className="block text-xs font-semibold uppercase tracking-wide text-brand-800">
              {selectedCase?.codigo}
            </span>
            <span className="block">{selectedCase?.lugar}</span>
          </SummaryRow>
          <SummaryRow label="Actividad">
            <span className="block">{selectedActivity?.descripcion}</span>
            <span className="block text-xs text-slate-500">Unidad: {selectedActivity?.unidad}</span>
          </SummaryRow>
          <SummaryRow label="Cantidad">
            {quantity.trim()} {selectedActivity?.unidad}
          </SummaryRow>
          <SummaryRow label="Fotos">
            {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}
            <ul className="mt-2 grid grid-cols-4 gap-2">
              {photos.map((photo, index) => (
                <li key={photo.key}>
                  {photo.previewUrl ? (
                    <img
                      src={photo.previewUrl}
                      alt={`Foto ${index + 1}`}
                      className="aspect-square w-full rounded-lg border border-slate-200 object-cover"
                    />
                  ) : (
                    <span className="flex aspect-square items-center justify-center rounded-lg border border-slate-200 bg-white text-[10px] text-slate-500">
                      Foto {index + 1}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </SummaryRow>
          <SummaryRow label="Novedad">
            {hasNovelty ? 'Sí' : 'No'}
            {hasNovelty && audio ? (
              <div className="mt-2">
                <p className="mb-1 text-xs text-slate-500">
                  Audio ({formatDuration(audio.seconds)} de máximo {formatDuration(MAX_AUDIO_SECONDS)})
                </p>
                <audio
                  controls
                  src={audio.previewUrl || undefined}
                  className="w-full"
                  aria-label="Audio de la novedad"
                />
              </div>
            ) : null}
          </SummaryRow>
        </dl>

        {submitting ? (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-sm text-sky-800"
          >
            <Spinner className="h-4 w-4" />
            {submitProgress || 'Enviando reporte…'}
          </div>
        ) : null}

        {submitError ? (
          <Alert variant="error" className="mt-4">
            <p className="font-semibold">
              {permanent ? 'El servidor rechazó el reporte.' : 'No pudimos enviar el reporte.'}
            </p>
            <p className="mt-1">{submitError.message}</p>
            {retry ? (
              <p className="mt-1">
                Tus datos siguen aquí. Revisa tu conexión e intenta de nuevo; no se duplicará la
                sesión.
              </p>
            ) : (
              <p className="mt-1">
                Puedes volver a revisar los datos o descartar este reporte y empezar de nuevo.
              </p>
            )}
          </Alert>
        ) : null}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {permanent ? (
            <>
              <Button
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={goBackFromSummary}
              >
                Volver a revisar
              </Button>
              <Button
                variant="danger"
                size="lg"
                className="flex-1"
                onClick={discardReport}
              >
                Descartar y empezar de nuevo
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={goBackFromSummary}
                disabled={submitting}
              >
                Volver
              </Button>
              <Button
                size="lg"
                className="flex-1"
                onClick={() => void submitReport(worker)}
                disabled={submitting}
              >
                {submitting ? 'Enviando…' : retry ? 'Reintentar envío' : 'Enviar reporte'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  function renderConfirmationStep() {
    const summary = sentReport;
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <StepHeading
          title="Reporte enviado"
          question="El reporte se registró correctamente. Puedes registrar otro avance cuando quieras."
        />
        <Alert variant="success" className="mb-4">
          Tu sesión sigue activa.
        </Alert>
        {summary ? (
          <dl className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <SummaryRow label="Caso">
              <span className="block font-semibold text-slate-900">{summary.caseName}</span>
              <span className="block text-xs font-semibold uppercase tracking-wide text-brand-800">
                {summary.caseCode}
              </span>
            </SummaryRow>
            <SummaryRow label="Actividad">{summary.activityDescription}</SummaryRow>
            <SummaryRow label="Cantidad">
              {summary.quantity} {summary.unit}
            </SummaryRow>
            <SummaryRow label="Fotos">
              {summary.photosCount} {summary.photosCount === 1 ? 'foto' : 'fotos'}
            </SummaryRow>
            <SummaryRow label="Novedad">{summary.hasNovelty ? 'Sí' : 'No'}</SummaryRow>
          </dl>
        ) : null}
        <Button size="lg" className="mt-6 w-full" onClick={handleReturnToCases}>
          Volver a mis casos
        </Button>
      </div>
    );
  }

  function renderStepContent() {
    if (step === 'caso') {
      return renderCaseStep();
    }
    if (step === 'actividad') {
      return renderActivityStep();
    }
    if (step === 'cantidad') {
      return renderQuantityStep();
    }
    if (step === 'fotos') {
      return renderPhotosStep();
    }
    if (step === 'novedad') {
      return renderNoveltyStep();
    }
    if (step === 'confirmacion') {
      return renderConfirmationStep();
    }
    return renderSummaryStep();
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3">
          <CampoBrand />
          {worker && step !== 'login' ? (
            <div className="flex items-center gap-3">
              <span className="text-right text-xs leading-4 text-slate-500">
                <span className="block font-semibold text-slate-800">{worker.nombre}</span>
                Trabajador
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleExit()}
                disabled={submitting}
              >
                Salir
              </Button>
            </div>
          ) : null}
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg px-4 py-6 pb-12">
        {step === 'login' ? (
          renderLogin()
        ) : (
          <>
            {currentStepIndex >= 0 ? (
              <div className="mb-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>
                    Paso {currentStepIndex + 1} de {flowSteps.length}
                  </span>
                  <span>{Math.round(((currentStepIndex + 1) / flowSteps.length) * 100)}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-all"
                    style={{
                      width: `${Math.round(((currentStepIndex + 1) / flowSteps.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}
            {renderStepContent()}
          </>
        )}
      </main>
    </div>
  );
}
