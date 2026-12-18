import Dexie, { type Table } from 'dexie';
import type { Renfo } from './core/renfo';
import { makeBackup, parseBackup, type BackupData } from './core/backup';
import { starterProgram } from './core/program';
import { isDone, sortChrono } from './core/stats';
import {
  DEFAULT_SETTINGS,
  uid,
  type Day,
  type Exercise,
  type Joker,
  type Run,
  type Session,
  type SetEntry,
  type Settings,
} from './core/types';
import type { YMD } from './core/dates';

interface KV {
  key: string;
  value: unknown;
}

export class PplDB extends Dexie {
  exercises!: Table<Exercise, string>;
  sessions!: Table<Session, string>;
  jokers!: Table<Joker, string>;
  runs!: Table<Run, string>;
  renfos!: Table<Renfo, string>;
  kv!: Table<KV, string>;

  constructor(name = 'ppl-trail') {
    super(name);
    // Schéma versionné. Pour évoluer : ajouter this.version(2).stores(...).upgrade(...)
    // sans jamais supprimer de table contenant l'historique.
    this.version(1).stores({
      exercises: 'id, day, order',
      sessions: 'id, date, day, status',
      jokers: 'id, week',
      kv: 'key',
    });
    // v2 : suivi de course à pied (ajout d'une table, rien n'est touché ailleurs)
    this.version(2).stores({ runs: 'id, date' });
    // v3 : renfo course (ajout d'une table)
    this.version(3).stores({ renfos: 'id, date' });
  }
}

export let db = new PplDB();
/** Pour les tests uniquement. */
export function useDatabase(d: PplDB) {
  db = d;
}

/** Premier lancement : programme de départ + réglages. Aucune séance. */
export async function ensureSeeded(now = Date.now()) {
  await db.transaction('rw', db.exercises, db.kv, async () => {
    if (await db.kv.get('seeded')) return;
    await db.exercises.bulkPut(starterProgram());
    await db.kv.put({ key: 'settings', value: DEFAULT_SETTINGS(now) });
    await db.kv.put({ key: 'seeded', value: now });
  });
}

export async function getSettings(): Promise<Settings> {
  const r = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS(), ...((r?.value as Settings) ?? {}) };
}
export async function saveSettings(patch: Partial<Settings>) {
  const s = await getSettings();
  await db.kv.put({ key: 'settings', value: { ...s, ...patch } });
}

// ── Séances ───────────────────────────────────────────────────────────────

/** Dernière séance validée contenant l'exercice, avant la date donnée (hors séance exclue). */
export function lastSetsFor(sessions: Session[], exerciseId: string, before: YMD, excludeId?: string): SetEntry[] | undefined {
  const prior = sessions
    .filter((s) => isDone(s) && s.id !== excludeId && s.date <= before)
    .sort(sortChrono)
    .reverse();
  for (const s of prior) {
    const e = s.entries.find((x) => x.exerciseId === exerciseId);
    if (e && e.sets.some((x) => x.done)) return e.sets;
  }
  return undefined;
}

export function buildEntries(exercises: Exercise[], sessions: Session[], day: Day, date: YMD) {
  return exercises
    .filter((e) => e.day === day && !e.archived)
    .sort((a, b) => a.order - b.order)
    .map((ex) => {
      const last = lastSetsFor(sessions, ex.id, date);
      const lastDone = last?.filter((s) => s.done);
      const sets: SetEntry[] = Array.from({ length: ex.sets }, (_, i) => {
        const src = lastDone?.[Math.min(i, lastDone.length - 1)];
        return {
          weight: ex.load === 'none' ? null : (src?.weight ?? (ex.load === 'bodyweight' ? 0 : null)),
          reps: src?.reps ?? null,
          done: false,
        };
      });
      return { exerciseId: ex.id, sets };
    });
}

export async function createSession(day: Day, date: YMD, guided = false): Promise<Session> {
  const [exercises, sessions] = await Promise.all([db.exercises.toArray(), db.sessions.toArray()]);
  const now = Date.now();
  const s: Session = {
    id: uid(),
    day,
    date,
    status: 'draft',
    entries: buildEntries(exercises, sessions, day, date),
    note: '',
    feeling: null,
    createdAt: now,
    updatedAt: now,
    ...(guided ? { live: { phase: 'ready' as const, e: 0, s: 0 } } : {}),
  };
  await db.sessions.put(s);
  return s;
}

