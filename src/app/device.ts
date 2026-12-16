// Son, vibration et écran allumé pendant la séance.
import { useEffect } from 'react';

let audio: AudioContext | null = null;

/** À appeler depuis un geste (toucher) : iOS n'autorise le son qu'après une interaction. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* pas de son disponible */
  }
}

function tone(freq: number, start: number, dur: number, vol = 0.4) {
  if (!audio) return;
  const t = audio.currentTime + start;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Bip court : 3, 2, 1… */
export const tick = () => tone(660, 0, 0.12, 0.25);

/** Fin du repos. */
export function bell() {
  tone(880, 0, 0.18);
  tone(880, 0.22, 0.18);
  tone(1320, 0.44, 0.35);
  navigator.vibrate?.([200, 100, 200]);
}

/** Garde l'écran allumé tant que `active` est vrai (iOS 16.4+, Android). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) void lock.release();
      } catch {
        /* refusé : pas grave */
      }
    };
    void acquire();
    const onVis = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
