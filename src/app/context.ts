import { createContext, useContext } from 'react';
import type { YMD } from '../core/dates';
import type { Stats } from '../core/stats';
import type { Renfo } from '../core/renfo';
import type { Exercise, Joker, Run, Session, Settings } from '../core/types';

export interface Toast {
  msg: string;
  action?: { label: string; run: () => void };
}

export interface AppData {
  exercises: Exercise[];
  sessions: Session[];
  jokers: Joker[];
  runs: Run[];
  renfos: Renfo[];
  settings: Settings;
  stats: Stats;
  today: YMD;
  go: (path: string) => void;
  toast: (t: Toast) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}
export type Theme = 'auto' | 'light' | 'dark';

export const Ctx = createContext<AppData | null>(null);
export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexte manquant');
  return c;
};
