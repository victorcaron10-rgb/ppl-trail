import { useEffect, useState, type ReactNode } from 'react';

export const Icon = {
  home: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M2 20 9 7l4 6 3-4 6 11Z" /></svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 20h18M4 16l5-6 4 3 7-8" /></svg>
  ),
  year: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="4" width="18" height="17" /><path d="M3 9h18M8 2v4M16 2v4M7 13h2M11 13h2M15 13h2M7 17h2M11 17h2" /></svg>
  ),
  gear: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="square"><path d="m4 12 5 5L20 6" /></svg>
  ),
};

/** Lignes de niveau décoratives (style carte IGN). */
export function Topo() {
  return (
    <svg className="topo" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        {Array.from({ length: 9 }, (_, i) => {
          const k = i * 16;
          return <ellipse key={i} cx={300} cy={70} rx={40 + k * 1.4} ry={22 + k} transform={`rotate(-18 300 70)`} />;
        })}
        {Array.from({ length: 6 }, (_, i) => {
          const k = i * 18;
          return <ellipse key={`b${i}`} cx={40} cy={250} rx={60 + k * 1.3} ry={30 + k * 0.8} transform="rotate(12 40 250)" />;
        })}
      </g>
    </svg>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

const parseNum = (s: string): number | null => {
  const t = s.replace(',', '.').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const fmtNum = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));

/** Champ numérique avec gros boutons −/+ et pavé numérique iOS. */
export function Stepper({
  value,
  onChange,
  step,
  min = 0,
  decimal = false,
  label,
  placeholder,
  xl = false,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step: number;
  min?: number;
  decimal?: boolean;
  label: string;
  placeholder?: string;
  xl?: boolean;
}) {
  const [text, setText] = useState(fmtNum(value));
  useEffect(() => {
    if (parseNum(text) !== value) setText(fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const bump = (d: number) => {
    if (value === null) return onChange(Math.max(min, d > 0 ? step : min));
    onChange(Math.max(min, Math.round((value + d) * 100) / 100));
  };
  return (
    <div className={'stepper' + (xl ? ' xl' : '')}>
      <button type="button" aria-label={`${label} moins`} onClick={() => bump(-step)}>−</button>
      <input
        aria-label={label}
        inputMode={decimal ? 'decimal' : 'numeric'}
        pattern={decimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}
        value={text}
        placeholder={placeholder}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(decimal ? /[^0-9.,-]/g : /[^0-9]/g, '');
          setText(t);
          const n = parseNum(t);
          if (t === '' || n !== null) onChange(n);
        }}
      />
      <button type="button" aria-label={`${label} plus`} onClick={() => bump(step)}>+</button>
    </div>
  );
}

export const fmtKg = (n: number | null | undefined) => (n === null || n === undefined ? '–' : String(n).replace('.', ','));
export const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
