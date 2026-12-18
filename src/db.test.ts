import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSession,
  ensureSeeded,
  exportData,
  getSettings,
  importData,
  moveExercise,
  PplDB,
  restoreSession,
  saveRun,
  saveRenfo,
  saveSession,
  softDeleteSession,
  useDatabase,
  validateSession,
  db as liveDb,
} from './db';

// Base IndexedDB simulée, isolée à chaque test : jamais la vraie base de l'utilisateur.
let k = 0;
beforeEach(async () => {
  useDatabase(new PplDB(`test-${k++}`));
  await ensureSeeded(0);
});
const db = () => liveDb;

describe('base locale', () => {
  it('premier lancement : programme seulement, aucune séance', async () => {
    expect(await db().exercises.count()).toBe(17);
    expect(await db().sessions.count()).toBe(0);
    await ensureSeeded(); // idempotent
    expect(await db().exercises.count()).toBe(17);
  });

  it('crée une séance préremplie avec les valeurs de la dernière fois', async () => {
    const s1 = await createSession('push', '2026-12-07');
    s1.entries[0].sets = s1.entries[0].sets.map((_x, i) => ({ weight: 15, reps: 12 - i, done: true }));
    await saveSession(s1);
    await validateSession(s1.id);
    const s2 = await createSession('push', '2026-12-14');
    expect(s2.entries[0].sets.map((x) => [x.weight, x.reps, x.done])).toEqual([
      [15, 12, false],
      [15, 11, false],
      [15, 10, false],
      [15, 9, false],
    ]);
    // une séance antérieure ne reprend pas une séance future
    const s0 = await createSession('push', '2026-12-01');
    expect(s0.entries[0].sets[0].weight).toBeNull();
  });

  it('les tractions démarrent à 0 kg de lest', async () => {
    const s = await createSession('pull', '2026-12-08');
    expect(s.entries[0].sets[0].weight).toBe(0);
    expect(s.entries).toHaveLength(6);
  });

  it('chaque saisie est enregistrée (brouillon persistant)', async () => {
    const s = await createSession('legs', '2026-12-09');
    s.entries[0].sets[0] = { weight: 10, reps: 9, done: true };
    s.note = 'genou ok';
    await saveSession(s);
    const reread = await db().sessions.get(s.id);
    expect(reread!.status).toBe('draft');
    expect(reread!.entries[0].sets[0]).toEqual({ weight: 10, reps: 9, done: true });
    expect(reread!.note).toBe('genou ok');
  });

  it('suppression annulable', async () => {
    const s = await createSession('push', '2026-12-07');
    await softDeleteSession(s.id);
    expect((await db().sessions.get(s.id))!.deletedAt).toBeTypeOf('number');
    await restoreSession(s.id);
    expect((await db().sessions.get(s.id))!.deletedAt).toBeUndefined();
  });

  it('réordonne les exercices', async () => {
    await moveExercise('push-2', -1);
    const push = (await db().exercises.where('day').equals('push').toArray()).sort((a, b) => a.order - b.order);
    expect(push.slice(0, 2).map((e) => e.id)).toEqual(['push-2', 'push-1']);
  });

  it('export puis import restaure exactement les données', async () => {
    const s = await createSession('pull', '2026-12-08');
    await validateSession(s.id);
    await saveRun({ id: 'r1', date: '2026-12-09', type: 'trail', distance: 15, elevation: 420, duration: 5400, feeling: 6, note: '', createdAt: 1, updatedAt: 1 });
    const backup = JSON.stringify(await exportData());
    await db().runs.clear();
    await db().sessions.clear();
    await db().exercises.clear();
    await importData(backup);
    expect(await db().sessions.count()).toBe(1);
    expect(await db().exercises.count()).toBe(17);
    expect(await db().runs.get('r1')).toMatchObject({ distance: 15, elevation: 420 });
    expect((await getSettings()).raceDate).toBe('2027-04-25');
  });

  it('un import invalide ne touche à rien', async () => {
    const s = await createSession('pull', '2026-12-08');
    await expect(importData('{"app":"ppl-trail","schemaVersion":1,"exercises":[],"sessions":[{"id":1}],"jokers":[]}')).rejects.toThrow();
    expect(await db().sessions.get(s.id)).toBeDefined();
  });

  it('passage de la base v1 à v2 (course à pied) sans perte', async () => {
    const { default: Dexie } = await import('dexie');
    const name = `v1to2-${k}`;
    const old = new Dexie(name);
    old.version(1).stores({ exercises: 'id, day, order', sessions: 'id, date, day, status', jokers: 'id, week', kv: 'key' });
    await old.table('sessions').put({ id: 'keep', day: 'push', date: '2026-12-07', status: 'done', entries: [], note: '', feeling: 7, createdAt: 1, updatedAt: 1 });
    await old.table('jokers').put({ id: 'j', week: '2026-W49', reason: 'maladie', createdAt: 1 });
    old.close();
    const v2 = new PplDB(name);
    expect(await v2.sessions.get('keep')).toMatchObject({ feeling: 7 });
    expect(await v2.jokers.count()).toBe(1);
    await v2.runs.put({ id: 'r', date: '2026-12-08', type: 'trail', distance: 12, elevation: 300, duration: 4000, feeling: null, note: '', createdAt: 1, updatedAt: 1 });
    expect(await v2.runs.count()).toBe(1);
    v2.close();
  });

  it('passage de la base v2 à v3 (renfo) sans perte, export/import compris', async () => {
    const { default: Dexie } = await import('dexie');
    const name = `v2to3-${k}`;
    const old = new Dexie(name);
    old.version(1).stores({ exercises: 'id, day, order', sessions: 'id, date, day, status', jokers: 'id, week', kv: 'key' });
    old.version(2).stores({ runs: 'id, date' });
    await old.table('sessions').put({ id: 'keep', day: 'push', date: '2026-12-07', status: 'done', entries: [], note: '', feeling: 7, createdAt: 1, updatedAt: 1 });
    await old.table('runs').put({ id: 'r', date: '2026-12-08', type: 'trail', distance: 12, elevation: 300, duration: 4000, feeling: null, note: '', createdAt: 1, updatedAt: 1 });
    old.close();
    const v3 = new PplDB(name);
    expect(await v3.sessions.get('keep')).toMatchObject({ feeling: 7 });
    expect(await v3.runs.get('r')).toMatchObject({ distance: 12 });
    expect(await v3.renfos.count()).toBe(0);
    v3.close();
    await saveRenfo({ id: 'rf', date: '2026-12-16', routine: 'B', rounds: 2, duration: 705, createdAt: 1 });
    const backup = JSON.stringify(await exportData());
    await db().renfos.clear();
    await importData(backup);
    expect(await db().renfos.get('rf')).toMatchObject({ routine: 'B', rounds: 2 });
  });

  it('une future version du schéma ne perd pas l’historique', async () => {
    const name = `upgrade-${k}`;
    const v1 = new PplDB(name);
    await v1.sessions.put({ id: 'keep', day: 'push', date: '2026-12-07', status: 'done', entries: [], note: '', feeling: 7, createdAt: 1, updatedAt: 1 });
    v1.close();
    // simulation d'une future v2 qui ajoute un index
    const { default: Dexie } = await import('dexie');
    const v2 = new Dexie(name);
    v2.version(1).stores({ exercises: 'id, day, order', sessions: 'id, date, day, status', jokers: 'id, week', kv: 'key' });
    v2.version(2).stores({ runs: 'id, date' });
    v2.version(3).stores({ renfos: 'id, date' });
    v2.version(4).stores({ sessions: 'id, date, day, status, updatedAt' });
    expect(await v2.table('sessions').get('keep')).toMatchObject({ feeling: 7 });
    v2.close();
  });
});
