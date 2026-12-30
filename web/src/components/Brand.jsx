import { Link } from 'react-router-dom';

export default function Brand({ subtitle = 'Panel de gerencia', className = '' }) {
  return (
    <Link
      to="/admin"
      aria-label="Getayco, ir al inicio del panel"
      className={`inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${className}`}
    >
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-brand-700 text-lg font-black text-white shadow-md shadow-brand-900/15 ring-1 ring-brand-700/20"
      >
        G
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-base font-extrabold tracking-tight text-slate-900">Getayco</span>
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
          {subtitle}
        </span>
      </span>
    </Link>
  );
}
