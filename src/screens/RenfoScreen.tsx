import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/context';
import { FigureButton } from '../figures/FigureView';
import { RENFO_FIGURES } from '../figures/library';
import { bell, tick, unlockAudio, useWakeLock } from '../app/device';
import { fmtTime } from '../app/ui';
import { formatShort, weekKey } from '../core/dates';
import {
  buildSteps,
  nextRoutine,
  RENFO_PER_WEEK,
  RENFO_XP,
  renfoAdvice,
  renfoBadges,
  renfosOfWeek,
  renfoStreak,
  routineSeconds,
  ROUTINES,
  type RoutineId,
} from '../core/renfo';
import { uid } from '../core/types';
import { restoreRenfo, saveRenfo, softDeleteRenfo } from '../db';

const KEY = 'renfo-live';

/** Circuit en cours, gardé hors base pour ne rien écrire tant qu'il n'est pas terminé. */
interface LiveRenfo {
  routine: RoutineId;
  rounds: number;
  startedAt: number;
  step: number;
  /** fin de l'étape en cours ; absent en pause */
  endAt?: number;
  /** secondes restantes quand en pause */
  pausedLeft?: number;
  finishedAt?: number;
}

export const readLiveRenfo = (): LiveRenfo | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
const writeLive = (l: LiveRenfo | null) => (l ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY));

/** Rattrape les étapes écoulées pendant que l'app était fermée. */
function catchUp(l: LiveRenfo, now: number): LiveRenfo {
  if (l.finishedAt || l.endAt === undefined) return l;
  const steps = buildSteps(l.rounds);
  let { step, endAt } = l;
  while (endAt <= now) {
    if (step >= steps.length - 1) return { ...l, step, endAt: undefined, finishedAt: endAt };
    step++;
    endAt += steps[step].seconds * 1000;
  }
  return { ...l, step, endAt };
}

