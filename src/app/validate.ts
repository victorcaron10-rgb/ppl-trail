import { weekKey } from '../core/dates';
import { computeStats, levelFor } from '../core/stats';
import type { Session } from '../core/types';
import { saveSession, validateSession } from '../db';
import type { AppData } from './context';

/** Valide une séance et renvoie le message de bilan (XP, records, semaine, niveau). */
export async function validateWithSummary(s: Session, app: Pick<AppData, 'sessions' | 'jokers' | 'settings' | 'today' | 'renfos'>): Promise<string | null> {
  const checked = s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  if (checked === 0) return null;
  const { sessions, jokers, settings, today, renfos } = app;
  const others = sessions.filter((x) => x.id !== s.id);
  const before = computeStats(others, jokers, settings, today, renfos);
  const after = computeStats([...others, { ...s, status: 'done', validatedAt: Date.now() }], jokers, settings, today, renfos);
  const { live: _live, ...rest } = s;
  await saveSession({ ...rest, finishedAt: s.startedAt ? (s.finishedAt ?? Date.now()) : undefined });
  await validateSession(s.id);
  const wk = weekKey(s.date);
  const prs = after.prBySession.get(s.id)?.length ?? 0;
  const parts = [`+${after.xp - before.xp} XP`];
  if (prs) parts.push(`${prs} record${prs > 1 ? 's' : ''}`);
  if (after.weeks.get(wk)?.complete && !before.weeks.get(wk)?.complete) parts.push('semaine complète');
  if (levelFor(after.xp).level > levelFor(before.xp).level) parts.push(`niveau ${levelFor(after.xp).name} !`);
  return `Séance validée · ${parts.join(' · ')}`;
}
