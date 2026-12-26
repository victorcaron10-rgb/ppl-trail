import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/context';
import { FigureButton } from '../figures/FigureView';
import { figureFor } from '../figures/library';
import { bell, tick, unlockAudio, useWakeLock } from '../app/device';
import { fmtKg, fmtTime, Stepper } from '../app/ui';
import { validateWithSummary } from '../app/validate';
import { formatShort } from '../core/dates';
import { after, estimateRemaining, fmtDuration, nextPending, pickSetToDrop, SESSION_BUDGET, WARMUP, WARMUP_SECONDS, type Cursor } from '../core/live';
import { isHalvingPeriod } from '../core/race';
import { suggest } from '../core/suggest';
import { DAY_LABEL, uid, type Day, type Exercise, type LiveState, type Session, type SetEntry } from '../core/types';
import { buildEntries, db, lastSetsFor, saveSession } from '../db';

const clock = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');

function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Compte à rebours avec bips à 3-2-1 et cloche à zéro (une seule fois par phase). */
function useCountdown(endAt: number | undefined, now: number) {
  const left = endAt ? Math.ceil((endAt - now) / 1000) : 0;
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!endAt) return;
    if (last.current === null) {
      // première mesure : pas de bip rétroactif (réouverture de l'app)
      last.current = left;
      return;
    }
    if (left !== last.current) {
      if (left <= 3 && left >= 1) tick();
      if (left <= 0 && last.current > 0) bell();
      last.current = left;
    }
  }, [left, endAt]);
  useEffect(() => {
    last.current = null;
  }, [endAt]);
  return left;
}

/**
 * Séance guidée. Avec `day`, l'écran de départ est un aperçu en mémoire :
 * rien n'est enregistré tant que la séance n'est pas lancée.
 */
