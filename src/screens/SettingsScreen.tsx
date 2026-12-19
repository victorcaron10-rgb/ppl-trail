import { useRef, useState } from 'react';
import { useApp, type Theme } from '../app/context';
import { fmtTime, Sheet } from '../app/ui';
import { BackupError, parseBackup, SCHEMA_VERSION } from '../core/backup';
import { diffDays, formatLong, formatShort } from '../core/dates';
import { DAY_LABEL, DAYS, uid, type Day, type Exercise } from '../core/types';
import { savings, savingsStart } from '../core/extras';
import { purgeRun, restoreRun } from '../db';
import { exportData, importData, markBackedUp, moveExercise, purgeSession, restoreSession, saveExercise, saveSettings } from '../db';

function NumField({ label, value, onCommit, step = 1, allowZero = false }: { label: string; value: number; onCommit: (n: number) => void; step?: number; allowZero?: boolean }) {
  const [v, setV] = useState(String(value).replace('.', ','));
  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={v}
        step={step}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = Number(v.replace(',', '.'));
          if (Number.isFinite(n) && (n > 0 || (allowZero && n === 0))) onCommit(n);
          else setV(String(value));
        }}
      />
    </label>
  );
}

export default function SettingsScreen() {
  const { settings, exercises, sessions, runs, today, toast, theme, setTheme } = useApp();
  const runTrash = runs.filter((r) => r.deletedAt);
  const [day, setDay] = useState<Day>('push');
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [pendingImport, setPendingImport] = useState<{ text: string; summary: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const list = exercises.filter((e) => e.day === day).sort((a, b) => a.order - b.order);
  const active = list.filter((e) => !e.archived);
  const archived = list.filter((e) => e.archived);
  const trash = sessions.filter((s) => s.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!);
  const raceDone = settings.finishedRaces.includes(settings.raceDate);

  const doExport = async () => {
    const data = await exportData();
    const name = `ppl-trail-${today}.json`;
    const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      await markBackedUp();
      toast({ msg: 'Sauvegarde exportée' });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast({ msg: 'Export impossible : ' + (e as Error).message });
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    try {
      const d = parseBackup(text);
      const done = d.sessions.filter((s) => s.status === 'done' && !s.deletedAt).length;
      setPendingImport({ text, summary: `${done} séances validées, ${d.runs.length} sorties course, ${d.exercises.length} exercices, ${d.jokers.length} jokers (exporté le ${new Date(d.exportedAt).toLocaleDateString('fr-FR')}).` });
    } catch (e) {
      toast({ msg: e instanceof BackupError ? e.message : 'Fichier illisible.' });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="page">
      <h1 className="title">Réglages</h1>

      <h2 className="section">Exercices</h2>
      <div className="seg">
        {DAYS.map((d) => (
          <button key={d} className={d === day ? 'on' : ''} onClick={() => setDay(d)}>
            {DAY_LABEL[d]}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 8 }}>
        {active.map((e, i) => (
          <div className="ex-row" key={e.id}>
            <button className="nm" onClick={() => setEditing(e)}>
              {e.name}
              <small>
                {e.sets} × {e.repMin}-{e.repMax} {e.unit === 'sec' ? 's' : ''}
                {e.perSide ? ' par côté' : ''} · repos {fmtTime(e.rest)}
                {e.load === 'bodyweight' ? ' · poids du corps' : ''}
              </small>
            </button>
            <button className="mv" disabled={i === 0} onClick={() => moveExercise(e.id, -1)} aria-label={`Monter ${e.name}`}>↑</button>
            <button className="mv" disabled={i === active.length - 1} onClick={() => moveExercise(e.id, 1)} aria-label={`Descendre ${e.name}`}>↓</button>
          </div>
        ))}
      </div>
      <button
        className="btn block"
        style={{ marginTop: 10 }}
        onClick={() =>
          setEditing({ id: uid(), name: '', day, sets: 3, repMin: 8, repMax: 12, unit: 'reps', perSide: false, load: 'dumbbell', rest: 60, order: list.length, archived: false })
        }
      >
        + Ajouter un exercice
      </button>
      {archived.length > 0 && (
        <>
          <p className="kicker" style={{ marginTop: 16 }}>Archivés</p>
          {archived.map((e) => (
            <div className="ex-row" key={e.id}>
              <button className="nm muted" onClick={() => setEditing(e)}>{e.name}</button>
              <button className="btn small" onClick={() => saveExercise({ ...e, archived: false, order: active.length })}>Réactiver</button>
            </div>
          ))}
        </>
      )}

      <h2 className="section">Haltères</h2>
      <div className="grid3">
        <NumField key={`s${settings.step}`} label="Palier (kg)" value={settings.step} onCommit={(n) => saveSettings({ step: n })} />
        <NumField key={`m${settings.maxLoad}`} label="Charge max" value={settings.maxLoad} onCommit={(n) => saveSettings({ maxLoad: n })} />
        <NumField key={`l${settings.lestStep}`} label="Palier lest" value={settings.lestStep} onCommit={(n) => saveSettings({ lestStep: n })} />
      </div>
      <p className="small muted">Poids noté par haltère. Le lest (ceinture) sert aux tractions.</p>

      <h2 className="section">Course</h2>
      <label className="field">
        <span>Nom</span>
        <input defaultValue={settings.raceName} key={settings.raceName} onBlur={(e) => e.target.value.trim() && saveSettings({ raceName: e.target.value.trim() })} />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Date</span>
          <input type="date" value={settings.raceDate} onChange={(e) => e.target.value && saveSettings({ raceDate: e.target.value })} />
        </label>
        <label className="field">
          <span>Départ</span>
          <input type="time" value={settings.raceTime} onChange={(e) => e.target.value && saveSettings({ raceTime: e.target.value })} />
        </label>
      </div>
      <div className="grid2">
        <NumField key={`d${settings.raceDistance}`} label="Distance (km)" value={settings.raceDistance} onCommit={(n) => saveSettings({ raceDistance: n })} />
        <NumField key={`e${settings.raceElevation}`} label="D+ (m)" value={settings.raceElevation} onCommit={(n) => saveSettings({ raceElevation: n })} />
      </div>
      <NumField key={`b${settings.runBaseKm}`} label="Volume course actuel (km/semaine)" value={settings.runBaseKm} onCommit={(n) => saveSettings({ runBaseKm: n })} />
      <p className="small muted">Sert au plan tant que tu n’as pas 2 semaines complètes de sorties (la toute première semaine saisie ne compte pas).</p>
      {diffDays(today, settings.raceDate) >= 0 && (
        <button
          className={'btn block' + (raceDone ? '' : ' primary')}
          onClick={() =>
            saveSettings({
              finishedRaces: raceDone ? settings.finishedRaces.filter((d) => d !== settings.raceDate) : [...settings.finishedRaces, settings.raceDate],
            })
          }
        >
          {raceDone ? 'Course terminée ✓ (annuler)' : 'J’ai terminé la course'}
        </button>
      )}

      <h2 className="section">Sans salle</h2>
      <div className="grid2">
        <NumField key={`g${settings.gymMonthly}`} label="Abonnement évité €/mois" value={settings.gymMonthly} onCommit={(n) => saveSettings({ gymMonthly: n })} />
        <label className="field">
          <span>Depuis le</span>
          <input type="date" value={savingsStart(settings)} max={today} onChange={(e) => e.target.value && saveSettings({ gymSince: e.target.value })} />
        </label>
      </div>
      <NumField key={`q${settings.equipmentCost}`} label="Matériel acheté (€, facultatif)" value={settings.equipmentCost} allowZero onCommit={(n) => saveSettings({ equipmentCost: n })} />
      <p className="small muted">Cumul au jour près : {savings(settings, today).toLocaleString('fr-FR')} € économisés.</p>

      <h2 className="section">Affichage</h2>
      <div className="seg">
        {(['auto', 'light', 'dark'] as Theme[]).map((t) => (
          <button key={t} className={t === theme ? 'on' : ''} onClick={() => setTheme(t)}>
            {t === 'auto' ? 'Auto' : t === 'light' ? 'Clair' : 'Sombre'}
          </button>
        ))}
      </div>

      <h2 className="section">Sauvegarde</h2>
      <p className="small muted">
        Tes données restent sur ce téléphone. Dernière sauvegarde : {settings.lastBackup ? new Date(settings.lastBackup).toLocaleDateString('fr-FR') : 'jamais'}.
      </p>
      <div className="row-actions">
        <button className="btn primary" onClick={doExport}>Exporter</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Importer</button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />

      {runTrash.length > 0 && (
        <>
          <h2 className="section">Sorties supprimées</h2>
          <ul className="list">
            {runTrash.map((r) => (
              <li key={r.id} className="ex-row">
                <span className="nm">{formatShort(r.date)} · {String(r.distance).replace('.', ',')} km</span>
                <button className="btn small" onClick={() => restoreRun(r.id)}>Restaurer</button>
                <button
                  className="btn small danger"
                  aria-label="Supprimer définitivement"
                  onClick={() => {
                    if (confirm(`Supprimer définitivement la sortie du ${formatLong(r.date)} ? C’est irréversible.`)) void purgeRun(r.id);
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {trash.length > 0 && (
        <>
          <h2 className="section">Corbeille</h2>
          <ul className="list">
            {trash.map((s) => (
              <li key={s.id} className="ex-row">
                <span className="nm" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="tag">{DAY_LABEL[s.day]}</span> {formatShort(s.date)}
                </span>
                <button className="btn small" onClick={() => restoreSession(s.id)}>Restaurer</button>
                <button
                  className="btn small danger"
                  onClick={() => {
                    if (confirm(`Supprimer définitivement ${DAY_LABEL[s.day]} du ${formatLong(s.date)} ? C’est irréversible.`)) void purgeSession(s.id);
                  }}
                  aria-label="Supprimer définitivement"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="small muted" style={{ marginTop: 32 }}>PPL Trail · données v{SCHEMA_VERSION} · hors ligne, sans compte.</p>

      {editing && <ExerciseSheet ex={editing} onClose={() => setEditing(null)} />}
      {pendingImport && (
        <Sheet title="Remplacer tes données ?" onClose={() => setPendingImport(null)}>
          <p>Le fichier contient {pendingImport.summary}</p>
          <p><b>Toutes les données actuelles de l’app seront remplacées.</b> Exporte d’abord si tu veux les garder.</p>
          <div className="row-actions">
            <button className="btn" onClick={() => setPendingImport(null)}>Annuler</button>
            <button
              className="btn primary"
              onClick={async () => {
                try {
                  await importData(pendingImport.text);
                  toast({ msg: 'Données importées' });
                } catch (e) {
                  toast({ msg: (e as Error).message });
                }
                setPendingImport(null);
              }}
            >
              Remplacer
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

const RESTS = [30, 45, 60, 90, 120, 150, 180, 240];

function ExerciseSheet({ ex, onClose }: { ex: Exercise; onClose: () => void }) {
  const [e, setE] = useState(ex);
  const set = <K extends keyof Exercise>(k: K, v: Exercise[K]) => setE({ ...e, [k]: v });
  const int = (s: string) => Math.max(0, Math.round(Number(s) || 0));
  const valid = e.name.trim() && e.sets > 0 && e.repMin > 0 && e.repMax >= e.repMin;
  return (
    <Sheet title={ex.name ? 'Modifier' : 'Nouvel exercice'} onClose={onClose}>
      <label className="field">
        <span>Nom</span>
        <input value={e.name} onChange={(x) => set('name', x.target.value)} />
      </label>
      <div className="field">
        <span>Séance</span>
        <div className="seg">
          {DAYS.map((d) => (
            <button key={d} className={d === e.day ? 'on' : ''} onClick={() => set('day', d)}>{DAY_LABEL[d]}</button>
          ))}
        </div>
      </div>
      <div className="grid3">
        <label className="field"><span>Séries</span><input inputMode="numeric" value={e.sets} onChange={(x) => set('sets', int(x.target.value))} /></label>
        <label className="field"><span>Min</span><input inputMode="numeric" value={e.repMin} onChange={(x) => set('repMin', int(x.target.value))} /></label>
        <label className="field"><span>Max</span><input inputMode="numeric" value={e.repMax} onChange={(x) => set('repMax', int(x.target.value))} /></label>
      </div>
      <div className="field">
        <span>Mesure</span>
        <div className="seg">
          <button className={e.unit === 'reps' ? 'on' : ''} onClick={() => set('unit', 'reps')}>Reps</button>
          <button className={e.unit === 'sec' ? 'on' : ''} onClick={() => set('unit', 'sec')}>Secondes</button>
        </div>
      </div>
      <div className="field">
        <span>Charge</span>
        <div className="seg">
          <button className={e.load === 'dumbbell' ? 'on' : ''} onClick={() => set('load', 'dumbbell')}>Haltères</button>
          <button className={e.load === 'bodyweight' ? 'on' : ''} onClick={() => set('load', 'bodyweight')}>Corps + lest</button>
          <button className={e.load === 'none' ? 'on' : ''} onClick={() => set('load', 'none')}>Aucune</button>
        </div>
      </div>
      <div className="grid2">
        <label className="field">
          <span>Repos</span>
          <select value={e.rest} onChange={(x) => set('rest', Number(x.target.value))}>
            {RESTS.map((r) => <option key={r} value={r}>{fmtTime(r)}</option>)}
          </select>
        </label>
        <label className="field inline" style={{ marginTop: 22 }}>
          <input type="checkbox" checked={e.perSide} onChange={(x) => set('perSide', x.target.checked)} />
          <span>Par côté</span>
        </label>
      </div>
      <div className="row-actions">
        {ex.name && (
          <button
            className="btn"
            onClick={async () => {
              await saveExercise({ ...e, archived: !e.archived });
              onClose();
            }}
          >
            {e.archived ? 'Réactiver' : 'Archiver'}
          </button>
        )}
        <button
          className="btn primary"
          disabled={!valid}
          onClick={async () => {
            await saveExercise({ ...e, name: e.name.trim(), order: e.day !== ex.day ? 999 : e.order });
            onClose();
          }}
        >
          Enregistrer
        </button>
      </div>
      <p className="small muted">Archiver garde tout l’historique : l’exercice disparaît seulement des prochaines séances.</p>
    </Sheet>
  );
}
