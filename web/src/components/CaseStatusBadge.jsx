import { CASE_STATUS_LABELS } from '../lib/format.js';

const STYLES = {
  abierto: 'bg-sky-50 text-sky-700 ring-sky-200',
  cerrado: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  cancelado: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default function CaseStatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
        STYLES[status] ?? STYLES.cancelado
      }`}
    >
      {CASE_STATUS_LABELS[status] ?? status}
    </span>
  );
}
