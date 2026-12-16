import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/context';
import { fmtKg, fmtTime, Icon, Sheet, Stepper } from '../app/ui';
import { formatLong, isoWeek, weekKey } from '../core/dates';
import { isHalvingPeriod, isTaperDay } from '../core/race';
import { computeStats, levelFor } from '../core/stats';
import { suggest } from '../core/suggest';
import { DAY_LABEL, type Exercise, type Session, type SetEntry } from '../core/types';
import { db, lastSetsFor, restoreSession, saveSession, softDeleteSession, validateSession } from '../db';

// ── Minuteur de repos (survit à la fermeture : basé sur une heure de fin) ──
interface TimerState {
  endAt: number;
  total: number;
}
const TIMER_KEY = 'rest-timer';
let audio: AudioContext | null = null;
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* pas de son */
  }
}
function beep() {
  if (!audio) return;
  const t = audio.currentTime;
  for (const [i, f] of [880, 880, 1320].entries()) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.4, t + i * 0.22 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.18);
    o.connect(g).connect(audio.destination);
    o.start(t + i * 0.22);
    o.stop(t + i * 0.22 + 0.2);
  }
  navigator.vibrate?.([200, 100, 200]);
}

function RestTimer({ timer, setTimer }: { timer: TimerState; setTimer: (t: TimerState | null) => void }) {
  const [now, setNow] = useState(Date.now());
  const beeped = useRef(false);
  useEffect(() => {
    beeped.current = Date.now() >= timer.endAt;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [timer.endAt]);
  const left = Math.ceil((timer.endAt - now) / 1000);
  useEffect(() => {
    if (left <= 0 && !beeped.current) {
      beeped.current = true;
      beep();
    }
  }, [left]);
  const over = left <= 0;
  const add = (s: number) => setTimer({ endAt: timer.endAt + s * 1000, total: Math.max(1, timer.total + s) });
  return (
    <div className={'timer' + (over ? ' over' : '')} role="timer">
      <div className="timer-bar" style={{ width: `${over ? 100 : (1 - left / timer.total) * 100}%` }} />
      <div>
        <div className="lbl">{over ? 'C’est reparti' : 'Repos'}</div>
        <div className="t">{over ? `+${fmtTime(-left)}` : fmtTime(left)}</div>
      </div>
      <div className="tb">
        {!over && <button onClick={() => add(-15)}>−15</button>}
        {!over && <button onClick={() => add(15)}>+15</button>}
        <button onClick={() => setTimer(null)} aria-label="Fermer le minuteur">✕</button>
      </div>
    </div>
  );
}

function useTimer(): [TimerState | null, (t: TimerState | null) => void] {
  const [t, setT] = useState<TimerState | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null') as TimerState | null;
      return v && Date.now() - v.endAt < 10 * 60_000 ? v : null;
    } catch {
      return null;
    }
  });
  return [
    t,
    (v) => {
      if (v) localStorage.setItem(TIMER_KEY, JSON.stringify(v));
      else localStorage.removeItem(TIMER_KEY);
      setT(v);
    },
  ];
}

