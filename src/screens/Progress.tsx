import { useState } from 'react';
import { useApp } from '../app/context';
import { fmtKg } from '../app/ui';
import { formatDayMonth, formatShort } from '../core/dates';
import { exerciseHistory, type Perf } from '../core/stats';
import { DAY_LABEL, DAYS, type Day, type Exercise } from '../core/types';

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
  const [day, setDay] = useState<Day>(initial?.day ?? 'push');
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
          <button key={d} className={d === day ? 'on' : ''} onClick={() => { setDay(d); go('progres'); }}>
            {DAY_LABEL[d]}
          </button>
        ))}
      </div>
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
    </div>
  );
}
