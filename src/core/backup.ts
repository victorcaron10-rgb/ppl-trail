import { isYMD } from './dates';
import type { Renfo } from './renfo';
import { DEFAULT_SETTINGS, type Exercise, type Joker, type Run, type Session, type Settings } from './types';

/** Version du format des données. À incrémenter avec une migration, jamais en effaçant. */
export const SCHEMA_VERSION = 3;
export const APP_ID = 'ppl-trail';

export interface BackupData {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  exercises: Exercise[];
  sessions: Session[];
  jokers: Joker[];
  runs: Run[];
  renfos: Renfo[];
  settings: Settings;
}

export function makeBackup(d: Omit<BackupData, 'app' | 'schemaVersion' | 'exportedAt'>, now = new Date()): BackupData {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), ...d };
}

/** Migrations successives : migrations[n] transforme la version n en n+1. */
const migrations: Record<number, (d: any) => any> = {
  // v1 → v2 : ajout du suivi de course à pied
  1: (d) => ({ ...d, runs: [] }),
  // v2 → v3 : ajout du renfo course
  2: (d) => ({ ...d, renfos: [] }),
};

export class BackupError extends Error {}

/** Valide et met à niveau un fichier de sauvegarde. Lève BackupError si invalide. */
export function parseBackup(text: string): BackupData {
  let d: any;
  try {
    d = JSON.parse(text);
  } catch {
    throw new BackupError('Ce fichier n’est pas un JSON valide.');
  }
  if (!d || d.app !== APP_ID) throw new BackupError('Ce fichier n’est pas une sauvegarde PPL Trail.');
  let v = Number(d.schemaVersion);
  if (!Number.isInteger(v) || v < 1) throw new BackupError('Version de sauvegarde inconnue.');
  if (v > SCHEMA_VERSION) throw new BackupError('Sauvegarde créée par une version plus récente de l’app : mets l’app à jour.');
  while (v < SCHEMA_VERSION) d = migrations[v++](d);

  if (!Array.isArray(d.exercises) || !Array.isArray(d.sessions) || !Array.isArray(d.jokers) || !Array.isArray(d.runs) || !Array.isArray(d.renfos)) {
    throw new BackupError('Sauvegarde incomplète.');
  }
  for (const e of d.exercises) {
    if (typeof e?.id !== 'string' || typeof e.name !== 'string' || !['push', 'pull', 'legs'].includes(e.day)) {
      throw new BackupError('Exercice invalide dans la sauvegarde.');
    }
  }
  for (const s of d.sessions) {
    if (typeof s?.id !== 'string' || !isYMD(s.date) || !['push', 'pull', 'legs'].includes(s.day) || !Array.isArray(s.entries)) {
      throw new BackupError('Séance invalide dans la sauvegarde.');
    }
  }
  for (const j of d.jokers) {
    if (typeof j?.id !== 'string' || !/^\d{4}-W\d{2}$/.test(j.week)) throw new BackupError('Joker invalide dans la sauvegarde.');
  }
  for (const r of d.runs) {
    if (typeof r?.id !== 'string' || !isYMD(r.date) || typeof r.distance !== 'number') throw new BackupError('Sortie de course invalide dans la sauvegarde.');
  }
  for (const r of d.renfos) {
    if (typeof r?.id !== 'string' || !isYMD(r.date) || !['A', 'B', 'C'].includes(r.routine)) throw new BackupError('Renfo invalide dans la sauvegarde.');
  }
  const settings: Settings = { ...DEFAULT_SETTINGS(), ...(d.settings ?? {}) };
  return { ...d, schemaVersion: SCHEMA_VERSION, settings };
}

export const BACKUP_REMINDER_DAYS = 30;

export function backupDue(settings: Pick<Settings, 'lastBackup' | 'createdAt'>, now = Date.now()): boolean {
  const ref = settings.lastBackup ?? settings.createdAt;
  return now - ref >= BACKUP_REMINDER_DAYS * 86_400_000;
}
