import { useState } from 'react';
import { useApp } from '../app/context';
import { Sheet } from '../app/ui';
import { formatDayMonth, formatShort, parseWeekKey, weekKey, weekMonday, weekMonth, weeksInYear, type WeekKey } from '../core/dates';
import { isRestWeek } from '../core/race';
import { DAY_LABEL, DAYS, type JokerReason } from '../core/types';
import { addJoker, removeJoker } from '../db';
import { liveRuns, runsOfWeek, runTotals, pace } from '../core/extras';
import { RUN_TYPE_LABEL } from '../core/types';

const pad = (n: number) => String(n).padStart(2, '0');

export default function Year() {
  const { stats, today, sessions, settings, runs } = useApp();
  const [year, setYear] = useState(parseWeekKey(weekKey(today)).year);
  const [open, setOpen] = useState<WeekKey | null>(null);
  const current = weekKey(today);
  const n = weeksInYear(year);
  const keys = Array.from({ length: n }, (_, i) => `${year}-W${pad(i + 1)}`);

  const yearDone = stats.done.filter((s) => weekKey(s.date).startsWith(`${year}-`));
  const completeWeeks = keys.filter((k) => stats.weeks.get(k)?.complete).length;
  const byDay = DAYS.map((d) => yearDone.filter((s) => s.day === d).length);
  const yearXp = yearDone.reduce((a, s) => a + (stats.xpBySession.get(s.id) ?? 0), 0) + completeWeeks * 150;
  const hasData = sessions.length > 0 || runs.length > 0;
  const yr = runTotals(liveRuns(runs).filter((r) => weekKey(r.date).startsWith(`${year}-`)));

  return (
    <div className="page">
      <h1 className="title">Année</h1>
      <div className="year-nav">
        <button onClick={() => setYear(year - 1)} aria-label="Année précédente">‹</button>
        <span className="display" style={{ fontSize: 56 }}>{year}</span>
        <button onClick={() => setYear(year + 1)} aria-label="Année suivante">›</button>
      </div>

      <div className="totals">
        <div>
          <div className="v">{yearDone.length}</div>
          <div className="l">séances</div>
        </div>
        <div>
          <div className="v">{completeWeeks}<span style={{ fontSize: 20 }}>/{n}</span></div>
          <div className="l">sem. complètes</div>
        </div>
        <div>
          <div className="v">{yearXp.toLocaleString('fr-FR')}</div>
          <div className="l">XP</div>
        </div>
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>
        {DAYS.map((d, i) => `${DAY_LABEL[d]} ${byDay[i]}`).join(' · ')}
        <br />
        Course : {(Math.round(yr.km * 10) / 10).toLocaleString('fr-FR')} km · {yr.dplus.toLocaleString('fr-FR')} m D+ · {yr.count} sortie{yr.count > 1 ? "s" : ""}
      </p>

      <div className="weeks">
        {keys.map((k) => {
          const w = stats.weeks.get(k);
          const st = stats.weekStatus.get(k);
          const cls = [
            'wk',
            w?.complete ? 'complete' : '',
            st === 'joker' ? 'joker' : '',
            !w?.complete && isRestWeek(settings.raceDate, k) ? 'rest' : '',
            k === current ? 'current' : '',
            k > current ? 'future' : '',
          ].join(' ');
          return (
            <button key={k} className={cls} onClick={() => setOpen(k)} aria-label={`Semaine ${parseWeekKey(k).week}`}>
              <span className="n">{parseWeekKey(k).week}</span>
              {st === 'joker' && <span className="mark">J</span>}
              {st !== 'joker' && !w?.complete && isRestWeek(settings.raceDate, k) && <span className="mark">R</span>}
              {(() => {
                const km = runTotals(runsOfWeek(runs, k)).km;
                return km > 0 ? <span className="km">{Math.round(km)} km</span> : null;
              })()}
              <span className="bars">
                {DAYS.map((d) => (
                  <i key={d} className={w?.days.includes(d) ? 'on' : ''} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span>Barres : Push / Pull / Legs</span>
        <span style={{ color: 'var(--accent)' }}>■ complète</span>
        <span>J joker</span>
        <span>R repos course</span>
        <span style={{ color: 'var(--pine)' }}>km course à pied</span>
      </div>
      {!hasData && <p className="muted">Ton année se remplira au fil des séances.</p>}

      {open && <WeekSheet k={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

const REASONS: JokerReason[] = ['maladie', 'travail', 'récupération'];

function WeekSheet({ k, onClose }: { k: WeekKey; onClose: () => void }) {
  const { stats, today, go, jokers, settings, toast, runs } = useApp();
  const wRuns = runsOfWeek(runs, k);
  const w = stats.weeks.get(k);
  const st = stats.weekStatus.get(k);
  const current = weekKey(today);
  const list = stats.done.filter((s) => weekKey(s.date) === k);
  const month = weekMonth(k);
  const jokerHere = jokers.find((j) => j.week === k);
  const monthUsed = stats.validJokers.find((j) => weekMonth(j.week) === month);
  const canJoker = k < current && !w?.complete && !jokerHere && !isRestWeek(settings.raceDate, k);
  const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(new Date(month + '-15T00:00:00Z'));

  return (
    <Sheet title={`Semaine ${parseWeekKey(k).week}`} onClose={onClose}>
      <p className="muted" style={{ marginTop: -6 }}>
        du {formatDayMonth(weekMonday(k))} · {w?.complete ? 'complète' : st === 'joker' ? 'protégée par un joker' : st === 'rest' ? 'repos course' : k >= current ? 'en cours ou à venir' : 'incomplète'}
      </p>
      {list.length ? (
        <ul className="list">
          {list.map((s) => (
            <li key={s.id}>
              <button className="item" onClick={() => go(`seance/${s.id}`)}>
                <span className="tag">{DAY_LABEL[s.day]}</span>
                <span>{formatShort(s.date)}</span>
                <span className="chev">›</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune séance validée.</p>
      )}
      {wRuns.length > 0 && (
        <ul className="list">
          {wRuns.map((r) => (
            <li key={r.id}>
              <button className="item" onClick={() => go('progres/course')}>
                <span className="tag" style={{ background: 'var(--pine)' }}>{RUN_TYPE_LABEL[r.type].split(' ')[0]}</span>
                <span>{formatShort(r.date)} · {String(r.distance).replace('.', ',')} km · {r.elevation} m D+ · {pace(r.distance, r.duration)}/km</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {jokerHere && (
        <div className="banner">
          <span className="t">Joker « {jokerHere.reason} »{stats.validJokers.includes(jokerHere) ? '' : ' (non compté : joker déjà utilisé ce mois-là)'}</span>
          <button className="btn small" onClick={() => { void removeJoker(jokerHere.id); toast({ msg: 'Joker retiré' }); onClose(); }}>Retirer le joker</button>
        </div>
      )}
      {canJoker &&
        (monthUsed ? (
          <p className="small muted">Joker de {monthName} déjà utilisé (semaine {parseWeekKey(monthUsed.week).week}).</p>
        ) : (
          <>
            <h2 className="section" style={{ marginTop: 18 }}>Poser le joker de {monthName}</h2>
            <div className="grid3">
              {REASONS.map((r) => (
                <button key={r} className="btn small" onClick={() => { void addJoker(k, r); toast({ msg: `Joker posé : ${r}` }); onClose(); }}>
                  {r}
                </button>
              ))}
            </div>
          </>
        ))}
    </Sheet>
  );
}
