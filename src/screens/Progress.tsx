import { useState } from 'react';
import { useApp } from '../app/context';
import { fmtKg } from '../app/ui';
import { formatDayMonth, formatShort } from '../core/dates';
import { exerciseHistory, type Perf } from '../core/stats';
import { DAY_LABEL, DAYS, RUN_TYPE_LABEL, type Day, type Exercise, type Run } from '../core/types';
import { CASSEL, fmtExact, fmtHMS, liveRuns, pace, runBadges, runTotals, weeklyKm } from '../core/extras';
import { buildPlan, PHASE_ADVICE, PHASE_LABEL, weekProgress } from '../core/plan';
import { parseWeekKey, weekMonday } from '../core/dates';
import { RenfoHistory } from './RenfoScreen';
import { weekKey } from '../core/dates';
import { RunSheet } from '../app/RunSheet';
import { PlanSheet } from '../app/PlanSheet';

function Chart({ points, ex }: { points: { date: string; best: Perf }[]; ex: Exercise }) {
  const W = 358;
  const H = 200;
  const pad = { l: 30, r: 30, t: 12, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const showW = ex.load !== 'none';
  const ws = points.map((p) => p.best.weight);
  const rs = points.map((p) => p.best.reps);
  const wMin = Math.min(...ws, 0);
  const wMax = Math.max(...ws, 5);
  const rMax = Math.max(...rs, ex.repMax);
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const yw = (v: number) => pad.t + ih - ((v - wMin) / (wMax - wMin || 1)) * ih;
  const yr = (v: number) => pad.t + ih - (v / rMax) * ih;
  const bw = Math.max(3, Math.min(18, iw / points.length - 4));
  const ticks = [0, 0.5, 1].map((f) => f);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Courbe de ${ex.name}`}>
      {ticks.map((f) => (
        <g key={f}>
          <line className="grid" x1={pad.l} x2={W - pad.r} y1={pad.t + ih * (1 - f)} y2={pad.t + ih * (1 - f)} />
          {showW && (
            <text className="axis" x={pad.l - 6} y={pad.t + ih * (1 - f) + 4} textAnchor="end">
              {Math.round(wMin + (wMax - wMin) * f)}
            </text>
          )}
          <text className="axis" x={W - pad.r + 6} y={pad.t + ih * (1 - f) + 4}>
            {Math.round(rMax * f)}
          </text>
        </g>
      ))}
      {showW ? (
        <>
          {points.map((p, i) => (
            <rect key={i} className="r" x={x(i) - bw / 2} y={yr(p.best.reps)} width={bw} height={pad.t + ih - yr(p.best.reps)} />
          ))}
          <polyline className="w" points={points.map((p, i) => `${x(i)},${yw(p.best.weight)}`).join(' ')} />
          {points.map((p, i) => (
            <circle key={i} className="wd" cx={x(i)} cy={yw(p.best.weight)} r={4} />
          ))}
        </>
      ) : (
        <>
          <polyline className="w" points={points.map((p, i) => `${x(i)},${yr(p.best.reps)}`).join(' ')} />
          {points.map((p, i) => (
            <circle key={i} className="wd" cx={x(i)} cy={yr(p.best.reps)} r={4} />
          ))}
        </>
      )}
      <text className="axis" x={pad.l} y={H - 6}>{formatDayMonth(points[0].date)}</text>
      {points.length > 1 && (
        <text className="axis" x={W - pad.r} y={H - 6} textAnchor="end">{formatDayMonth(points[points.length - 1].date)}</text>
      )}
    </svg>
  );
}

export default function Progress({ exerciseId }: { exerciseId?: string }) {
  const { exercises, stats, go } = useApp();
  const initial = exercises.find((e) => e.id === exerciseId);
  const [dayState, setDay] = useState<Day | 'course'>(exerciseId === 'course' ? 'course' : (initial?.day ?? 'push'));
  const isCourse = dayState === 'course';
  const day: Day = isCourse ? 'push' : (dayState as Day);
  const withHistory = new Set(stats.records.keys());
  const list = exercises
    .filter((e) => e.day === day && (!e.archived || withHistory.has(e.id)))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.order - b.order);
  const ex = (initial && initial.day === day ? initial : undefined) ?? list[0];
  const hist = ex ? exerciseHistory(stats.done, ex.id) : [];
  const rec = ex ? stats.records.get(ex.id) : undefined;
  const unit = ex?.unit === 'sec' ? 's' : 'reps';
  const fmtPerf = (p: Perf) => (ex?.load === 'none' ? `${p.reps} ${unit}` : `${fmtKg(p.weight)} kg × ${p.reps}`);

  return (
    <div className="page">
      <h1 className="title">Progrès</h1>
      <div className="seg">
        {DAYS.map((d) => (
          <button key={d} className={!isCourse && d === day ? 'on' : ''} onClick={() => { setDay(d); go('progres'); }}>
            {DAY_LABEL[d]}
          </button>
        ))}
        <button className={isCourse ? 'on' : ''} onClick={() => { setDay('course'); go('progres/course'); }}>Course</button>
      </div>
      {isCourse ? <RunProgress /> : <>
      <div className="chips" style={{ marginTop: 12 }}>
        {list.map((e) => (
          <button key={e.id} className={e.id === ex?.id ? 'on' : ''} onClick={() => go(`progres/${e.id}`)}>
            {e.name}
            {e.archived ? ' (archivé)' : ''}
          </button>
        ))}
      </div>

      {ex && (
        <>
          <div className="record">
            <div className="kicker" style={{ color: 'inherit', opacity: 0.75 }}>Record · {ex.name}</div>
            {rec ? (
              <>
                <div className="v">{fmtPerf(rec)}</div>
                <div className="small">
                  {formatShort(rec.date)}
                  {ex.load === 'dumbbell' ? ' · par haltère' : ex.load === 'bodyweight' ? ' · lest' : ''}
                  {ex.perSide ? ' · par côté' : ''}
                </div>
              </>
            ) : (
              <div className="v" style={{ fontSize: 34 }}>Pas encore</div>
            )}
          </div>

          {hist.length > 0 ? (
            <>
              <Chart points={hist.map((h) => ({ date: h.session.date, best: h.best }))} ex={ex} />
              <p className="legend">
                {ex.load !== 'none' ? (
                  <>
                    <span><b style={{ color: 'var(--accent)' }}>●</b> {ex.load === 'bodyweight' ? 'lest' : 'poids'} (kg, gauche)</span>
                    <span>▮ {unit} de la meilleure série (droite)</span>
                  </>
                ) : (
                  <span>{unit} de la meilleure série</span>
                )}
              </p>
              <h2 className="section">Historique</h2>
              <ul className="list hist">
                {[...hist].reverse().map((h) => {
                  const isPR = stats.prBySession.get(h.session.id)?.includes(ex.id);
                  return (
                    <li key={h.session.id}>
                      <button className="item" onClick={() => go(`seance/${h.session.id}`)}>
                        <span style={{ minWidth: 78 }} className="small">{formatShort(h.session.date)}</span>
                        <span className="sets-txt">
                          {h.sets.map((x) => (ex.load === 'none' ? `${x.reps}` : `${fmtKg(x.weight)}×${x.reps}`)).join(' · ')}
                          {isPR && <span className="pr"> RECORD</span>}
                        </span>
                        <span className="chev">›</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="muted" style={{ marginTop: 16 }}>Aucune série validée pour cet exercice. La première séance fixera ta référence.</p>
          )}
        </>
      )}
      </>}
    </div>
  );
}

function RunProgress() {
  const { runs, today } = useApp();
  const [edit, setEdit] = useState<Run | null | 'new'>(null);
  const all = runTotals(runs);
  const yearRuns = liveRuns(runs).filter((r) => r.date.startsWith(today.slice(0, 4)));
  const year = runTotals(yearRuns);
  const weeks = weeklyKm(runs, weekKey(today), 12);
  const max = Math.max(10, ...weeks.map((w) => w.km));
  const list = [...liveRuns(runs)].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  const fmtKm = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
  const W = 358, H = 150, bw = W / 12;
  return (
    <>
      <div className="record">
        <div className="kicker" style={{ color: 'inherit', opacity: 0.75 }}>Depuis le début</div>
        <div className="v">{fmtKm(all.km)} km</div>
        <div className="small">
          {all.dplus.toLocaleString('fr-FR')} m D+ · {Math.floor(all.dplus / CASSEL)} × mont Cassel · {all.count} sortie{all.count > 1 ? "s" : ""} · {fmtHMS(all.seconds)}
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        Cette année : {fmtKm(year.km)} km · {year.dplus.toLocaleString('fr-FR')} m D+
      </p>
      <svg className="chart run-bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Kilomètres par semaine, 12 dernières semaines">
        {weeks.map((w, i) => {
          const h = ((H - 26) * w.km) / max;
          return (
            <g key={w.week}>
              <rect className="bg" x={i * bw + 3} y={4} width={bw - 6} height={H - 26} />
              <rect className="b" x={i * bw + 3} y={4 + (H - 26) - h} width={bw - 6} height={h} />
              {w.km > 0 && <text x={i * bw + bw / 2} y={4 + (H - 26) - h - 4} textAnchor="middle">{Math.round(w.km)}</text>}
              <text x={i * bw + bw / 2} y={H - 6} textAnchor="middle">{w.week.slice(-2)}</text>
            </g>
          );
        })}
      </svg>
      <p className="legend"><span>km par semaine · 12 dernières semaines (n° de semaine)</span></p>
      <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => setEdit('new')}>+ Ajouter une sortie</button>
      <PlanTable />
      <RenfoHistory />
      <h2 className="section">Badges course</h2>
      <div className="badges">
        {runBadges(runs).map((b) => (
          <div key={b.id} className={'badge' + (b.earned ? ' on' : '')} title={b.hint}>
            <span className="ic" style={{ fontSize: b.icon.length > 3 ? 20 : 26 }}>{b.icon}</span>
            <span className="bl">{b.label}</span>
          </div>
        ))}
      </div>
      <p className="small muted">Touche un badge pour voir la condition. Les étapes suivent tes vraies sorties : corriger ou supprimer une sortie met tout à jour.</p>
      <h2 className="section">Sorties</h2>
      {list.length === 0 ? (
        <p className="muted">Aucune sortie pour l’instant.</p>
      ) : (
        <ul className="list">
          {list.map((r) => (
            <li key={r.id}>
              <button className="item" onClick={() => setEdit(r)}>
                <span className="tag" style={{ background: 'var(--pine)' }}>{RUN_TYPE_LABEL[r.type].split(' ')[0]}</span>
                <span>
                  <span className="sets-txt">{fmtKm(r.distance)} km · {r.elevation} m D+</span>
                  <br />
                  <span className="small muted">{formatShort(r.date)} · {fmtExact(r.duration)} · {pace(r.distance, r.duration)}/km</span>
                </span>
                <span className="chev">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {edit && <RunSheet run={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function PlanTable() {
  const { runs, today, settings } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const wk = weekKey(today);
  const plan = buildPlan({ ...settings, runs, today, baseKm: settings.runBaseKm });
  if (!plan.length) return null;
  const cur = plan.find((w) => w.week === wk) ?? plan[0];
  return (
    <>
      <h2 className="section">Plan jusqu’au jour J</h2>
      {open && <PlanSheet plan={plan} week={open} onClose={() => setOpen(null)} />}
      <div className="plan-card">
        <div className="pc-head">
          <span className="display" style={{ fontSize: 24 }}>Cette semaine : {PHASE_LABEL[cur.phase]}</span>
        </div>
        <ul className="advice">
          {PHASE_ADVICE[cur.phase].map((a) => <li key={a}>{a}</li>)}
        </ul>
      </div>
      <p className="small muted">Touche une semaine pour voir ses sorties.</p>
      <table className="plan">
        <thead>
          <tr><th>Sem.</th><th>Phase</th><th>km</th><th>D+</th><th>Long</th><th aria-hidden /></tr>
        </thead>
        <tbody>
          {plan.map((w) => {
            const done = w.week <= wk ? weekProgress(runs, w.week) : null;
            return (
              <tr key={w.week} className={(w.week === wk ? 'cur ' : '') + (w.recovery ? 'rec ' : '') + 'ph-' + w.phase} onClick={() => setOpen(w.week)}>
                <td>
                  <button className="wkb" aria-label={`Voir la semaine ${parseWeekKey(w.week).week}`}>{parseWeekKey(w.week).week}</button>
                  <br />
                  <span className="muted">{formatDayMonth(weekMonday(w.week))}</span>
                </td>
                <td>{w.n === 0 ? 'Course' : PHASE_LABEL[w.phase]}{w.recovery ? ' ↓' : ''}</td>
                <td>{done ? <>{Math.round(done.km)}<span className="muted">/{w.km}</span></> : w.km}</td>
                <td>{done ? <>{done.dplus}<span className="muted">/{w.dplus}</span></> : w.dplus}</td>
                <td>{w.longRun || '–'}</td>
                <td className="go" aria-hidden>›</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small muted">
        Suggestions indicatives : +10 % par semaine au plus, une semaine allégée (↓) toutes les 4, affûtage les 2 dernières semaines. Le plan se recale chaque semaine sur tes vraies sorties. Écoute ton corps avant tout.
      </p>
    </>
  );
}