export default function LiveScreen({ id, day }: { id?: string; day?: Day }) {
  const app = useApp();
  const { exercises, sessions, settings, go, toast, today } = app;
  const [s, setS] = useState<Session | null | undefined>(undefined);
  const persisted = useRef(!!id);
  const now = useNow();

  useEffect(() => {
    if (id) {
      db.sessions.get(id).then((x) => setS(x && !x.deletedAt ? x : null));
    } else if (day) {
      const t = Date.now();
      setS({
        id: uid(),
        day,
        date: today,
        status: 'draft',
        entries: buildEntries(exercises, sessions, day, today),
        note: '',
        feeling: null,
        createdAt: t,
        updatedAt: t,
        live: { phase: 'ready', e: 0, s: 0 },
      });
    }
    // aperçu construit une seule fois à l'ouverture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, day]);

  const live: LiveState = s?.live ?? { phase: 'ready', e: 0, s: 0 };
  useWakeLock(!!s && s.status === 'draft' && live.phase !== 'ready');
  const left = useCountdown(live.phase === 'rest' || live.phase === 'warmup' ? live.endAt : undefined, now);

  if (s === undefined) return null;
  if (s === null || s.status === 'done') {
    return (
      <div className="page">
        <p>{s ? 'Cette séance est déjà validée.' : 'Séance introuvable.'}</p>
        <button className="btn" onClick={() => go(s ? `seance/${s.id}` : '')}>{s ? 'Voir la séance' : 'Retour'}</button>
      </div>
    );
  }

  const exById = new Map(exercises.map((e) => [e.id, e]));
  const update = (fn: (x: Session) => void) => {
    const next: Session = structuredClone(s);
    fn(next);
    setS(next);
    if (persisted.current) void saveSession(next);
  };
  /** Enregistre l'aperçu (au lancement) et bascule sur l'adresse de la séance. */
  const persist = async (next: Session, route: 'live' | 'seance') => {
    persisted.current = true;
    setS(next);
    await saveSession(next);
    window.location.replace(`#/${route}/${next.id}`);
  };
  const setLive = (x: Session, l: LiveState) => void (x.live = l);

  const cur: Cursor | null = nextPending(s.entries, { e: live.e, s: live.s });
  const elapsed = s.startedAt ? (now - s.startedAt) / 1000 : 0;
  const restLeft = live.phase === 'rest' || live.phase === 'warmup' ? Math.max(0, left) : 0;
  const remaining = restLeft + estimateRemaining(s.entries, exById, cur, { warmup: live.phase === 'ready' });
  const projectedEnd = (s.startedAt ?? now) + (elapsed + remaining) * 1000;
  const totalSets = s.entries.reduce((n, e) => n + e.sets.length, 0);
  const doneSets = s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  const overBudget = s.startedAt !== undefined && !s.budgetDismissed && elapsed + remaining > SESSION_BUDGET + 60;

  const goWork = (x: Session, c: Cursor | null) => setLive(x, c ? { phase: 'work', e: c.e, s: c.s } : { phase: 'finish', e: live.e, s: live.s });

  // ── Barre du haut ───────────────────────────────────────────────────
  const topBar = (
    <header className="lv-top">
      <button className="back" onClick={() => go('')} aria-label="Quitter (la séance reste en cours)">✕</button>
      <div className="lv-clock">
        <span className="num">{fmtTime(elapsed)}</span>
        <span className="kicker">écoulé</span>
      </div>
      <div className="lv-clock right">
        <span className="num">~{fmtDuration(remaining)}</span>
        <span className="kicker">fin {clock(projectedEnd)}</span>
      </div>
      <div className="lv-progress" style={{ width: `${(doneSets / totalSets) * 100}%` }} />
    </header>
  );

  const budgetBanner = overBudget && cur && (
    <div className="banner lv-budget">
      <span className="t">Fin estimée {clock(projectedEnd)} : au-delà d’1 h. Pas grave, c’est toi qui vois.</span>
      <div className="row-actions" style={{ marginTop: 0 }}>
      <button className="btn small" onClick={() => update((x) => void (x.budgetDismissed = true))}>Ignorer</button>
      <button
        className="btn small"
        onClick={() => {
          const d = pickSetToDrop(s.entries, cur);
          if (!d) return toast({ msg: 'Plus rien à retirer.' });
          const name = exById.get(s.entries[d.e].exerciseId)?.name;
          update((x) => void x.entries[d.e].sets.splice(d.s, 1));
          toast({ msg: `Série retirée : ${name}` });
        }}
      >
        Retirer 1 série
      </button>
      </div>
    </div>
  );

  // ── Prêt ────────────────────────────────────────────────────────────
  if (live.phase === 'ready') {
    const est = estimateRemaining(s.entries, exById, nextPending(s.entries, { e: 0, s: 0 }), { warmup: true });
    const start = (warmup: boolean) => {
      unlockAudio();
      const x: Session = structuredClone(s);
      x.startedAt = Date.now();
      if (warmup) setLive(x, { phase: 'warmup', e: 0, s: 0, endAt: Date.now() + WARMUP_SECONDS * 1000, total: WARMUP_SECONDS });
      else goWork(x, nextPending(x.entries, { e: 0, s: 0 }));
      if (persisted.current) {
        setS(x);
        void saveSession(x);
      } else void persist(x, 'live');
    };
    const halving = !s.halved && isHalvingPeriod(settings.raceDate, s.date);
    return (
      <div className="page lv">
        <header className="s-head">
          <button className="back" onClick={() => go('')} aria-label="Retour">‹</button>
          <span className="d">{DAY_LABEL[s.day]}</span>
          <span className="kicker" style={{ marginLeft: 'auto' }}>{formatShort(s.date)}</span>
        </header>
        <div className="lv-est">
          <div className="kicker">Durée estimée</div>
          <div className="lv-big num">{fmtDuration(est)}</div>
          <div className="muted">échauffement compris · fin vers {clock(Date.now() + est * 1000)}</div>
        </div>
        {halving && (
          <div className="banner">
            <span className="t">Affûtage : 2 semaines avant la course. Réduire les séries de moitié ?</span>
            <div className="row-actions">
              <button
                className="btn primary small"
                onClick={() =>
                  update((x) => {
                    x.halved = true;
                    for (const e of x.entries) e.sets = e.sets.slice(0, Math.ceil(e.sets.length / 2));
                  })
                }
              >
                Réduire
              </button>
              <button className="btn small" onClick={() => update((x) => void (x.halved = true))}>Garder</button>
            </div>
          </div>
        )}
        <ol className="lv-plan">
          {s.entries.map((en, i) => {
            const ex = exById.get(en.exerciseId);
            if (!ex) return null;
            const w = en.sets[0]?.weight;
            return (
              <li key={i}>
                <span className="nm">{ex.name}</span>
                <span className="muted small">
                  {en.sets.length} × {ex.repMin}-{ex.repMax}
                  {ex.unit === 'sec' ? ' s' : ''}
                  {ex.load !== 'none' && w !== null && w !== undefined ? ` · ${fmtKg(w)} kg` : ''} · repos {fmtTime(ex.rest)}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="dock column">
          <button className="btn primary xl" onClick={() => start(true)}>Lancer</button>
          <div className="row-actions" style={{ marginTop: 0 }}>
            <button className="link" onClick={() => start(false)}>Sans échauffement</button>
            <button
              className="link"
              onClick={() => {
                const { live: _l, ...plain } = s;
                if (persisted.current) go(`seance/${s.id}`);
                else void persist(plain, 'seance');
              }}
            >
              Mode liste
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Échauffement ────────────────────────────────────────────────────
  if (live.phase === 'warmup') {
    const over = left <= 0;
    return (
      <div className={'page lv' + (over ? ' lv-go' : '')}>
        {topBar}
        <div className="kicker lv-phase">Échauffement · kettlebell 10 kg</div>
        <div className="lv-count num">{over ? 'GO' : fmtTime(left)}</div>
        <ul className="lv-warm">
          {WARMUP[s.day].map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        <p className="muted small">2 tours, sans forcer.</p>
        <div className="dock">
          <button className="btn primary xl" onClick={() => update((x) => goWork(x, nextPending(x.entries, { e: 0, s: 0 })))}>
            {over ? 'Première série' : 'Échauffé, on y va'}
          </button>
        </div>
      </div>
    );
  }

  // ── Fin ─────────────────────────────────────────────────────────────
  if (live.phase === 'finish' || !cur) {
    const skipped = totalSets - doneSets;
    return (
      <div className="page lv">
        {topBar}
        <div className="lv-est">
          <div className="kicker">Séance terminée</div>
          <div className="lv-big num">{fmtDuration(elapsed)}</div>
          <div className="muted">
            {doneSets} série{doneSets > 1 ? 's' : ''} faite{doneSets > 1 ? 's' : ''}
            {skipped > 0 ? ` · ${skipped} passée${skipped > 1 ? 's' : ''}` : ''}
          </div>
        </div>
        {skipped > 0 && (
          <button className="btn block" onClick={() => update((x) => goWork(x, nextPending(x.entries, { e: 0, s: 0 })))}>
            Faire les séries passées
          </button>
        )}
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
        <div className="dock">
          <button
            className="btn primary xl"
            onClick={async () => {
              const msg = await validateWithSummary({ ...s, finishedAt: s.finishedAt ?? Date.now() }, app);
              if (!msg) return toast({ msg: 'Aucune série faite : rien à valider.' });
              toast({ msg });
              go('');
            }}
          >
            Valider la séance
          </button>
        </div>
      </div>
    );
  }

  const entry = s.entries[cur.e];
  const ex = exById.get(entry.exerciseId);
  if (!ex) return null;
  const set = entry.sets[cur.s];
  const last = lastSetsFor(sessions, ex.id, s.date, s.id);
  const lastDone = last?.filter((x) => x.done);
  const lastSame = lastDone?.[Math.min(cur.s, (lastDone?.length ?? 1) - 1)];
  const unit = ex.unit === 'sec' ? 's' : 'reps';

  // ── Repos ───────────────────────────────────────────────────────────
  if (live.phase === 'rest') {
    const over = left <= 0;
    const total = live.total ?? ex.rest;
    const prev = findPrevDone(s.entries, cur);
    const prevEx = prev ? exById.get(s.entries[prev.e].exerciseId) : undefined;
    const newExercise = prev && prev.e !== cur.e;
    const R = 120;
    const C = 2 * Math.PI * R;
    const frac = over ? 1 : 1 - Math.max(0, left) / total;
    return (
      <div className={'page lv' + (over ? ' lv-go' : '')}>
        {topBar}
        {budgetBanner}
        <div className="kicker lv-phase">{over ? 'C’est reparti' : 'Repos'}</div>
        <div className="lv-ring">
          <svg viewBox="0 0 280 280" aria-hidden>
            <circle cx="140" cy="140" r={R} className="trk" />
            <circle cx="140" cy="140" r={R} className="val" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 140 140)" />
          </svg>
          <div className="lv-count num">{over ? `+${fmtTime(-left)}` : fmtTime(left)}</div>
        </div>
        <div className="lv-adj">
          <button onClick={() => update((x) => setLive(x, { ...live, endAt: (live.endAt ?? Date.now()) - 15000, total: Math.max(15, total - 15) }))}>−15 s</button>
          <button onClick={() => update((x) => setLive(x, { ...live, endAt: Math.max(Date.now(), live.endAt ?? Date.now()) + 15000, total: total + 15 }))}>+15 s</button>
        </div>

        <div className="lv-next">
          <div className="kicker">{newExercise ? 'Exercice suivant' : 'Prochaine série'}</div>
          <div className="nm fig-row">
            <span>{ex.name}</span>
            <FigureButton title={ex.name} fig={figureFor(ex.name)?.fig} cue={figureFor(ex.name)?.cue} />
          </div>
          <div>
            Série {cur.s + 1}/{entry.sets.length}
            {ex.load !== 'none' && set.weight !== null ? ` · ${fmtKg(set.weight)} kg${ex.load === 'bodyweight' ? ' de lest' : ''}` : ''}
            {set.reps !== null ? ` × ${set.reps}${ex.unit === 'sec' ? ' s' : ''}` : ''}
          </div>
          {newExercise && ex.load === 'dumbbell' && set.weight !== null && <div className="small">Règle tes haltères à {fmtKg(set.weight)} kg.</div>}
        </div>

        {prev && prevEx && (
          <PrevSetEditor
            ex={prevEx}
            set={s.entries[prev.e].sets[prev.s]}
            step={prevEx.load === 'bodyweight' ? settings.lestStep : settings.step}
            onChange={(patch) => update((x) => Object.assign(x.entries[prev.e].sets[prev.s], patch))}
          />
        )}

        <div className="dock">
          <button className={'btn xl ' + (over ? 'dark' : 'primary')} onClick={() => update((x) => setLive(x, { phase: 'work', e: cur.e, s: cur.s }))}>
            {over ? 'C’est parti' : 'Passer le repos'}
          </button>
        </div>
      </div>
    );
  }

  // ── Série en cours ──────────────────────────────────────────────────
  const firstOfExercise = entry.sets.slice(0, cur.s).every((x) => !x.done);
  const sug = firstOfExercise ? suggest(ex, last, settings) : null;
  const exIndex = cur.e + 1;
  const setWeight = (v: number | null) =>
    update((x) => {
      const sets = x.entries[cur.e].sets;
      const old = sets[cur.s].weight;
      sets[cur.s].weight = v;
      // propage aux séries suivantes non faites qui avaient la même charge
      for (let i = cur.s + 1; i < sets.length; i++) if (!sets[i].done && sets[i].weight === old) sets[i].weight = v;
    });
  const done = () => {
    unlockAudio();
    update((x) => {
      x.entries[cur.e].sets[cur.s].done = true;
      if (x.entries[cur.e].sets[cur.s].reps === null) x.entries[cur.e].sets[cur.s].reps = ex.repMin;
      const nx = after(x.entries, cur);
      if (!nx) {
        x.finishedAt = Date.now();
        setLive(x, { phase: 'finish', e: cur.e, s: cur.s });
      } else setLive(x, { phase: 'rest', e: nx.e, s: nx.s, endAt: Date.now() + ex.rest * 1000, total: ex.rest });
    });
  };
  const skip = () =>
    update((x) => {
      const nx = after(x.entries, cur);
      goWork(x, nx);
    });

  return (
    <div className="page lv">
      {topBar}
      {budgetBanner}
      <div className="kicker lv-phase">
        Exercice {exIndex}/{s.entries.length} · Série {cur.s + 1}/{entry.sets.length}
      </div>
      <h1 className="lv-name">{ex.name}</h1>
      <div className="ex-meta fig-row">
        <span>
          Objectif {ex.repMin}-{ex.repMax} {unit}
          {ex.perSide ? ' par côté' : ''} · repos {fmtTime(ex.rest)}
        </span>
        <FigureButton title={ex.name} fig={figureFor(ex.name)?.fig} cue={figureFor(ex.name)?.cue} />
      </div>
      {lastSame && (
        <div className="ex-last">
          Dernière fois, série {cur.s + 1} :{' '}
          <b>{ex.load === 'none' ? `${lastSame.reps} ${unit}` : `${fmtKg(lastSame.weight)} kg × ${lastSame.reps}`}</b>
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
                  for (const z of x.entries[cur.e].sets) if (!z.done) z.weight = sug.weight;
                })
              }
            >
              {sug.weight} kg
            </button>
          )}
        </div>
      )}

      <div className="lv-inputs">
        {ex.load !== 'none' && (
          <div>
            <div className="kicker">{ex.load === 'bodyweight' ? 'Lest (kg)' : 'Kg par haltère'}</div>
            <Stepper
              xl
              label="Poids"
              value={set.weight}
              step={ex.load === 'bodyweight' ? settings.lestStep : settings.step}
              min={ex.load === 'bodyweight' ? -50 : 0}
              decimal
              placeholder="kg"
              onChange={setWeight}
            />
          </div>
        )}
        <div>
          <div className="kicker">{ex.unit === 'sec' ? 'Secondes' : 'Répétitions'}{ex.perSide ? ' (par côté)' : ''}</div>
          <Stepper
            xl
            label={ex.unit === 'sec' ? 'Secondes' : 'Répétitions'}
            value={set.reps}
            step={ex.unit === 'sec' ? 5 : 1}
            placeholder={String(ex.repMin)}
            onChange={(v) => update((x) => void (x.entries[cur.e].sets[cur.s].reps = v))}
          />
        </div>
        {ex.unit === 'sec' && <HoldTimer target={ex.repMax} onStop={(sec) => update((x) => void (x.entries[cur.e].sets[cur.s].reps = sec))} />}
      </div>

      <div className="dock column">
        <button className="btn primary xl" onClick={done}>
          Série faite ✓
        </button>
        <div className="row-actions" style={{ marginTop: 0 }}>
          <button className="link" onClick={skip}>Passer cette série</button>
          <button className="link" onClick={() => go(`seance/${s.id}`)}>Voir toute la séance</button>
        </div>
      </div>
    </div>
  );
}

function findPrevDone(entries: Session['entries'], cur: Cursor): Cursor | null {
  for (let e = cur.e; e >= 0; e--) {
    const start = e === cur.e ? cur.s - 1 : entries[e].sets.length - 1;
    for (let s = start; s >= 0; s--) if (entries[e].sets[s].done) return { e, s };
  }
  return null;
}

/** Correction rapide de la série qu'on vient de finir, pendant le repos. */
function PrevSetEditor({ ex, set, step, onChange }: { ex: Exercise; set: SetEntry; step: number; onChange: (p: Partial<SetEntry>) => void }) {
  return (
    <div className="lv-prev">
      <div className="kicker">Série faite · {ex.name}</div>
      <div className={'lv-prev-row' + (ex.load === 'none' ? ' one' : '')}>
        {ex.load !== 'none' && <Stepper label="Poids de la série faite" value={set.weight} step={step} min={ex.load === 'bodyweight' ? -50 : 0} decimal onChange={(v) => onChange({ weight: v })} />}
        <Stepper label="Reps de la série faite" value={set.reps} step={ex.unit === 'sec' ? 5 : 1} onChange={(v) => onChange({ reps: v })} />
      </div>
    </div>
  );
}

/** Chrono pour les exercices en secondes (gainage). */
function HoldTimer({ target, onStop }: { target: number; onStop: (sec: number) => void }) {
  const [start, setStart] = useState<number | null>(null);
  const now = useNow(200);
  const sec = start ? Math.floor((now - start) / 1000) : 0;
  const beeped = useRef(false);
  useEffect(() => {
    if (start && sec >= target && !beeped.current) {
      beeped.current = true;
      bell();
    }
  }, [sec, start, target]);
  return start ? (
    <button
      className={'btn xl ' + (sec >= target ? 'primary' : 'dark')}
      onClick={() => {
        onStop(sec);
        setStart(null);
      }}
    >
      Stop · {sec} s
    </button>
  ) : (
    <button
      className="btn xl"
      onClick={() => {
        unlockAudio();
        beeped.current = false;
        setStart(Date.now());
      }}
    >
      Lancer le chrono ({target} s)
    </button>
  );
}
