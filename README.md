# Décidor — aide à la décision multicritère

Application web pour modéliser un problème de choix (destination, fournisseur,
reconversion…) et le trancher avec trois méthodes scientifiques :

- **WSM** (Weighted Sum Method)
- **WPM** (Weighted Product Method)
- **AHP** (Analytic Hierarchy Process) avec **Ratio de Cohérence (CR)**

## Lancement

```bash
docker compose up -d --build
```

Puis ouvrir **http://localhost:3000** et créer un compte.

- L'app Node écoute sur le port `3000`.
- MySQL 8 est exposé sur le port hôte `3307` (interne `3306`).
- La configuration est dans `.env` (à adapter : mots de passe, `SESSION_SECRET`).

```bash
docker compose down        # arrêter
docker compose down -v     # arrêter + effacer les données MySQL
docker compose logs -f app # logs de l'app
```

## Utilisation

1. **Inscription / connexion** (sessions persistées en MySQL).
2. **Créer une décision** depuis le dashboard.
3. **Modéliser** : alternatives, arbre de critères (poids relatifs aux frères,
   somme d'une fratrie = 1 ; type quantitatif ou qualitatif 0-10 ; sens
   bénéfique ou coût), grille d'évaluations, et matrices AHP (échelle de Saaty,
   réciprocité automatique).
4. **Résultats** : classement /100, matrice de décision (brut + normalisé),
   graphiques barres + radar, recommandation textuelle, badge de cohérence AHP
   (vert si CR < 0,1), bascule instantanée WSM/WPM/AHP, export CSV.

## Stack

Node.js (Express) · Sequelize · MySQL 8 (Docker) · EJS · Vanilla JS · Chart.js (vendorisé).

## Tests

```bash
npm test              # tests unitaires du moteur de calcul (node:test)
npx playwright test   # tests E2E (l'app doit tourner sur :3000)
```