export default function RenfoScreen() {
  const app = useApp();
  const { renfos, settings, today, go, toast } = app;
  const [live, setLiveState] = useState<LiveRenfo | null>(() => readLiveRenfo());
  const advice = renfoAdvice(settings.raceDate, today);
  const [routine, setRoutine] = useState<RoutineId>(() => nextRoutine(renfos));
  const [now, setNow] = useState(Date.now());
  const last = useRef<number | null>(null);

  const setLive = (l: LiveRenfo | null) => {
    writeLive(l);
    setLiveState(l);
  };

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  // avance automatique + bips
  useEffect(() => {
    if (!live || live.finishedAt || live.endAt === undefined) return;
    const left = Math.ceil((live.endAt - now) / 1000);
    if (last.current !== null && left !== last.current) {
      const steps = buildSteps(live.rounds);
      const st = steps[live.step];
      if (left <= 3 && left >= 1) tick();
      const move = ROUTINES[live.routine].moves[st.move];
      if (st.kind === 'work' && move.sides && left === Math.floor(st.seconds / 2)) tick();
    }
    last.current = left;
    if (live.endAt <= now) {
      const next = catchUp(live, now);
      bell();
      setLive(next);
      last.current = null;
    }
  }, [now, live]);

  useWakeLock(!!live && !live.finishedAt && live.endAt !== undefined);

  // ── Aperçu ──────────────────────────────────────────────────────────
  if (!live) {
    const r = ROUTINES[routine];
    const start = (rounds: number) => {
      unlockAudio();
      const steps = buildSteps(rounds);
      const t = Date.now();
      setLive({ routine, rounds, startedAt: t, step: 0, endAt: t + steps[0].seconds * 1000 });
    };
    const week = renfosOfWeek(renfos, weekKey(today)).length;
    return (
      <div className="page lv">
        <div className="lv-top">
          <button className="back" onClick={() => go('')} aria-label="Retour">‹</button>
          <div className="lv-clock right">
            <span className="num">{week}/{RENFO_PER_WEEK}</span>
            <span className="kicker">cette semaine</span>
          </div>
        </div>
        <div className="kicker lv-phase">Renfo course</div>
        <div className="rf-pick">
          {(Object.keys(ROUTINES) as RoutineId[]).map((id) => (
            <button key={id} className={id === routine ? 'on' : ''} aria-pressed={id === routine} onClick={() => setRoutine(id)}>
              <b>{id}</b>
              <span>{ROUTINES[id].name}</span>
            </button>
          ))}
        </div>
        <p className="small">{r.focus}.</p>
        {advice === 'rest' && <div className="banner"><span className="t">Semaine de course : le renfo est optionnel, garde tes jambes fraîches.</span></div>}
        {advice === 'light' && <div className="banner"><span className="t">Affûtage : 1 seul tour suffit, sans aller chercher la fatigue.</span></div>}
        <ol className="lv-plan">
          {r.moves.map((m, i) => (
            <li key={m.name}>
              <span className="nm fig-row">
                <span>{m.name}{m.sides ? ' · 2 côtés' : ''}</span>
                <FigureButton title={m.name} fig={RENFO_FIGURES[`${r.id}${i + 1}`]} cue={m.cue} />
              </span>
              <span className="small muted">{m.cue}</span>
            </li>
          ))}
        </ol>
        <p className="small muted">40 s d’effort, 20 s pour changer. Un bip à mi-temps sur les exercices à faire des 2 côtés.</p>
        <div className="dock col">
          {advice === 'normal' ? (
            <>
              <button className="btn primary xl" onClick={() => start(2)}>Lancer · 2 tours · {Math.round(routineSeconds(2) / 60)} min</button>
              <button className="link" onClick={() => start(1)}>Version courte : 1 tour ({Math.round(routineSeconds(1) / 60)} min)</button>
            </>
          ) : (
            <>
              <button className="btn primary xl" onClick={() => start(1)}>Lancer · 1 tour · {Math.round(routineSeconds(1) / 60)} min</button>
              <button className="link" onClick={() => start(2)}>Faire quand même 2 tours</button>
            </>
          )}
        </div>
      </div>
    );
  }

  const r = ROUTINES[live.routine];
  const steps = buildSteps(live.rounds);
  const total = routineSeconds(live.rounds);
  const workDone = steps.slice(0, live.finishedAt ? steps.length : live.step).filter((s) => s.kind === 'work').length;
  const roundsDone = live.finishedAt ? live.rounds : Math.floor(workDone / r.moves.length);

  // ── Fin ─────────────────────────────────────────────────────────────
  if (live.finishedAt) {
    const dur = Math.round((live.finishedAt - live.startedAt) / 1000);
    const week = renfosOfWeek(renfos, weekKey(today)).length;
    const save = async () => {
      const id = uid();
      await saveRenfo({ id, date: today, routine: live.routine, rounds: roundsDone, duration: dur, createdAt: Date.now() });
      setLive(null);
      const n = week + 1;
      toast({
        msg: `Renfo ${live.routine} enregistré · ${n}/${RENFO_PER_WEEK} cette semaine${n <= RENFO_PER_WEEK ? ` · +${RENFO_XP} XP` : ''}`,
        action: { label: 'Annuler', run: () => void softDeleteRenfo(id) },
      });
      go('');
    };
    return (
      <div className="page lv">
        <div className="lv-est">
          <div className="kicker">Renfo {live.routine} · {r.name}</div>
          <div className="lv-big num">{fmtTime(dur)}</div>
          <div className="muted">
            {roundsDone} tour{roundsDone > 1 ? 's' : ''} sur {live.rounds}
          </div>
        </div>
        {roundsDone === 0 && <p>Aucun tour complet : rien à enregistrer cette fois.</p>}
        <div className="dock col">
          {roundsDone > 0 && <button className="btn primary xl" onClick={save}>Enregistrer</button>}
          <button
            className="link"
            onClick={() => {
              if (roundsDone === 0 || confirm('Quitter sans enregistrer ce renfo ?')) {
                setLive(null);
                go('');
              }
            }}
          >
            {roundsDone > 0 ? 'Ne pas enregistrer' : 'Retour'}
          </button>
        </div>
      </div>
    );
  }

  // ── En cours ────────────────────────────────────────────────────────
  const st = steps[live.step];
  const paused = live.endAt === undefined;
  const left = paused ? (live.pausedLeft ?? st.seconds) : Math.max(0, Math.ceil((live.endAt! - now) / 1000));
  const move = r.moves[st.move];
  const nextWork = steps.slice(live.step + 1).find((s) => s.kind === 'work');
  const upcoming = st.kind === 'rest' && nextWork ? r.moves[nextWork.move] : null;
  const elapsedPlanned = steps.slice(0, live.step).reduce((a, s) => a + s.seconds, 0) + (st.seconds - left);
  const R = 120;
  const C = 2 * Math.PI * R;
  const frac = 1 - left / st.seconds;
  const secondSide = st.kind === 'work' && move.sides && left <= st.seconds / 2;

  const skip = () => {
    if (live.step >= steps.length - 1) return setLive({ ...live, endAt: undefined, pausedLeft: undefined, finishedAt: Date.now() });
    const step = live.step + 1;
    last.current = null;
    setLive({ ...live, step, pausedLeft: undefined, endAt: paused ? undefined : Date.now() + steps[step].seconds * 1000, ...(paused ? { pausedLeft: steps[step].seconds } : {}) });
  };

  return (
    <div className={'page lv' + (st.kind === 'rest' ? ' rf-rest' : '')}>
      <div className="lv-top">
        <button className="back" onClick={() => go('')} aria-label="Retour à l’accueil">‹</button>
        <div className="lv-clock">
          <span className="num">{fmtTime(elapsedPlanned)}</span>
          <span className="kicker">écoulé</span>
        </div>
        <div className="lv-clock right">
          <span className="num">{fmtTime(total - elapsedPlanned)}</span>
          <span className="kicker">restant</span>
        </div>
        <div className="lv-progress" style={{ width: `${(elapsedPlanned / total) * 100}%` }} />
      </div>
      <div className="kicker lv-phase">
        Tour {st.round + 1}/{live.rounds} · exercice {st.move + 1}/{r.moves.length}
      </div>
      {st.kind === 'work' ? (
        <>
          <div className="lv-name">{move.name}</div>
          <p className="rf-cue">{move.cue}</p>
          <FigureButton className="rf-fig" title={move.name} fig={RENFO_FIGURES[`${live.routine}${st.move + 1}`]} cue={move.cue} />
          {move.sides && <div className="rf-side">{secondSide ? '→ 2e côté' : '1er côté'}</div>}
        </>
      ) : (
        <>
          <div className="lv-name muted">Récup</div>
          {upcoming && (
            <div className="lv-next">
              <div className="kicker">Ensuite</div>
              <div className="nm fig-row">
                <span>{upcoming.name}</span>
                <FigureButton title={upcoming.name} fig={RENFO_FIGURES[`${live.routine}${nextWork!.move + 1}`]} cue={upcoming.cue} />
              </div>
              <div className="small">{upcoming.cue}</div>
            </div>
          )}
        </>
      )}
      <div className="lv-ring rf-ring">
        <svg viewBox="0 0 280 280" aria-hidden>
          <circle cx="140" cy="140" r={R} className="trk" />
          <circle cx="140" cy="140" r={R} className="val" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 140 140)" />
        </svg>
        <div className="lv-count num">{left}</div>
      </div>
      <div className="dock">
        <div className="grid3">
          <button
            className="btn"
            onClick={() => {
              unlockAudio();
              last.current = null;
              if (paused) setLive({ ...live, endAt: Date.now() + left * 1000, pausedLeft: undefined });
              else setLive({ ...live, endAt: undefined, pausedLeft: left });
            }}
          >
            {paused ? 'Reprendre' : 'Pause'}
          </button>
          <button className="btn" onClick={skip}>Passer</button>
          <button
            className="btn"
            onClick={() => {
              if (confirm('Arrêter le circuit ici ?')) setLive({ ...live, endAt: undefined, pausedLeft: undefined, finishedAt: Date.now() });
            }}
          >
            Arrêter
          </button>
        </div>
      </div>
    </div>
  );
}

