// Captures d'écran à 390 px dans un navigateur jetable.
// Les données de démonstration ne vivent que dans ce contexte éphémère.
const { chromium } = require('playwright');
const OUT = process.argv[2] || 'screens';
const URL = process.argv[3] || 'http://localhost:4173/';

function demo() {
  const add = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
  const sessions = [];
  let mon = '2026-10-19', n = 0;
  const mk = (day, date, entries, extra = {}) => ({ id: 'demo' + n++, day, date, status: 'done', entries, note: '', feeling: 7, createdAt: n, updatedAt: n, validatedAt: n, ...extra });
  const sets = (w, reps) => reps.map((r) => ({ weight: w, reps: r, done: true }));
  for (let wk = 0; wk < 8; wk++, mon = add(mon, 7)) {
    if (wk === 3) continue; // semaine manquée → joker
    const w = wk < 4 ? 15 : 20;
    const r = wk < 4 ? [10 + (wk % 3), 10, 9, 9] : [8 + (wk - 4), 8, 8, 7];
    sessions.push(mk('push', mon, [{ exerciseId: 'push-1', sets: sets(w, r) }, { exerciseId: 'push-2', sets: sets(w - 5, [10, 10, 9]) }]));
    sessions.push(mk('pull', add(mon, 2), [{ exerciseId: 'pull-1', sets: sets(wk > 5 ? 5 : 0, [8, 7, 6, 6]) }, { exerciseId: 'pull-2', sets: sets(20, [10, 10, 9, 9]) }]));
    sessions.push(mk('legs', add(mon, 5), [{ exerciseId: 'legs-1', sets: sets(10, [9, 9, 8]) }, { exerciseId: 'legs-6', sets: sets(null, [40, 35, 35]) }]));
  }
  sessions.push(mk('push', '2026-12-14', [{ exerciseId: 'push-1', sets: sets(20, [12, 12, 12, 12]) }]));
  return { sessions, jokers: [{ id: 'j1', week: '2026-W46', reason: 'maladie', createdAt: 1 }] };
}

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const results = [];
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await p.goto(URL);
    await p.waitForSelector('.tabs');
    if (scheme === 'light') await p.screenshot({ path: `${OUT}/0-accueil-vide.png` });
    const d = demo();
    await p.evaluate(async (d) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('ppl-trail'); r.onsuccess = () => res(r.result); r.onerror = rej; });
      await new Promise((res, rej) => {
        const tx = db.transaction(['sessions', 'jokers'], 'readwrite');
        d.sessions.forEach((s) => tx.objectStore('sessions').put(s));
        d.jokers.forEach((j) => tx.objectStore('jokers').put(j));
        tx.oncomplete = res; tx.onerror = rej;
      });
    }, d);
    await p.reload();
    await p.waitForSelector('.tabs');
    const overflow = async (name) => {
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      results.push(`${scheme} ${name}: largeur ${w}px${w > 390 ? ' ⚠️ DÉBORDE' : ''}`);
    };
    const shot = async (name, full = false) => { await overflow(name); await p.screenshot({ path: `${OUT}/${scheme}-${name}.png`, fullPage: full }); };

    await shot('1-accueil', true);
    await p.click('.tile >> nth=1'); // Pull → nouvelle séance
    await p.waitForSelector('.ex');
    await shot('2-seance');
    await p.click('.check >> nth=0');
    await p.waitForTimeout(300);
    await shot('3-seance-minuteur');
    await shot('3b-seance-complete', true);
    await p.click('.timer button[aria-label="Fermer le minuteur"]');
    await p.click('.back');
    await p.click('.tabs button >> nth=1');
    await p.click('.chips button >> nth=0');
    await shot('4-progres', true);
    await p.click('.tabs button >> nth=2');
    await shot('5-annee', true);
    await p.click('.wk >> nth=45');
    await shot('5b-annee-semaine');
    await p.keyboard.press('Escape');
    await p.click('.tabs button >> nth=3');
    await shot('6-reglages', true);
    if (errors.length) results.push(`${scheme} erreurs: ${errors.join(' | ')}`);
    await ctx.close();
  }
  await b.close();
  console.log(results.join('\n'));
})();
