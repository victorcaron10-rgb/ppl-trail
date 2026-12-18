import { describe, expect, it } from 'vitest';
import { addWeeks, isoWeek, todayParis, weekKey, weekMonday, weekMonth, weeksInYear } from './dates';
import { isHalvingPeriod, isRestWeek, isTaperDay, racePhase, requiredDays } from './race';
import { computeStats, levelFor, levelThreshold, XP_RECORD, XP_SESSION, XP_WEEK } from './stats';
import { suggest } from './suggest';
import { backupDue, BackupError, makeBackup, parseBackup } from './backup';
import { starterProgram } from './program';
import { DEFAULT_SETTINGS, type Day, type Joker, type Session, type SetEntry } from './types';

// ── Fabrique de séances fictives (tests uniquement, jamais dans la base) ──
let n = 0;
function sess(day: Day, date: string, entries: Record<string, [number, number][]> = {}, extra: Partial<Session> = {}): Session {
  n++;
  return {
    id: `t${n}`,
    day,
    date,
    status: 'done',
    entries: Object.entries(entries).map(([exerciseId, sets]) => ({
      exerciseId,
      sets: sets.map(([weight, reps]) => ({ weight, reps, done: true })),
    })),
    note: '',
    feeling: null,
    createdAt: n,
    updatedAt: n,
    validatedAt: n,
    ...extra,
  };
}
const ppl = (mon: string, offsets = [0, 2, 4]) => {
  const days: Day[] = ['push', 'pull', 'legs'];
  return offsets.map((o, i) => sess(days[i], addD(mon, o)));
};
const addD = (s: string, k: number) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + k);
  return d.toISOString().slice(0, 10);
};
const settings = { raceDate: '2027-04-25', finishedRaces: [] as string[] };
const joker = (week: string, createdAt = 1): Joker => ({ id: `j${week}${createdAt}`, week, reason: 'maladie', createdAt });