/** Bloc d'accueil : avancement de la semaine et lancement. */
export function RenfoBlock() {
  const { renfos, today, go, settings } = useApp();
  const week = renfosOfWeek(renfos, weekKey(today)).length;
  const live = readLiveRenfo();
  const next = ROUTINES[nextRoutine(renfos)];
  const advice = renfoAdvice(settings.raceDate, today);
  const streak = renfoStreak(renfos, today);
  const badges = renfoBadges(renfos);
  return (
    <div className="rf-block">
      <div className="rf-dots" aria-label={`${week} renfo sur ${RENFO_PER_WEEK} cette semaine`}>
        {Array.from({ length: RENFO_PER_WEEK }, (_, i) => (
          <span key={i} className={i < week ? 'on' : ''} />
        ))}
        <span className="num">{week}/{RENFO_PER_WEEK}</span>
        <span className="kicker">cette semaine</span>
      </div>
      <button className="btn primary block" onClick={() => go('renfo')}>
        {live ? 'Reprendre le renfo en cours' : `Lancer ${next.id} · ${next.name}`}
      </button>
      <p className="small muted">
        {advice === 'normal' ? '12 min' : '6 min'} · {streak > 0 ? `${streak} semaine${streak > 1 ? 's' : ''} d’affilée à 3/3 · ` : ''}
        Badges renfo : {badges.filter((b) => b.earned).length}/{badges.length}
        {advice === 'rest' ? ' · semaine de course : optionnel' : advice === 'light' ? ' · affûtage : 1 tour' : ''}
      </p>
    </div>
  );
}

/** Historique et badges (Progrès > Course). */
export function RenfoHistory() {
  const { renfos, toast } = useApp();
  const list = renfos.filter((r) => !r.deletedAt).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  return (
    <>
      <h2 className="section">Renfo course</h2>
      <div className="badges">
        {renfoBadges(renfos).map((b) => (
          <div key={b.id} className={'badge' + (b.earned ? ' on' : '')} title={b.hint}>
            <span className="ic" style={{ fontSize: b.icon.length > 2 ? 20 : 26 }}>{b.icon}</span>
            <span className="bl">{b.label}</span>
          </div>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="small muted">Aucun renfo pour l’instant.</p>
      ) : (
        <ul className="list">
          {list.slice(0, 20).map((x) => (
            <li key={x.id} className="item">
              <span className="tag" style={{ background: 'var(--pine)' }}>{x.routine}</span>
              <span>
                {formatShort(x.date)} · {ROUTINES[x.routine].name} · {x.rounds} tour{x.rounds > 1 ? 's' : ''} · {fmtTime(x.duration)}
              </span>
              <button
                className="chev"
                aria-label="Supprimer"
                onClick={() => {
                  void softDeleteRenfo(x.id);
                  toast({ msg: 'Renfo supprimé', action: { label: 'Annuler', run: () => void restoreRenfo(x.id) } });
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
