# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projet

Décidor : application web d'aide à la décision multicritère (WSM, WPM, AHP avec
Ratio de Cohérence). Node.js/Express + Sequelize + MySQL 8 (Docker), vues EJS,
vanilla JS, CSS maison. Aucun framework SPA ni CSS.

## Commandes

```bash
docker compose up -d --build     # lancer app (:3000) + MySQL (hôte :3307)
docker compose logs -f app       # logs applicatifs
docker compose down -v           # reset complet (efface les données)
npm test                         # tests unitaires du moteur (node:test)
npx playwright test              # E2E (l'app doit tourner sur :3000)
```

Node n'est pas dans le PATH de la machine : utiliser
`C:\laragon\bin\nodejs\node-v24.18.0-win-x64\node.exe` pour exécuter Node/npm
en local, ou passer par Docker.

## Architecture

Flux : `routes/ → middleware/auth → controllers/ → services/ + models/ → views/`.

- **`services/calculationEngine.js`** — cœur du projet : fonctions **pures**
  (aucun import Express/Sequelize). Les 3 méthodes retournent la même forme
  `{ method, available, ranking, matrix, recommendation, meta }` : pour ajouter
  une méthode (ex TOPSIS), l'ajouter dans `computeAll()` sans toucher aux
  contrôleurs. Toute modification du moteur doit passer par
  `tests/engine.test.js` (cas de référence calculés à la main).
- **Arbre de critères** : `criteria.parent_id` auto-référent, profondeur
  illimitée. Le poids d'un critère est **relatif à ses frères** (somme d'une
  fratrie = 1, validé par `validateSiblingWeights`). Poids effectif d'une
  feuille = produit des poids de ses ancêtres.
- **AHP** : les comparaisons par paires (`pairwise_comparisons`) ne stockent que
  la paire canonique `itemAId < itemBId` ; la réciproque est déduite. La matrice
  `criteria` compare les **racines** ; une matrice `alternative` par feuille.
  Sous une racine, AHP réutilise les poids manuels relatifs. Paire manquante = 1
  (flag `meta.complete=false`). Sauvegarde d'une matrice = delete + bulkCreate
  (l'index unique ne protège pas quand `criterionId` est NULL).
- **Page résultats** : les 3 méthodes sont pré-calculées côté serveur et les 3
  panneaux rendus dans `decision-result.ejs` ; `window.decisionData` alimente
  Chart.js et l'export CSV ; les onglets ne font que basculer la visibilité
  (`public/js/app.js`).
- **Sécurité** : toute route de données passe par `middleware/auth.js` **et**
  `findOwnedDecision()` (une décision n'est visible que par son créateur — à
  préserver dans tout nouvel endpoint). Les champs dynamiques des formulaires
  (`eval_<critId>_<altId>`, `pair_<aId>_<bId>`) sont validés contre les ids
  réellement autorisés côté serveur.
- **Modèles Sequelize** : `underscored: true` (colonnes snake_case, cf.
  `database.sql` qui documente le schéma ; les tables sont créées par
  `sequelize.sync()` au démarrage).
- Chart.js est **vendorisé** dans `public/vendor/chart.umd.js` (pas de CDN au
  runtime).

## Conventions

- Messages utilisateur (flash, erreurs, vues) en **français** ; jamais de stack
  trace exposée (handler global dans `server.js`, `utils/asyncHandler.js` sur
  chaque route).
- Contrôleurs fins : orchestration seulement, la logique métier va dans
  `services/`.
- Palette graphique catégorielle validée (CVD-safe) dans `public/js/app.js` :
  `#007FA3, #B98A2F, #6B5CA5, #A5402D, #3E7CB1, #5E7D3A` — la couleur suit
  l'alternative (identité), jamais son rang.

## Agents

- `.claude/agents/dev.md` — développeur référent (SOLID/KISS/DRY, skills
  frontend-design, verify, code-review).
- `.claude/agents/qa.md` — QA E2E via Playwright (parcours critiques + oracles
  de calcul).