export async function saveSession(s: Session) {
  await db.sessions.put({ ...s, updatedAt: Date.now() });
}

export async function validateSession(id: string) {
  await db.sessions.update(id, { status: 'done', validatedAt: Date.now(), updatedAt: Date.now() });
}

export async function softDeleteSession(id: string) {
  await db.sessions.update(id, { deletedAt: Date.now() });
}
export async function restoreSession(id: string) {
  const s = await db.sessions.get(id);
  if (!s) return;
  const { deletedAt: _d, ...rest } = s;
  await db.sessions.put(rest);
}
export async function purgeSession(id: string) {
  await db.sessions.delete(id);
}

// ── Jokers ────────────────────────────────────────────────────────────────
export async function addJoker(week: string, reason: Joker['reason']) {
  await db.jokers.put({ id: uid(), week, reason, createdAt: Date.now() });
}
export async function removeJoker(id: string) {
  await db.jokers.delete(id);
}

// ── Sauvegarde ────────────────────────────────────────────────────────────
export async function exportData(now = new Date()): Promise<BackupData> {
  const [exercises, sessions, jokers, runs, renfos, settings] = await Promise.all([
    db.exercises.toArray(),
    db.sessions.toArray(),
    db.jokers.toArray(),
    db.runs.toArray(),
    db.renfos.toArray(),
    getSettings(),
  ]);
  return makeBackup({ exercises, sessions, jokers, runs, renfos, settings }, now);
}

export async function markBackedUp(now = Date.now()) {
  await saveSettings({ lastBackup: now });
}

/** Remplace toutes les données par celles du fichier (après confirmation côté UI). */
export async function importData(text: string) {
  const d = parseBackup(text);
  await db.transaction('rw', [db.exercises, db.sessions, db.jokers, db.runs, db.renfos, db.kv], async () => {
    await Promise.all([db.exercises.clear(), db.sessions.clear(), db.jokers.clear(), db.runs.clear(), db.renfos.clear()]);
    await db.runs.bulkPut(d.runs);
    await db.renfos.bulkPut(d.renfos);
    await db.exercises.bulkPut(d.exercises);
    await db.sessions.bulkPut(d.sessions);
    await db.jokers.bulkPut(d.jokers);
    await db.kv.put({ key: 'settings', value: d.settings });
    await db.kv.put({ key: 'seeded', value: Date.now() });
  });
  return d;
}

// ── Exercices ─────────────────────────────────────────────────────────────
export async function saveExercise(e: Exercise) {
  await db.exercises.put(e);
}
export async function moveExercise(id: string, dir: -1 | 1) {
  await db.transaction('rw', db.exercises, async () => {
    const ex = await db.exercises.get(id);
    if (!ex) return;
    const list = (await db.exercises.where('day').equals(ex.day).toArray()).sort((a, b) => a.order - b.order);
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await db.exercises.bulkPut(list.map((x, k) => ({ ...x, order: k })));
  });
}

// ── Course à pied ─────────────────────────────────────────────────────────
export async function saveRun(r: Run) {
  await db.runs.put({ ...r, updatedAt: Date.now() });
}
export async function softDeleteRun(id: string) {
  await db.runs.update(id, { deletedAt: Date.now() });
}
export async function restoreRun(id: string) {
  const r = await db.runs.get(id);
  if (!r) return;
  const { deletedAt: _d, ...rest } = r;
  await db.runs.put(rest);
}
export async function purgeRun(id: string) {
  await db.runs.delete(id);
}

export async function saveRenfo(r: Renfo) {
  await db.renfos.put(r);
}
export async function softDeleteRenfo(id: string) {
  await db.renfos.update(id, { deletedAt: Date.now() });
}
export async function restoreRenfo(id: string) {
  const r = await db.renfos.get(id);
  if (!r) return;
  const { deletedAt: _d, ...rest } = r;
  await db.renfos.put(rest);
}
export async function purgeRenfo(id: string) {
  await db.renfos.delete(id);
}
