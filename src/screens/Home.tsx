import { useState } from 'react';
import { useApp } from '../app/context';
import { Sheet, Topo } from '../app/ui';
import { backupDue } from '../core/backup';
import { formatDayMonth, formatLong, formatShort, isoWeek, weekKey, weekMonth } from '../core/dates';
import { daysToRace, racePhase, requiredDays } from '../core/race';
import { levelFor } from '../core/stats';
import { DAY_LABEL, DAYS, type Day, type Session } from '../core/types';
import { createSession } from '../db';
import { RenfoBlock } from './RenfoScreen';
import { PlanSheet } from '../app/PlanSheet';
import { fmtDuration } from '../core/live';
import { CASSEL, equipmentPaidOn, runBadges, runTotals, savings } from '../core/extras';
import { buildPlan, PHASE_ADVICE, PHASE_LABEL, recentBest, weekProgress } from '../core/plan';
import { RunSheet } from '../app/RunSheet';

const isGhost = (s: Session) =>
  s.status === 'draft' && s.live?.phase === 'ready' && !s.startedAt && s.entries.every((e) => e.sets.every((x) => !x.done));

const BADGE_ICON: Record<string, string> = { week1: 'PPL', streak4: '4', streak12: '12', streak26: '26', s50: '50', s100: '100', pr1: 'PR', race: '59' };

