import { useState, type MouseEvent } from 'react';
import { addDays, addWeeks, diffDays, formatDayMonth, formatLong, parseWeekKey, weekKey, weekMonday, type WeekKey } from '../core/dates';
import { PHASE_ADVICE, PHASE_LABEL, weekProgress, weekRuns, type PlanWeek } from '../core/plan';
import { isHalvingPeriod, isRestWeek, requiredDays } from '../core/race';
import { useApp } from './context';
import { Sheet } from './ui';

const nb = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');

/** Détail d'une semaine du plan, avec navigation jusqu'à la fin. */
export function PlanSheet({ plan, week, onClose }: { plan: PlanWeek[]; week: WeekKey; onClose: () => void }) {
  const { settings, runs, today } = useApp();
  const [i, setI] = useState(Math.max(0, plan.findIndex((w) => w.week === week)));
  const w = plan[i];
  const move = (e: MouseEvent<HTMLButtonElement>, to: number) => {
    e.currentTarget.closest('.sheet')?.scrollTo(0, 0);
    setI(to);
  };
  if (!w) return null;
  const monday = weekMonday(w.week);
  const current = weekKey(today);
  const list = weekRuns(w, settings);
  const peak = Math.max(...plan.map((x) => x.km));
  const done = w.week === current ? weekProgress(runs, w.week) : null;
  const when = w.week === current ? 'cette semaine' : w.week === addWeeks(current, 1) ? 'la semaine prochaine' : `dans ${Math.round(diffDays(monday, weekMonday(current)) / 7)} semaines`;

  const rest = isRestWeek(settings.raceDate, w.week);
  const legsOptional = !requiredDays(settings.raceDate, w.week).includes('legs');
  const muscu = rest
    ? 'Repos : pas de séance attendue, ta série est protégée.'
    : `${legsOptional ? 'Push et Pull, Legs facultatif' : 'Push, Pull et Legs'}${isHalvingPeriod(settings.raceDate, monday) ? ', avec moitié moins de séries' : ''}.`;
  const renfo = rest ? 'Renfo course facultatif.' : legsOptional ? 'Renfo course : 1 seul tour par circuit.' : 'Renfo course : 3 circuits de 12 min.';

  return (
    <Sheet title={`Semaine ${parseWeekKey(w.week).week} · ${w.phase === 'course' ? 'Course' : PHASE_LABEL[w.phase]}`} onClose={onClose}>
      <p className="muted pw-when">
        {formatDayMonth(monday)} au {formatDayMonth(addDays(monday, 6))} · {when}
        {w.n > 0 ? ` · S-${w.n}` : ''}
      </p>
      {w.recovery && <p className="pw-flag">Semaine allégée : tu récupères pour mieux repartir.</p>}
      {w.km === peak && w.n > 0 && <p className="pw-flag peak">Semaine la plus chargée du plan.</p>}

      <div className="pw-nums">
        <div><b>{w.km}</b><span>km{w.phase === 'course' ? ' avant' : ''}</span></div>
        <div><b>{w.dplus}</b><span>m D+</span></div>
        <div><b>{w.longRun || '–'}</b><span>km en longue</span></div>
      </div>
      {done && <p className="small">Déjà fait : {nb(done.km)} km et {done.dplus} m D+.</p>}

      {list.length ? (
        <ul className="pw-runs">
          {list.map((r, k) => (
            <li key={k} className={'k-' + r.kind}>
              <div className="pw-top">
                <span className="nm">{r.title}</span>
                <span className="num">{nb(r.km)} km{r.dplus ? ` · ${r.dplus} m` : ''}</span>
              </div>
              <div className="small">
                {r.kind === 'course' ? `${formatLong(settings.raceDate)}. ` : ''}
                {r.detail}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune sortie prévue : repos complet, marche ou vélo tranquille.</p>
      )}

      <h2 className="section">Muscu et renfo</h2>
      <p className="pw-p">{muscu} {renfo}</p>
      <h2 className="section">À garder en tête</h2>
      <ul className="advice">
        {PHASE_ADVICE[w.phase].slice(list.length > 3 ? 1 : 0).map((a) => <li key={a}>{a}</li>)}
      </ul>
      <p className="small muted">Place les sorties les jours qui t’arrangent. {w.week > current ? 'Les chiffres bougeront un peu selon tes vraies sorties.' : ''}</p>

      <div className="pw-nav">
        <button className="btn" disabled={i === 0} onClick={(e) => move(e, i - 1)} aria-label="Semaine précédente">‹ Avant</button>
        <button className="btn" onClick={onClose}>Fermer</button>
        <button className="btn" disabled={i === plan.length - 1} onClick={(e) => move(e, i + 1)} aria-label="Semaine suivante">Après ›</button>
      </div>
    </Sheet>
  );
}
