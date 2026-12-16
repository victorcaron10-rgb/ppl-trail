# PPL Trail

Suivi de musculation Push / Pull / Legs orienté trail. PWA hors ligne, sans compte : les données restent dans IndexedDB sur le téléphone.

## Développement
```
npm install
npm run dev      # serveur local
npm test         # tests de la logique (données fictives en mémoire)
npm run build    # version de production dans dist/
npm run deploy   # tests + build + publication sur GitHub Pages (branche gh-pages)
```

## Structure
- `src/core/` : logique pure et testée (semaines ISO, série, jokers, records, XP, niveaux, badges, mode course, sauvegarde)
- `src/db.ts` : base IndexedDB (Dexie), schéma versionné
- `src/screens/` : écrans
- `scripts/screens.cjs` : captures à 390 px dans un navigateur jetable

## Évolution du schéma
Ne jamais modifier `version(1)` dans `src/db.ts` : ajouter `version(2).stores(...).upgrade(...)`.
Pour le format d'export, incrémenter `SCHEMA_VERSION` et ajouter une migration dans `src/core/backup.ts`.