// ── Écran séance ─────────────────────────────────────────────────────────
export default function SessionScreen({ id }: { id: string }) {
  const { exercises, sessions, settings, today, go, toast, jokers } = useApp();
  const [s, setS] = useState<Session | null | undefined>(undefined);
  const [timer, setTimer] = useTimer();
  const [askDelete, setAskDelete] = useState(false);

  useEffect(() => {
    db.sessions.get(id).then((x) => setS(x && !x.deletedAt ? x : null));
  }, [id]);

  if (s === undefined) return null;
  if (s === null)
    return (
      <div className="page">
        <p>Séance introuvable.</p>
        <button className="btn" onClick={() => go('')}>Retour</button>
      </div>
    );

  const exById = new Map(exercises.map((e) => [e.id, e]));
  const update = (fn: (x: Session) => void) => {
    const next: Session = structuredClone(s);
    fn(next);
    setS(next);
    void saveSession(next); // enregistrement immédiat
  };
  const setSet = (ei: number, si: number, patch: Partial<SetEntry>) =>
    update((x) => Object.assign(x.entries[ei].sets[si], patch));

  const toggleDone = (ei: number, si: number, ex: Exercise | undefined) => {
    const was = s.entries[ei].sets[si].done;
    setSet(ei, si, { done: !was });
    if (!was) {
      unlockAudio();
      const rest = ex?.rest ?? 60;
      setTimer({ endAt: Date.now() + rest * 1000, total: rest });
    }
  };

  const showHalving = s.status === 'draft' && !s.halved && isHalvingPeriod(settings.raceDate, s.date);
  const legsOptional = s.day === 'legs' && isTaperDay(settings.raceDate, s.date);

  const doValidate = async () => {
    const checked = s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
    if (checked === 0) {
      toast({ msg: 'Coche au moins une série avant de valider.' });
      return;
    }
    const others = sessions.filter((x) => x.id !== s.id);
    const before = computeStats(others, jokers, settings, today);
    const after = computeStats([...others, { ...s, status: 'done', validatedAt: Date.now() }], jokers, settings, today);
    await saveSession(s);
    await validateSession(s.id);
    setTimer(null);
    const gained = after.xp - before.xp;
    const prs = after.prBySession.get(s.id)?.length ?? 0;
    const lvlUp = levelFor(after.xp).level > levelFor(before.xp).level;
    const parts = [`+${gained} XP`];
    if (prs) parts.push(`${prs} record${prs > 1 ? 's' : ''}`);
    if (after.weeks.get(weekOf(s))?.complete && !before.weeks.get(weekOf(s))?.complete) parts.push('semaine complète');
    if (lvlUp) parts.push(`niveau ${levelFor(after.xp).name} !`);
    toast({ msg: `Séance validée · ${parts.join(' · ')}` });
    go('');
  };

  const doDelete = async () => {
    await softDeleteSession(s.id);
    setAskDelete(false);
    setTimer(null);
    go('');
    toast({ msg: `${DAY_LABEL[s.day]} du ${formatLong(s.date)} supprimée`, action: { label: 'Annuler', run: () => void restoreSession(s.id) } });
  };

  return (
    <div className="page">
      <header className="s-head">
        <button className="back" onClick={() => go('')} aria-label="Retour">‹</button>
        <span className="d">{DAY_LABEL[s.day]}</span>
        <input
          type="date"
          aria-label="Date de la séance"
          value={s.date}
          max={today}
          onChange={(e) => e.target.value && e.target.value <= today && update((x) => void (x.date = e.target.value))}
        />
      </header>

      <p className="kicker" style={{ marginTop: 12 }}>
        Semaine {isoWeek(s.date).week} · {s.status === 'done' ? 'Validée — modifications enregistrées' : 'Brouillon enregistré à chaque saisie'}
      </p>

      {legsOptional && <div className="banner"><span className="t">Derniers jours avant la course : cette séance Legs est facultative.</span></div>}
      {showHalving && (
        <div className="banner">
          <span className="t">Affûtage : 2 semaines avant la course. Réduire les séries de moitié ?</span>
          <div className="row-actions">
            <button
              className="btn primary small"
              onClick={() =>
                update((x) => {
                  x.halved = true;
                  for (const e of x.entries) {
                    const keep = Math.ceil(e.sets.length / 2);
                    const extra = e.sets.slice(keep).filter((z) => z.done).length;
                    e.sets = e.sets.slice(0, keep + extra);
                  }
                })
              }
            >
              Réduire
            </button>
            <button className="btn small" onClick={() => update((x) => void (x.halved = true))}>Garder</button>
          </div>
        </div>
      )}

      {s.entries.map((entry, ei) => {
        const ex = exById.get(entry.exerciseId);
        if (!ex) return null;
        const last = lastSetsFor(sessions, ex.id, s.date, s.id);
        const lastDone = last?.filter((x) => x.done);
        const sug = s.status === 'draft' ? suggest(ex, last, settings) : null;
        const noWeight = ex.load === 'none';
        const unit = ex.unit === 'sec' ? 's' : 'reps';
        const wLabel = ex.load === 'bodyweight' ? 'Lest kg' : 'kg / haltère';
        return (
          <section className="ex" key={entry.exerciseId + ei}>
            <div className="ex-name">{ex.name}</div>
            <div className="ex-meta">
              {ex.sets} × {ex.repMin}-{ex.repMax} {unit}
              {ex.perSide ? ' par côté' : ''} · repos {fmtTime(ex.rest)}
            </div>
            {lastDone && lastDone.length > 0 && (
              <div className="ex-last">
                Dernière fois :{' '}
                <b>
                  {lastDone
                    .map((x) => (noWeight ? `${x.reps}${unit === 's' ? ' s' : ''}` : `${fmtKg(x.weight)}×${x.reps}`))
                    .join(' · ')}
                </b>
              </div>
            )}
            {sug && (
              <div className="sugg">
                <span>{sug.text}</span>
                {sug.kind === 'up' && (
                  <button
                    className="btn small primary"
                    onClick={() =>
                      update((x) => {
                        for (const z of x.entries[ei].sets) if (!z.done) z.weight = sug.weight;
                      })
                    }
                  >
                    {sug.weight} kg
                  </button>
                )}
              </div>
            )}
            <div className="sets">
              <div className={'set-labels' + (noWeight ? ' noweight' : '')}>
                <span>#</span>
                {!noWeight && <span>{wLabel}</span>}
                <span>{ex.unit === 'sec' ? 'secondes' : 'reps'}</span>
                <span>ok</span>
              </div>
              {entry.sets.map((set, si) => (
                <div key={si} className={'set' + (noWeight ? ' noweight' : '') + (set.done ? ' isdone' : '')}>
                  <span className="i">{si + 1}</span>
                  {!noWeight && (
                    <Stepper
                      label={`${ex.name} série ${si + 1} poids`}
                      value={set.weight}
                      step={ex.load === 'bodyweight' ? settings.lestStep : settings.step}
                      min={ex.load === 'bodyweight' ? -50 : 0}
                      decimal
                      placeholder="kg"
                      onChange={(v) => setSet(ei, si, { weight: v })}
                    />
                  )}
                  <Stepper
                    label={`${ex.name} série ${si + 1} ${unit}`}
                    value={set.reps}
                    step={ex.unit === 'sec' ? 5 : 1}
                    placeholder={String(ex.repMin)}
                    onChange={(v) => setSet(ei, si, { reps: v })}
                  />
                  <button
                    className={'check' + (set.done ? ' on' : '')}
                    aria-label={`Série ${si + 1} faite`}
                    aria-pressed={set.done}
                    onClick={() => toggleDone(ei, si, ex)}
                  >
                    {Icon.check}
                  </button>
                </div>
              ))}
              <div className="set-actions">
                <button
                  className="link"
                  onClick={() =>
                    update((x) => {
                      const sets = x.entries[ei].sets;
                      const prev = sets[sets.length - 1];
                      sets.push({ weight: prev?.weight ?? null, reps: prev?.reps ?? null, done: false });
                    })
                  }
                >
                  + série
                </button>
                {entry.sets.length > 1 && !entry.sets[entry.sets.length - 1].done && (
                  <button className="link" onClick={() => update((x) => void x.entries[ei].sets.pop())}>
                    − série
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })}

      <h2 className="section">Ressenti</h2>
      <div className="feel">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} className={s.feeling === n ? 'on' : ''} aria-pressed={s.feeling === n} onClick={() => update((x) => void (x.feeling = x.feeling === n ? null : n))}>
            {n}
          </button>
        ))}
      </div>
      <p className="small muted">1 = très facile · 10 = à bloc</p>

      <h2 className="section">Note</h2>
      <textarea className="note" value={s.note} placeholder="Sensations, douleurs, matériel…" onChange={(e) => update((x) => void (x.note = e.target.value))} />

      <button className="btn danger block" style={{ marginTop: 28 }} onClick={() => setAskDelete(true)}>
        Supprimer la séance
      </button>

      {timer ? (
        <RestTimer timer={timer} setTimer={setTimer} />
      ) : (
        <div className="dock">
          {s.status === 'draft' ? (
            <button className="btn primary" onClick={doValidate}>Valider la séance</button>
          ) : (
            <button className="btn dark" onClick={() => go('')}>Terminé</button>
          )}
        </div>
      )}

      {askDelete && (
        <Sheet title="Supprimer ?" onClose={() => setAskDelete(false)}>
          <p>
            {DAY_LABEL[s.day]} du {formatLong(s.date)}. Tu pourras l’annuler juste après, ou la restaurer depuis la corbeille dans les réglages.
          </p>
          <div className="row-actions">
            <button className="btn" onClick={() => setAskDelete(false)}>Garder</button>
            <button className="btn primary" onClick={doDelete}>Supprimer</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

const weekOf = (s: Session) => weekKey(s.date);
