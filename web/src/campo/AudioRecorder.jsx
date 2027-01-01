import { useEffect, useRef, useState } from 'react';
import Button from '../components/Button.jsx';
import { Alert } from '../components/Feedback.jsx';
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_SECONDS,
  createPreviewUrl,
  newUuid,
  pickAudioMimeType,
} from './media.js';

function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export default function AudioRecorder({ audio, onRecorded, onRemove, disabled = false }) {
  const [starting, setStarting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [limitReached, setLimitReached] = useState(false);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const timeoutRef = useRef(null);
  const startedAtRef = useRef(0);
  const elapsedRef = useRef(0);
  const cancelledRef = useRef(false);
  const latest = useRef({ onRecorded, onRemove });

  useEffect(() => {
    latest.current = { onRecorded, onRemove };
  }, [onRecorded, onRemove]);

  function clearTimers() {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }

  function stopStreamTracks() {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream && typeof stream.getTracks === 'function') {
      for (const track of stream.getTracks()) {
        if (typeof track.stop === 'function') {
          track.stop();
        }
      }
    }
  }

  function teardown() {
    clearTimers();
    stopStreamTracks();
    recorderRef.current = null;
  }

  useEffect(
    () => () => {
      cancelledRef.current = true;
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      const stream = streamRef.current;
      streamRef.current = null;
      if (stream && typeof stream.getTracks === 'function') {
        for (const track of stream.getTracks()) {
          if (typeof track.stop === 'function') {
            track.stop();
          }
        }
      }
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // Ignorar errores al cerrar la grabación durante el desmontaje.
          }
        }
      }
    },
    [],
  );

  function stopRecording() {
    const recorder = recorderRef.current;
    if (!recorder) {
      teardown();
      setRecording(false);
      return;
    }
    if (recorder.state && recorder.state !== 'recording' && recorder.state !== 'paused') {
      return;
    }
    try {
      recorder.stop();
    } catch {
      teardown();
      setRecording(false);
      setError('No pudimos detener la grabación. Intenta de nuevo.');
    }
  }

  async function startRecording() {
    if (starting || recording || disabled) {
      return;
    }
    setError('');
    setLimitReached(false);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof globalThis.MediaRecorder === 'undefined'
    ) {
      setError('Este navegador no permite grabar audio.');
      return;
    }

    cancelledRef.current = false;
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelledRef.current) {
        if (typeof stream?.getTracks === 'function') {
          for (const track of stream.getTracks()) {
            if (typeof track.stop === 'function') {
              track.stop();
            }
          }
        }
        return;
      }
      streamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new globalThis.MediaRecorder(stream, { mimeType })
        : new globalThis.MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        teardown();
        setRecording(false);
        setError('No pudimos grabar el audio. Intenta de nuevo.');
      };
      recorder.onstop = () => {
        clearTimers();
        stopStreamTracks();
        recorderRef.current = null;
        setRecording(false);
        if (cancelledRef.current) {
          return;
        }
        const rawType = String(recorder.mimeType || mimeType || 'audio/webm');
        const baseType = rawType.split(';')[0].trim().toLowerCase();
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (baseType !== 'audio/webm' && baseType !== 'audio/mp4') {
          setError('El formato de audio no es compatible. Usa Chrome, Edge o Safari actualizado.');
          return;
        }
        const blob = new Blob(chunks, { type: baseType });
        if (blob.size === 0) {
          setError('No se pudo grabar el audio. Intenta de nuevo.');
          return;
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setError('El audio no puede superar 5 MB. Intenta con una grabación más corta.');
          return;
        }
        const measuredSeconds = Math.round((Date.now() - startedAtRef.current) / 1000);
        const seconds = Math.min(
          MAX_AUDIO_SECONDS,
          Math.max(elapsedRef.current, measuredSeconds),
        );
        setError('');
        latest.current.onRecorded?.({
          key: newUuid(),
          blob,
          mime: baseType,
          previewUrl: createPreviewUrl(blob),
          seconds,
        });
      };

      recorder.start();
      setRecording(true);
      startedAtRef.current = Date.now();
      elapsedRef.current = 0;
      setElapsed(0);

      timerRef.current = setInterval(() => {
        const seconds = Math.min(
          MAX_AUDIO_SECONDS,
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        );
        elapsedRef.current = seconds;
        setElapsed(seconds);
      }, 250);

      timeoutRef.current = setTimeout(() => {
        elapsedRef.current = MAX_AUDIO_SECONDS;
        setElapsed(MAX_AUDIO_SECONDS);
        setLimitReached(true);
        stopRecording();
      }, MAX_AUDIO_SECONDS * 1000);
    } catch {
      teardown();
      if (!cancelledRef.current) {
        setError('No pudimos acceder al micrófono. Revisa los permisos del navegador.');
      }
    } finally {
      if (!cancelledRef.current) {
        setStarting(false);
      }
    }
  }

  function handleRegrab() {
    if (disabled) {
      return;
    }
    latest.current.onRemove?.();
    void startRecording();
  }

  function handleRemove() {
    if (disabled) {
      return;
    }
    setError('');
    latest.current.onRemove?.();
  }

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      {error ? (
        <Alert variant="error" className="mb-3">
          {error}
        </Alert>
      ) : null}
      {limitReached ? (
        <Alert variant="warning" className="mb-3">
          La grabación se detuvo al alcanzar el máximo de 2 minutos.
        </Alert>
      ) : null}

      {!audio && !recording ? (
        <>
          <Button
            size="lg"
            className="w-full"
            onClick={startRecording}
            disabled={starting || disabled}
          >
            {starting ? 'Preparando micrófono…' : 'Grabar audio'}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-500">
            Máximo 2 minutos y 5 MB.
          </p>
        </>
      ) : null}

      {recording ? (
        <div className="space-y-3">
          <div
            role="status"
            className="flex items-center justify-center gap-2 text-sm font-semibold text-red-700"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" aria-hidden="true" />
            Grabando… {formatDuration(elapsed)} / {formatDuration(MAX_AUDIO_SECONDS)}
          </div>
          <Button variant="danger" size="lg" className="w-full" onClick={stopRecording}>
            Detener grabación
          </Button>
        </div>
      ) : null}

      {audio && !recording ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-slate-700">
            Audio de la novedad ({formatDuration(audio.seconds)})
          </p>
          <audio
            controls
            src={audio.previewUrl || undefined}
            className="w-full"
            aria-label="Reproducir audio de la novedad"
          />
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={handleRegrab}
              disabled={disabled}
            >
              Regrabar audio
            </Button>
            <Button
              variant="dangerOutline"
              className="flex-1"
              onClick={handleRemove}
              disabled={disabled}
            >
              Borrar audio
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
