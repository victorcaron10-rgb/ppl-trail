import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ctx, type AppData, type Theme, type Toast } from './app/context';
import { Icon } from './app/ui';
import { todayParis } from './core/dates';
import { computeStats } from './core/stats';
import { DEFAULT_SETTINGS, type Day, type Settings } from './core/types';
import { db } from './db';
import Home from './screens/Home';
import Progress from './screens/Progress';
import LiveScreen from './screens/LiveScreen';
import SessionScreen from './screens/SessionScreen';
import SettingsScreen from './screens/SettingsScreen';
import Year from './screens/Year';
import RenfoScreen from './screens/RenfoScreen';
import Gallery from './figures/Gallery';

const readHash = () => window.location.hash.replace(/^#\/?/, '');

function useToday() {
  const [today, setToday] = useState(todayParis());
  useEffect(() => {
    const tick = () => setToday(todayParis());
    const id = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return today;
}

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) || 'auto');
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#11120f' : '#f2ede2');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return [
    theme,
    (t: Theme) => {
      localStorage.setItem('theme', t);
      setThemeState(t);
    },
  ];
}

export default function App() {
  const [route, setRoute] = useState(readHash());
  useEffect(() => {
    const on = () => {
      setRoute(readHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((p: string) => {
    window.location.hash = '/' + p;
  }, []);

  const today = useToday();
  const [theme, setTheme] = useTheme();
  const exercises = useLiveQuery(() => db.exercises.toArray());
  const sessions = useLiveQuery(() => db.sessions.toArray());
  const jokers = useLiveQuery(() => db.jokers.toArray());
  const runs = useLiveQuery(() => db.runs.toArray());
  const renfos = useLiveQuery(() => db.renfos.toArray());
  const settingsRow = useLiveQuery(() => db.kv.get('settings'));

  const settings: Settings = useMemo(() => ({ ...DEFAULT_SETTINGS(), ...((settingsRow?.value as Settings) ?? {}) }), [settingsRow]);
  const stats = useMemo(
    () => computeStats(sessions ?? [], jokers ?? [], settings, today, renfos ?? []),
    [sessions, jokers, settings, today, renfos],
  );

  const [toastState, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), t.action ? 8000 : 3500);
  }, []);

  if (!exercises || !sessions || !jokers || !runs || !renfos || settingsRow === undefined) return null;

  const data: AppData = { exercises, sessions, jokers, runs, renfos, settings, stats, today, go, toast, theme, setTheme };
  const [screen, arg] = route.split('/');
  const inSession = ((screen === 'seance' || screen === 'live' || screen === 'prep') && arg) || screen === 'renfo';

  let content;
  if (import.meta.env.DEV && screen === 'schemas') content = <Gallery />;
  else if (screen === 'renfo') content = <RenfoScreen />;
  else if (inSession && screen === 'prep') content = <LiveScreen key={'prep-' + arg} day={arg as Day} />;
  else if (inSession && screen === 'live') content = <LiveScreen key={arg} id={arg} />;
  else if (inSession) content = <SessionScreen key={arg} id={arg} />;
  else if (screen === 'progres') content = <Progress exerciseId={arg} />;
  else if (screen === 'annee') content = <Year />;
  else if (screen === 'reglages') content = <SettingsScreen />;
  else content = <Home />;

  const tabs: [string, string, keyof typeof Icon][] = [
    ['', 'Accueil', 'home'],
    ['progres', 'Progrès', 'chart'],
    ['annee', 'Année', 'year'],
    ['reglages', 'Réglages', 'gear'],
  ];

  return (
    <Ctx.Provider value={data}>
      <div className={'app' + (inSession ? ' no-tabs' : '')}>
        {content}
        {!inSession && (
          <nav className="tabs">
            {tabs.map(([p, label, ic]) => (
              <button key={p} className={(screen || '') === p ? 'on' : ''} onClick={() => go(p)}>
                {Icon[ic]}
                {label}
              </button>
            ))}
          </nav>
        )}
        {toastState && (
          <div className="toast" role="status">
            <span>{toastState.msg}</span>
            {toastState.action && (
              <button
                onClick={() => {
                  toastState.action!.run();
                  setToast(null);
                }}
              >
                {toastState.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
