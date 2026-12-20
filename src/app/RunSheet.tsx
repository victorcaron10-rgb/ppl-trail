import { useState } from 'react';
import { pace } from '../core/extras';
import { formatLong } from '../core/dates';
import { RUN_TYPE_LABEL, uid, type Run, type RunType } from '../core/types';
import { restoreRun, saveRun, softDeleteRun } from '../db';
import { useApp } from './context';
import { Sheet } from './ui';

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/** Saisie / correction d'une sortie de course. */
export function RunSheet({ run, onClose }: { run?: Run; onClose: () => void }) {
  const { today, toast } = useApp();
  const [date, setDate] = useState(run?.date ?? today);
  const [type, setType] = useState<RunType>(run?.type ?? 'footing');
  const [km, setKm] = useState(run ? String(run.distance).replace('.', ',') : '');
  const [dplus, setDplus] = useState(run ? String(run.elevation) : '');
  const [h, setH] = useState(run ? String(Math.floor(run.duration / 3600)) : '');
  const [m, setM] = useState(run ? String(Math.floor((run.duration % 3600) / 60)) : '');
  const [sec, setSec] = useState(run ? String(Math.round(run.duration % 60)).padStart(2, '0') : '');
  const [feeling, setFeeling] = useState<number | null>(run?.feeling ?? null);
  const [note, setNote] = useState(run?.note ?? '');

  const distance = num(km);
  const seconds = ((Number(h) || 0) * 60 + (Number(m) || 0)) * 60 + (Number(sec) || 0);
  const valid = distance > 0 && distance < 400 && seconds > 0;

  return (
    <Sheet title={run ? 'Modifier la sortie' : 'Sortie course'} onClose={onClose}>
      <div className="field">
        <span>Type</span>
        <div className="seg seg-wrap">
          {(Object.keys(RUN_TYPE_LABEL) as RunType[]).map((t) => (
            <button key={t} className={t === type ? 'on' : ''} onClick={() => setType(t)}>
              {RUN_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Date</span>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Distance (km)</span>
          <input inputMode="decimal" value={km} placeholder="10,5" onChange={(e) => setKm(e.target.value)} />
        </label>
        <label className="field">
          <span>D+ (m)</span>
          <input inputMode="numeric" value={dplus} placeholder="0" onChange={(e) => setDplus(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      <div className="grid3">
        <label className="field">
          <span>Heures</span>
          <input inputMode="numeric" value={h} placeholder="0" onChange={(e) => setH(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="field">
          <span>Minutes</span>
          <input inputMode="numeric" value={m} placeholder="55" onChange={(e) => setM(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="field">
          <span>Secondes</span>
          <input inputMode="numeric" value={sec} placeholder="00" onChange={(e) => setSec(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      <div className="run-pace">
        <span className="kicker">Allure</span>
        <span className="num">{valid ? `${pace(distance, seconds)} /km` : '–'}</span>
      </div>
      <div className="field">
        <span>Ressenti</span>
        <div className="feel">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} className={feeling === n ? 'on' : ''} onClick={() => setFeeling(feeling === n ? null : n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Note</span>
        <input value={note} placeholder="Parcours, météo, sensations…" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="row-actions">
        {run && (
          <button
            className="btn danger"
            onClick={async () => {
              await softDeleteRun(run.id);
              onClose();
              toast({ msg: `Sortie du ${formatLong(run.date)} supprimée`, action: { label: 'Annuler', run: () => void restoreRun(run.id) } });
            }}
          >
            Supprimer
          </button>
        )}
        <button
          className="btn primary"
          disabled={!valid}
          onClick={async () => {
            const now = Date.now();
            await saveRun({
              id: run?.id ?? uid(),
              date,
              type,
              distance: Math.round(distance * 100) / 100,
              elevation: Number(dplus) || 0,
              duration: seconds,
              feeling,
              note: note.trim(),
              createdAt: run?.createdAt ?? now,
              updatedAt: now,
            });
            onClose();
            toast({ msg: run ? 'Sortie modifiée' : `Sortie enregistrée · ${String(Math.round(distance * 10) / 10).replace('.', ',')} km` });
          }}
        >
          Enregistrer
        </button>
      </div>
    </Sheet>
  );
}