function Profile({ progress }: { progress: number }) {
  const d = 'M0 58 L0 44 C20 40 30 30 46 32 C60 34 66 22 82 18 C96 15 104 30 120 30 C136 30 142 10 160 8 C178 6 186 26 204 28 C222 30 228 16 246 14 C262 12 272 28 300 26 L300 58 Z';
  return (
    <svg className="profile" viewBox="0 0 300 58" preserveAspectRatio="none" aria-hidden>
      <defs>
        <clipPath id="lvlclip">
          <rect x="0" y="0" width={Math.max(0, Math.min(1, progress)) * 300} height="58" />
        </clipPath>
      </defs>
      <path className="bg" d={d} />
      <path className="fg" d={d} clipPath="url(#lvlclip)" />
      <path className="ridge" d={d.replace(/ L300 58 Z$/, '').replace(/^M0 58 L0 44/, 'M0 44')} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function Home() {
  const { sessions, settings, stats, today, go } = useApp();
  const [pastOpen, setPastOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const wk = weekKey(today);
  const j = daysToRace(settings.raceDate, today);
  const phase = racePhase(settings.raceDate, today);
  const required = requiredDays(settings.raceDate, wk);
  const lvl = levelFor(stats.xp);
  // une séance ouverte mais jamais lancée (ancienne version de l'app) ne compte pas comme « en cours »
  const live = sessions.filter((s) => !s.deletedAt && !isGhost(s));
  const monthJokerUsed = stats.validJokers.some((x) => weekMonth(x.week) === today.slice(0, 7));

  const open = async (day: Day) => {
    const inWeek = live.filter((s) => s.day === day && weekKey(s.date) === wk);
    const pick = inWeek.find((s) => s.status === 'draft') ?? inWeek.find((s) => s.status === 'done');
    if (pick) return go(`${pick.status === 'draft' && pick.live ? 'live' : 'seance'}/${pick.id}`);
    go(`prep/${day}`);
  };

  const recent = [...live].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)).slice(0, 8);

  return (
    <div className="page">
      <header className="hero">
        <Topo />
        <div className="race-name">{settings.raceName}</div>
        {j > 0 ? (
          <div className="countdown">
            <span className="big num">J-{j}</span>
            <span className="unit">
              jours avant
              <br />
              le départ
            </span>
          </div>
        ) : j === 0 ? (
          <div className="countdown">
            <span className="big">Jour J</span>
          </div>
        ) : (
          <div className="countdown">
            <span className="big" style={{ fontSize: 64 }}>Après la course</span>
          </div>
        )}
        <div className="race-meta">
          <span>{formatLong(settings.raceDate)}</span>
          <span>
            <b>{settings.raceTime.replace(':', 'h')}</b>
          </span>
          <span>
            <b>{settings.raceDistance}</b> km
          </span>
          <span>
            <b>{settings.raceElevation.toLocaleString('fr-FR')}</b> m D+
          </span>
        </div>
        {phase === 'halving' && <div className="phase">Affûtage : propose-toi de réduire les séries de moitié.</div>}
        {phase === 'taper' && <div className="phase">10 derniers jours : Legs facultative, Push + Pull suffisent.</div>}
        {phase === 'rest' && <div className="phase">Semaine de repos autour de la course : ta série est protégée.</div>}
      </header>

      {backupDue(settings) && (
        <div className="banner">
          <span className="t">Pense à sauvegarder tes données (dernière sauvegarde il y a plus de 30 jours).</span>
          <button className="btn small" onClick={() => go('reglages')}>Sauvegarder</button>
        </div>
      )}

      <div className="week-head">
        <span className="display" style={{ fontSize: 30 }}>Semaine {isoWeek(today).week}</span>
        <span className="kicker">{stats.weeks.get(wk)?.complete ? 'Complète ✓' : `${stats.weeks.get(wk)?.days.length ?? 0}/3`}</span>
      </div>
      <div className="tiles">
        {DAYS.map((d) => {
          const inWeek = live.filter((s) => s.day === d && weekKey(s.date) === wk);
          const done = inWeek.find((s) => s.status === 'done');
          const draft = inWeek.find((s) => s.status === 'draft');
          const optional = !required.includes(d) && !done;
          const cls = done ? 'done' : draft ? 'draft' : optional ? 'optional' : '';
          return (
            <button key={d} className={`tile ${cls}`} onClick={() => open(d)} aria-label={`${DAY_LABEL[d]} : ${done ? 'validée' : draft ? 'en cours' : 'à faire'}`}>
              <span className="d">{DAY_LABEL[d]}</span>
              {done && <span className="tick">✓</span>}
              <span>
                <span className="st">{done ? 'Validée' : draft ? 'En cours' : optional ? 'Facultative' : 'Lancer ›'}</span>
                {done && <div className="when">{formatShort(done.date)}</div>}
              </span>
            </button>
          );
        })}
      </div>

      <section className="level">
        <div className="row">
          <div>
            <div className="kicker">Niveau {lvl.level}</div>
            <div className="lvl-name">{lvl.name}</div>
          </div>
          <div className="num" style={{ fontSize: 22, textAlign: 'right' }}>
            {stats.xp.toLocaleString('fr-FR')} XP
            <div className="kicker" style={{ fontSize: 11 }}>
              {(lvl.to - stats.xp).toLocaleString('fr-FR')} XP avant {lvl.nextName}
            </div>
          </div>
        </div>
        <Profile progress={lvl.progress} />
      </section>

      <div className="stat-row">
        <div className="stat">
          <div className="v">{stats.streak}</div>
          <div className="l">sem. d’affilée</div>
          <div className="small muted">Record : {stats.bestStreak}</div>
        </div>
        <div className="stat">
          <div className="v">{monthJokerUsed ? 0 : 1}</div>
          <div className="l">joker ce mois</div>
          <div className="small muted">{stats.done.length} séance{stats.done.length > 1 ? 's' : ''} au total</div>
        </div>
      </div>

      <h2 className="section">Renfo course</h2>
      <RenfoBlock />

      <h2 className="section">Course à pied</h2>
      <RunBlock onAdd={() => setRunOpen(true)} />

      <SavingsBlock />

      <h2 className="section">Badges</h2>
      <div className="badges">
        {stats.badges.map((b) => (
          <div key={b.id} className={'badge' + (b.earned ? ' on' : '')} title={b.hint}>
            <span className="ic">{BADGE_ICON[b.id]}</span>
            <span className="bl">{b.label}</span>
          </div>
        ))}
      </div>

      <h2 className="section">Séances</h2>
      <button className="btn block" onClick={() => setPastOpen(true)}>+ Saisir une séance passée</button>
      {recent.length === 0 ? (
        <p className="muted">Aucune séance pour l’instant. Touche Push, Pull ou Legs pour commencer.</p>
      ) : (
        <ul className="list" style={{ marginTop: 8 }}>
          {recent.map((s) => {
            const prs = stats.prBySession.get(s.id)?.length ?? 0;
            return (
              <li key={s.id}>
                <button className="item" onClick={() => go(`${s.status === 'draft' && s.live ? 'live' : 'seance'}/${s.id}`)}>
                  <span className={'tag' + (s.status === 'draft' ? ' draft' : '')}>{DAY_LABEL[s.day]}</span>
                  <span>
                    {formatShort(s.date)}
                    <br />
                    <span className="small muted">
                      {s.status === 'draft' ? (s.live && s.live.phase !== 'ready' ? 'En cours' : 'Brouillon') : `+${stats.xpBySession.get(s.id)} XP`}
                      {s.startedAt && s.finishedAt ? ` · ${fmtDuration((s.finishedAt - s.startedAt) / 1000)}` : ''}
                      {prs > 0 && <span className="pr"> · {prs} RECORD{prs > 1 ? 'S' : ''}</span>}
                    </span>
                  </span>
                  <span className="chev">›</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {pastOpen && <PastSheet onClose={() => setPastOpen(false)} />}
      {runOpen && <RunSheet onClose={() => setRunOpen(false)} />}
    </div>
  );
}

function PastSheet({ onClose }: { onClose: () => void }) {
  const { today, go } = useApp();
  const [day, setDay] = useState<Day>('push');
  const [date, setDate] = useState(today);
  return (
    <Sheet title="Séance passée" onClose={onClose}>
      <div className="field">
        <span>Type</span>
        <div className="seg">
          {DAYS.map((d) => (
            <button key={d} className={d === day ? 'on' : ''} onClick={() => setDay(d)}>
              {DAY_LABEL[d]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Date</span>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
      <p className="small muted">Semaine {isoWeek(date).week} · {formatDayMonth(date)}</p>
      <button
        className="btn primary block"
        onClick={async () => {
          const s = await createSession(day, date > today ? today : date);
          onClose();
          go(`seance/${s.id}`);
        }}
      >
        Saisir
      </button>
    </Sheet>
  );
}

function Gauge({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  const f = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
  return (
    <div className="gauge">
      <div className="gl">
        <span className="kicker">{label}</span>
        <span className="num">
          {f(value)}
          <span className="muted"> / {f(target)} {unit}</span>
        </span>
      </div>
      <div className="gb">
        <i style={{ width: `${pct * 100}%` }} className={pct >= 1 ? 'full' : ''} />
      </div>
    </div>
  );
}

function RunBlock({ onAdd }: { onAdd: () => void }) {
  const { runs, today, go, settings } = useApp();
  const wk = weekKey(today);
  const plan = buildPlan({ ...settings, runs, today, baseKm: settings.runBaseKm });
  const target = plan.find((w) => w.week === wk);
  const [planOpen, setPlanOpen] = useState(false);
  const prog = weekProgress(runs, wk);
  const best = recentBest(runs, today);
  const all = runTotals(runs);
  const badges = runBadges(runs);
  const next = badges.find((b) => !b.earned);
  const fmtKm = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
  return (
    <>
      {target ? (
        <div className="plan-card">
          <div className="pc-head">
            <span className="display" style={{ fontSize: 26 }}>{PHASE_LABEL[target.phase]}</span>
            <span className="kicker">{target.recovery ? 'semaine allégée · ' : ''}{target.n > 0 ? `S-${target.n}` : ''}</span>
          </div>
          <Gauge label="Km semaine" value={prog.km} target={target.km} unit="km" />
          <Gauge label="D+ semaine" value={prog.dplus} target={target.dplus} unit="m" />
          {target.longRun > 0 && <Gauge label="Sortie longue" value={prog.longest} target={target.longRun} unit="km" />}
          <p className="small" style={{ margin: '8px 0 10px' }}>→ {PHASE_ADVICE[target.phase][0]}</p>
          <button className="btn small block" onClick={() => setPlanOpen(true)}>Voir les sorties et la suite ›</button>
          {planOpen && <PlanSheet plan={plan} week={wk} onClose={() => setPlanOpen(false)} />}
        </div>
      ) : (
        <p className="small muted">Pas de plan en cours : choisis ta prochaine course dans les réglages.</p>
      )}
      <div className="profile-cmp">
        <span className="kicker">Profil course · 30 derniers jours</span>
        <Gauge label="Plus longue sortie" value={best.longest} target={settings.raceDistance} unit="km" />
        <Gauge label="Plus gros D+" value={best.maxDplus} target={settings.raceElevation} unit="m" />
      </div>
      {all.count > 0 && (
        <p className="small muted">
          Au total : {fmtKm(all.km)} km et {all.dplus.toLocaleString('fr-FR')} m D+, soit {Math.floor(all.dplus / CASSEL)} montées du mont Cassel (176 m).
        </p>
      )}
      <p className="small">
        <b>Badges course : {badges.filter((b) => b.earned).length}/{badges.length}</b>
        {next ? ` · prochaine étape : ${next.label} (${next.hint.toLowerCase()})` : ' · tout est débloqué !'}
      </p>
      <div className="row-actions">
        <button className="btn primary" onClick={onAdd}>+ Sortie</button>
        <button className="btn" onClick={() => go('progres/course')}>Plan & sorties</button>
      </div>
    </>
  );
}

function SavingsBlock() {
  const { settings, today, go } = useApp();
  if (settings.gymMonthly <= 0) return null;
  const euros = savings(settings, today);
  const paid = equipmentPaidOn(settings);
  return (
    <button className="savings" onClick={() => go('reglages')}>
      <span className="kicker">Économisé sans salle</span>
      <span className="eur num">{euros.toLocaleString('fr-FR')} €</span>
      <span className="small">
        {settings.gymMonthly} € par mois d’abonnement évités
        {paid ? (paid <= today ? ' · matériel remboursé ✓' : ` · matériel remboursé le ${formatShort(paid)}`) : ''}
      </span>
    </button>
  );
}
