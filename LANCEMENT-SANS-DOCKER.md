# Lancer Décidor sans Docker (Windows / Laragon)

L'app a seulement besoin de **Node ≥ 20** et d'un **MySQL 8** accessible.
Sur cette machine, Node est fourni par Laragon :
`C:\laragon\bin\nodejs\node-v24.18.0-win-x64\node.exe` (npm est dans le même dossier).

> Astuce : ajoute ce dossier au PATH (ou démarre un terminal Laragon) pour taper
> `node` / `npm` directement. Les commandes ci-dessous supposent que c'est fait.

## 1. Installer les dépendances

```powershell
cd c:\Workspace\APP_AVEC_JEAN\Projet_1
npm install
```

## 2. Une base MySQL — deux options

### Option A — MySQL de Laragon (100 % sans Docker)

1. Démarre MySQL dans Laragon.
2. Crée la base et l'utilisateur (via HeidiSQL ou le terminal) :

```sql
CREATE DATABASE decidor CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'decidor'@'localhost' IDENTIFIED BY 'decidor_pwd_change_me';
GRANT ALL PRIVILEGES ON decidor.* TO 'decidor'@'localhost';
FLUSH PRIVILEGES;
```

> Pas besoin d'importer `database.sql` : les tables sont créées automatiquement
> par Sequelize au démarrage (`sequelize.sync()`).

3. Dans `.env`, pointe vers Laragon :

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=decidor
DB_PASSWORD=decidor_pwd_change_me
DB_NAME=decidor
```

⚠️ MySQL de Laragon est souvent en **5.7 ou MariaDB** selon l'install : vérifie
avec `SELECT VERSION();`. L'app vise MySQL **8.0** — MariaDB récent fonctionne
en général, mais en cas de doute prends l'option B.

### Option B — Node local + seulement le MySQL du docker-compose

Si Docker tourne déjà pour la base, inutile d'installer MySQL :

```powershell
docker compose up -d db
```

Le conteneur expose MySQL sur le port **3307** de l'hôte. Dans `.env` :

```env
DB_HOST=localhost
DB_PORT=3307
```

(le reste — user/password/nom de base — ne change pas).

## 3. Lancer l'application

```powershell
npm start        # production
npm run dev      # développement (redémarre à chaque modification de fichier)
```

Puis ouvre **http://localhost:3000**.

## 4. Tests

```powershell
npm test         # tests unitaires du moteur de calcul
```

## Dépannage

| Symptôme | Cause probable |
|---|---|
| `Base de données non prête (essai x/30)` en boucle | MySQL éteint, mauvais `DB_PORT` (3306 Laragon vs 3307 Docker), ou credentials faux dans `.env` |
| `ER_ACCESS_DENIED_ERROR` | L'utilisateur `decidor` n'existe pas ou mauvais mot de passe (rejoue les `GRANT` de l'option A) |
| `EADDRINUSE :3000` | L'app tourne déjà (dans Docker ? `docker compose stop app`) ou un autre process occupe le port — change `PORT` dans `.env` |
| Page blanche sans style | Vérifie que tu as bien lancé depuis la racine du projet (chemins `public/` relatifs à `server.js`) |

⚠️ Ne lance pas **en même temps** l'app dans Docker et l'app locale : les deux
voudraient le port 3000.