describe('semaines ISO', () => {
  it('gère les changements d’année', () => {
    expect(weekKey('2026-12-31')).toBe('2026-W53');
    expect(weekKey('2027-01-03')).toBe('2026-W53');
    expect(weekKey('2027-01-04')).toBe('2027-W01');
    expect(weekKey('2024-12-30')).toBe('2025-W01');
    expect(weekKey('2021-01-03')).toBe('2020-W53');
    expect(weekKey('2026-12-16')).toBe('2026-W51');
  });
  it('compte les années à 53 semaines', () => {
    expect(weeksInYear(2026)).toBe(53);
    expect(weeksInYear(2027)).toBe(52);
    expect(weeksInYear(2020)).toBe(53);
  });
  it('retrouve le lundi et enchaîne les semaines', () => {
    expect(weekMonday('2027-W01')).toBe('2027-01-04');
    expect(weekMonday('2026-W53')).toBe('2026-12-28');
    expect(addWeeks('2026-W52', 1)).toBe('2026-W53');
    expect(addWeeks('2026-W53', 1)).toBe('2027-W01');
    expect(isoWeek('2027-04-25')).toEqual({ year: 2027, week: 16 });
  });
  it('rattache une semaine au mois de son jeudi', () => {
    expect(weekMonth('2026-W53')).toBe('2026-12'); // jeudi 31/12
    expect(weekMonth('2027-W05')).toBe('2027-02'); // lun 1/2… jeudi 4/2
    expect(weekMonth('2027-W09')).toBe('2027-03'); // lun 1/3
  });
  it('donne la date du jour en heure de Paris', () => {
    // 23h30 UTC le 31/12 = 0h30 le 1/1 à Paris
    expect(todayParis(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    // heure d'été : 22h30 UTC le 27/06 = 0h30 le 28/06 à Paris
    expect(todayParis(new Date('2026-06-27T22:30:00Z'))).toBe('2026-06-28');
    expect(todayParis(new Date('2026-06-27T21:30:00Z'))).toBe('2026-06-27');
  });
});

describe('semaines complètes et série', () => {
  it('compte une semaine PPL dans n’importe quel ordre', () => {
    const s = [sess('legs', '2026-12-07'), sess('push', '2026-12-08'), sess('pull', '2026-12-13')];
    const st = computeStats(s, [], settings, '2026-12-16');
    expect(st.weeks.get('2026-W50')!.complete).toBe(true);
    expect(st.streak).toBe(1);
  });
  it('2 séances du même type ne complètent pas la semaine', () => {
    const s = [sess('push', '2026-12-07'), sess('push', '2026-12-08'), sess('pull', '2026-12-09')];
    expect(computeStats(s, [], settings, '2026-12-16').weeks.get('2026-W50')!.complete).toBe(false);
  });
  it('la semaine en cours ne casse jamais la série', () => {
    const s = [...ppl('2026-11-30'), ...ppl('2026-12-07')];
    const st = computeStats(s, [], settings, '2026-12-16'); // W51, rien encore
    expect(st.streak).toBe(2);
    expect(st.weekStatus.get('2026-W51')).toBe('current');
  });
  it('une semaine passée incomplète remet la série à zéro', () => {
    const s = [...ppl('2026-11-23'), ...ppl('2026-12-07'), sess('push', '2026-12-01')];
    const st = computeStats(s, [], settings, '2026-12-16');
    expect(st.weekStatus.get('2026-W49')).toBe('broken');
    expect(st.streak).toBe(1);
    expect(st.bestStreak).toBe(1);
  });
  it('la série traverse le changement d’année (W53)', () => {
    const s = [...ppl('2026-12-21'), ...ppl('2026-12-28'), ...ppl('2027-01-04')];
    expect(computeStats(s, [], settings, '2027-01-11').streak).toBe(3);
  });
  it('une séance au mauvais type ne valide pas une semaine incomplète', () => {
    const s = [...ppl('2026-11-30'), sess('push', '2026-12-07')];
    expect(computeStats(s, [], settings, '2026-12-21').streak).toBe(0);
  });
});

describe('jokers', () => {
  const base = [...ppl('2026-11-23'), ...ppl('2026-12-07')]; // W48, W50 ; W49 vide
  it('un joker protège une semaine manquée', () => {
    const st = computeStats(base, [joker('2026-W49')], settings, '2026-12-16');
    expect(st.weekStatus.get('2026-W49')).toBe('joker');
    expect(st.streak).toBe(2);
  });
  it('un seul joker par mois : le second est ignoré', () => {
    const s = [...ppl('2026-11-02'), ...ppl('2026-11-16'), ...ppl('2026-11-30')]; // W45, W47, W49 ; W46 & W48 vides
    const st = computeStats(s, [joker('2026-W46', 1), joker('2026-W48', 2)], settings, '2026-12-09');
    expect(st.validJokers.map((j) => j.week)).toEqual(['2026-W46']);
    expect(st.weekStatus.get('2026-W48')).toBe('broken');
    expect(st.streak).toBe(1);
  });
  it('des mois différents ont chacun leur joker', () => {
    const s = [...ppl('2026-11-16'), ...ppl('2026-11-30'), ...ppl('2026-12-14')]; // W47, W49, W51 ; W48 (nov), W50 (déc)
    const st = computeStats(s, [joker('2026-W48'), joker('2026-W50', 2)], settings, '2026-12-21');
    expect(st.streak).toBe(3);
  });
});

describe('records et XP', () => {
  it('la première séance fixe la référence sans record', () => {
    const st = computeStats([sess('push', '2026-12-07', { a: [[15, 10]] })], [], settings, '2026-12-16');
    expect(st.prBySession.get(st.done[0].id)).toEqual([]);
    expect(st.xp).toBe(XP_SESSION);
    expect(st.badges.find((b) => b.id === 'pr1')!.earned).toBe(false);
  });
  it('détecte un record par poids puis par reps, plafonné à 3 par séance', () => {
    const s1 = sess('push', '2026-12-07', { a: [[15, 10]], b: [[10, 12]], c: [[10, 12]], d: [[5, 12]] });
    const s2 = sess('push', '2026-12-14', { a: [[20, 8]], b: [[10, 13]], c: [[10, 12]], d: [[10, 8]] });
    const s3 = sess('push', '2026-12-15', { a: [[20, 8]], b: [[10, 11]] });
    const st = computeStats([s1, s2, s3], [], settings, '2026-12-16');
    expect(st.prBySession.get(s2.id)).toEqual(['a', 'b', 'd']);
    expect(st.prBySession.get(s3.id)).toEqual([]);
    expect(st.records.get('a')).toMatchObject({ weight: 20, reps: 8 });
    expect(st.xp).toBe(3 * XP_SESSION + 3 * XP_RECORD);
  });
  it('plafonne l’XP des records à 3 même avec 5 records', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const s1 = sess('push', '2026-12-07', Object.fromEntries(ids.map((i) => [i, [[10, 10]]])));
    const s2 = sess('push', '2026-12-14', Object.fromEntries(ids.map((i) => [i, [[15, 10]]])));
    const st = computeStats([s1, s2], [], settings, '2026-12-16');
    expect(st.prBySession.get(s2.id)!.length).toBe(5);
    expect(st.xpBySession.get(s2.id)).toBe(XP_SESSION + 3 * XP_RECORD);
  });
  it('ignore les séries non cochées et les séances supprimées ou brouillons', () => {
    const s1 = sess('push', '2026-12-07', { a: [[15, 10]] });
    const s2 = sess('push', '2026-12-08', { a: [[25, 10]] });
    s2.entries[0].sets[0].done = false;
    const s3 = sess('push', '2026-12-09', { a: [[30, 10]] }, { deletedAt: 1 });
    const s4 = sess('push', '2026-12-10', { a: [[30, 10]] }, { status: 'draft' });
    const st = computeStats([s1, s2, s3, s4], [], settings, '2026-12-16');
    expect(st.done.length).toBe(2);
    expect(st.records.get('a')).toMatchObject({ weight: 15 });
  });
  it('donne 150 XP par semaine complète, sans XP au tonnage', () => {
    const light = ppl('2026-12-07');
    const st = computeStats(light, [], settings, '2026-12-16');
    expect(st.xp).toBe(3 * XP_SESSION + XP_WEEK);
  });
  it('recalcule tout après correction ou suppression', () => {
    const s = [...ppl('2026-12-07')];
    expect(computeStats(s, [], settings, '2026-12-16').streak).toBe(1);
    s[2] = { ...s[2], deletedAt: 123 };
    const st = computeStats(s, [], settings, '2026-12-16');
    expect(st.streak).toBe(0);
    expect(st.xp).toBe(2 * XP_SESSION);
    expect(st.badges.find((b) => b.id === 'week1')!.earned).toBe(false);
  });
  it('une séance saisie à une date passée compte dans la bonne semaine', () => {
    const s = [...ppl('2026-12-07')];
    s[0].validatedAt = 999; // validée tard, mais datée du lundi
    expect(computeStats(s, [], settings, '2026-12-16').weeks.get('2026-W50')!.complete).toBe(true);
  });
});

describe('niveaux et badges', () => {
  it('niveaux de plus en plus longs', () => {
    const gaps = [1, 2, 3, 4, 5, 6].map((k) => levelThreshold(k + 1) - levelThreshold(k));
    expect(gaps).toEqual([300, 500, 700, 900, 1100, 1300]);
    expect(levelFor(0)).toMatchObject({ level: 1, name: 'Plaine de la Lys' });
    expect(levelFor(300).level).toBe(2);
    expect(levelFor(799).level).toBe(2);
    expect(levelFor(800).level).toBe(3);
    expect(levelFor(1e6).name).toMatch(/Légende des Monts/);
  });
  it('attribue les badges de séances et de série', () => {
    const sessions: Session[] = [];
    let mon = '2026-01-05';
    for (let i = 0; i < 34; i++) {
      sessions.push(...ppl(mon));
      mon = addD(mon, 7);
    }
    const st = computeStats(sessions, [], settings, mon);
    const earned = (id: string) => st.badges.find((b) => b.id === id)!.earned;
    expect(st.streak).toBe(34);
    expect(['week1', 'streak4', 'streak12', 'streak26', 's50', 's100'].every(earned)).toBe(true);
    expect(st.badges.find((b) => b.id === 'streak4')!.when).toBe('2026-W05');
    expect(earned('race')).toBe(false);
    expect(computeStats(sessions, [], { ...settings, finishedRaces: ['2027-04-25'] }, mon).badges.at(-1)!.earned).toBe(true);
  });
});

describe('mode course (25/04/2027)', () => {
  const race = '2027-04-25';
  it('réduction des séries proposée les 14 derniers jours', () => {
    expect(isHalvingPeriod(race, '2027-04-10')).toBe(false);
    expect(isHalvingPeriod(race, '2027-04-11')).toBe(true);
    expect(isHalvingPeriod(race, '2027-04-24')).toBe(true);
    expect(isHalvingPeriod(race, '2027-04-25')).toBe(false);
  });
  it('Legs facultative dans les 10 derniers jours', () => {
    expect(isTaperDay(race, '2027-04-14')).toBe(false);
    expect(isTaperDay(race, '2027-04-15')).toBe(true);
    expect(requiredDays(race, '2027-W14')).toEqual(['push', 'pull', 'legs']);
    expect(requiredDays(race, '2027-W15')).toEqual(['push', 'pull']);
    const st = computeStats([sess('push', '2027-04-12'), sess('pull', '2027-04-16')], [], { ...settings, raceDate: race }, '2027-04-19');
    expect(st.weeks.get('2027-W15')!.complete).toBe(true);
  });
  it('semaine de course et suivante : repos, série protégée', () => {
    expect(isRestWeek(race, '2027-W16')).toBe(true);
    expect(isRestWeek(race, '2027-W17')).toBe(true);
    expect(isRestWeek(race, '2027-W18')).toBe(false);
    const s = [...ppl('2027-04-05'), sess('push', '2027-04-12'), sess('pull', '2027-04-13'), ...ppl('2027-05-03')];
    const st = computeStats(s, [], { ...settings, raceDate: race }, '2027-05-10');
    expect(st.weekStatus.get('2027-W16')).toBe('rest');
    expect(st.weekStatus.get('2027-W17')).toBe('rest');
    expect(st.streak).toBe(3);
  });
  it('phases affichées', () => {
    expect(racePhase(race, '2027-04-01')).toBe('normal');
    expect(racePhase(race, '2027-04-12')).toBe('halving');
    expect(racePhase(race, '2027-04-16')).toBe('taper');
    expect(racePhase(race, '2027-04-20')).toBe('rest');
    expect(racePhase(race, '2027-04-28')).toBe('rest');
    expect(racePhase(race, '2027-05-04')).toBe('after');
  });
  it('l’app continue après la course avec une nouvelle date', () => {
    const s = [...ppl('2027-05-03'), ...ppl('2027-05-10')];
    expect(computeStats(s, [], { raceDate: '2027-10-10', finishedRaces: [race] }, '2027-05-17').streak).toBe(2);
  });
});

describe('suggestions de progression', () => {
  const prog = starterProgram();
  const bench = prog.find((e) => e.name.startsWith('Développé couché'))!; // 4 x 8-12
  const pullup = prog.find((e) => e.name.startsWith('Tractions'))!; // 4 x 4-8
  const plank = prog.find((e) => e.name.startsWith('Planche'))!;
  const cfg = { step: 5, maxLoad: 25, lestStep: 5 };
  const sets = (w: number | null, ...reps: number[]): SetEntry[] => reps.map((r) => ({ weight: w, reps: r, done: true }));

  it('propose le palier supérieur quand tout est au top', () => {
    expect(suggest(bench, sets(15, 12, 12, 12, 12), cfg)).toMatchObject({ kind: 'up', weight: 20 });
    expect(suggest(bench, sets(15, 12, 12, 12, 11), cfg)).toBeNull();
    expect(suggest(bench, sets(15, 12, 12, 12), cfg)).toBeNull(); // série manquante
  });
  it('à la charge max, propose tempo ou reps', () => {
    expect(suggest(bench, sets(25, 12, 12, 12, 12), cfg)).toMatchObject({ kind: 'max' });
  });
  it('tractions : lest à la ceinture, ou négatives sous la fourchette', () => {
    expect(suggest(pullup, sets(0, 8, 8, 8, 8), cfg)).toMatchObject({ kind: 'up', weight: 5 });
    expect(suggest(pullup, sets(0, 8, 6, 4, 3), cfg)).toMatchObject({ kind: 'negatives' });
  });
  it('gainage en secondes', () => {
    expect(suggest(plank, sets(null, 45, 45, 45), cfg)).toMatchObject({ kind: 'time' });
  });
  it('rien sans historique', () => {
    expect(suggest(bench, undefined, cfg)).toBeNull();
  });
});

describe('sauvegarde', () => {
  const data = makeBackup({ exercises: starterProgram(), sessions: [sess('push', '2026-12-07', { a: [[15, 10]] })], jokers: [joker('2026-W49')], runs: [], renfos: [], settings: DEFAULT_SETTINGS(1) });
  it('aller-retour JSON sans perte', () => {
    const back = parseBackup(JSON.stringify(data));
    expect(back.sessions).toEqual(data.sessions);
    expect(back.exercises).toEqual(data.exercises);
    expect(back.jokers).toEqual(data.jokers);
    expect(back.settings).toEqual(data.settings);
  });
  it('refuse les fichiers invalides', () => {
    expect(() => parseBackup('pas du json')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"autre"}')).toThrow(/pas une sauvegarde/);
    expect(() => parseBackup(JSON.stringify({ ...data, schemaVersion: 99 }))).toThrow(/plus récente/);
    expect(() => parseBackup(JSON.stringify({ ...data, sessions: [{ id: 'x', date: '2026-13-40', day: 'push', entries: [] }] }))).toThrow(/Séance invalide/);
  });
  it('complète les réglages manquants', () => {
    const { settings: _s, ...rest } = data;
    expect(parseBackup(JSON.stringify(rest)).settings.step).toBe(5);
  });
  it('rappel tous les 30 jours', () => {
    const day = 86_400_000;
    expect(backupDue({ lastBackup: null, createdAt: 0 }, 29 * day)).toBe(false);
    expect(backupDue({ lastBackup: null, createdAt: 0 }, 30 * day)).toBe(true);
    expect(backupDue({ lastBackup: 10 * day, createdAt: 0 }, 35 * day)).toBe(false);
  });
});
