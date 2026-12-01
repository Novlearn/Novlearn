# Novlearn

Plateforme d'entraînement ludique et personnalisée pour le Bac de mathématiques :
recommandation adaptative d'exercices, duels 1v1 en temps réel, suivi de progression
par compétence et test de positionnement par chapitre.

## Architecture

Trois services, une base Supabase.

```
Navigateur ──HTTP──▶ Next.js (3000) ──▶ FastAPI (8010) ──▶ Supabase
     │                    │
     └──WebSocket──▶ Colyseus duel-server (2567) ──▶ Supabase
```

| Service | Rôle | Port |
|---|---|---|
| `frontend/` | Next.js 15 (App Router), React 18, Tailwind, TypeScript | 3000 |
| `backend/` | FastAPI — recommandation, amis, duels (lobby), DS, notifications | 8010 |
| `duel-server/` | Colyseus — état temps réel des duels 1v1 | 2567 |
| `supabase/` | Migrations PostgreSQL, RLS | — |

`ARCHITECTURE.md` détaille le moteur d'exercices, le schéma de base et le CI/CD.

## Démarrage rapide

### Prérequis

- Node.js 18+
- Python 3.11+
- Un projet Supabase (aucun PostgreSQL local n'est nécessaire)

### Les trois services d'un coup

```bash
# Windows
start-dev.bat
# Linux/Mac
./start-dev.sh
```

### Ou service par service

```bash
# Frontend  →  http://localhost:3000
cd frontend && npm install && npm run dev

# Backend   →  http://localhost:8010
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows
source .venv/bin/activate     # Linux/Mac
pip install -r requirements.txt
python main.py

# Duel-server  →  ws://localhost:2567
cd duel-server && npm install && npm run dev
```

En développement, `next.config.mjs` proxifie `/api/*` vers `http://localhost:8010`.
En production, c'est Apache qui assure le reverse proxy.

### Vérification

- Frontend : <http://localhost:3000>
- Health check backend : <http://localhost:8010/api/health>

## Configuration

### `frontend/.env.local`

```env
NEXT_PUBLIC_SUPABASE_URL=https://votre-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=votre-anon-key
NEXT_PUBLIC_COLYSEUS_URL=http://localhost:2567
NEXT_PUBLIC_SITE_URL=https://novlearn.fr   # production uniquement
```

### `backend/.env`

Voir `backend/.env.example`.

```env
APP_ENV=development
DEBUG=True
HOST=0.0.0.0
PORT=8010
SUPABASE_URL=https://votre-project-ref.supabase.co
SUPABASE_SERVICE_KEY=votre-service-role-key   # PAS la clé anon
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

### `duel-server/.env`

Voir `duel-server/.env.example`.

> Les valeurs Supabase se trouvent dans le dashboard : **Settings → API**.
> Après modification d'un `.env`, redémarrer le service concerné.

## Base de données

```bash
npm run db:push     # applique les migrations sur Supabase
npm run db:start    # instance Supabase locale
npm run db:stop
```

## Tests

```bash
npm test              # les trois suites
npm run test:backend  # pytest
npm run test:frontend # vitest
npm run test:duel     # vitest
npm run test:coverage
```

Détails et conventions : `README-TESTS.md`.

## Structure

```
novlearn/
├─ frontend/        Next.js — app/ (routes, composants, renderers, utils)
├─ backend/         FastAPI — main.py, recommandation.py, ds.py, settings/, tests/
├─ duel-server/     Colyseus — rooms/, schema/
├─ supabase/        migrations SQL
├─ apache/          vhosts de production
├─ systemd/         unités des trois services
├─ docs/            audit, notes de mise en place, rapport cyber
└─ docs_projet/     spécifications d'origine
```

## Déploiement

Automatisé par GitHub Actions (`.github/workflows/deploy.yml`) : chaque push sur
`main` déploie sur le VPS (Apache en reverse proxy + trois services systemd).

Secrets GitHub Actions consommés par le workflow :

| Domaine | Secrets |
|---|---|
| VPS | `VPS_HOST`, `VPS_USERNAME`, `VPS_SSH_KEY` |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Notifications | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` |
| Analytics | `NEXT_PUBLIC_GA_ID` |

Les quatre secrets Supabase doivent être définis dans les environnements GitHub
`staging` et `production`. Les références non sensibles des deux projets sont
définies comme variables GitHub `SUPABASE_STAGING_PROJECT_REF` et
`SUPABASE_PRODUCTION_PROJECT_REF` ; le workflow les compare à l'URL du projet
avant tout transfert vers le VPS. Les secrets VPS, SMTP et VAPID restent des
secrets communs au dépôt.

## Maintenance production

L'interrupteur est disponible dans **Actions → Maintenance production → Run workflow → main** après la livraison du workflow sur la branche par défaut et de la configuration Apache correspondante sur le VPS. Le workflow réutilise l'environnement GitHub `production` et ses autorisations ; il ne déploie pas l'application. La première livraison de la configuration Apache est un prérequis, pas une opération du bouton.

- `status` (par défaut) vérifie que l'interrupteur est installé et indique son état.
- `enable` affiche la page statique avec un HTTP 503 sur le site, l'API et les nouvelles connexions de duel. Laisser finir les duels ouverts avant de l'activer ; les connexions existantes et les accès directs à Supabase ne sont pas coupés.
- `disable` rouvre le site. Si l'accueil ou la santé du backend échoue, le workflow rétablit la maintenance.

Activer la maintenance avant de lancer les opérations et attendre la fin de chaque job avant de lancer le suivant. Le témoin hors du répertoire applicatif survit au déploiement ; staging n'est pas touché. Vérifier depuis l'extérieur que le site est en 503 pendant la fenêtre, puis recetter les parcours publics après réouverture.

## Documentation

| Document | Contenu |
|---|---|
| `ARCHITECTURE.md` | Référence technique complète |
| `README-TESTS.md` | Guide des tests |
| `docs/AUDIT_REPRISE.md` | Audit de reprise : dette, sécurité, priorités |
| `docs/SETUP_AUTH.md` | Configuration de l'authentification |
| `docs/NOTIFICATIONS_SETUP.md` | Notifications push |
| `docs/OPTIMISATIONS.md` | Pistes de performance |
| `docs_projet/` | Cahier des charges, charte graphique, fiche de lancement |

## Équipe

Balthazar · Charles · Yoan · Timothée · Alexandre

## Calendrier

- **Février 2026** — MVP testable
- **Juin 2026** — Livraison finale

## Licence

Projet académique — École Centrale de Lyon (PE69).

## Synchronisation du catalogue

Pour copier les exercices et la taxonomie de production vers le staging : [guide et commandes](docs/catalog-sync.md).

Pour initialiser les deux projets Supabase et configurer Auth, les secrets et Realtime : [guide des environnements](docs/supabase-environments.md).
