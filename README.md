# Novlearn

Plateforme destinée aux élèves pour pratiquer les mathématiques du Bac : exercices adaptatifs, suivi des compétences et duels en temps réel. L'administration est centralisée dans l'application indépendante [Novlearn-Admin](https://github.com/Novlearn/Novlearn-admin). Ce dépôt contient les trois services élèves, leur intégration Supabase et les migrations SQL.

Les anciennes pages `/admin/dashboard` et `/feedback` de Novlearn ont été retirées. Les statistiques, le suivi des utilisateurs et la consultation administrative des feedbacks sont gérés dans Novlearn-Admin. L'envoi de feedback par les élèves reste disponible dans l'application. `/api/exercises` est conservée pour le catalogue utilisé par les parcours élèves et pour ses intégrations existantes; aucune opération administrative sur les exercices n'est modifiée dans cette migration.

## Développer

Prérequis : Node.js **24.19.0** et npm **11.17.x** pour le frontend et le serveur de duels, Python **3.11+** pour l'API, et un projet Supabase. Aucun PostgreSQL local n'est requis pour lancer l'application.

Installer les dépendances dans `frontend/` et `duel-server/` avec `npm ci`. Pour l'API :

```bash
cd backend
python -m venv .venv
# Windows : .venv\Scripts\activate
# Linux/macOS : source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

Lancer chaque service dans son dossier avec `npm run dev` (frontend, port 3000; duel-server, port 2567). L'API écoute sur le port 8010. Sous Windows, `start-dev.bat` lance les trois services; sous Linux/macOS, `./start-dev.sh`.

## Configurer

Copier les exemples `backend/.env.example` et `duel-server/.env.example` vers `.env`, puis créer `frontend/.env.local`. Renseigner l'URL et la clé publique Supabase côté frontend; les clés de service restent uniquement dans les environnements serveur (`SUPABASE_SERVICE_KEY` ou `SUPABASE_SERVICE_ROLE_KEY`). Configurer aussi `NEXT_PUBLIC_COLYSEUS_URL` côté frontend. Ne jamais versionner de vrais secrets.

Les variables et procédures pour relier production et staging sont décrites dans [docs/supabase-environments.md](docs/supabase-environments.md).

## Vérifier et diagnostiquer

- Frontend : `cd frontend && npm test && npx tsc --noEmit && npm run build`
- Backend : `cd backend && python -m pytest`
- Duel-server : `cd duel-server && npm test && npm run build`
- API : ouvrir `http://localhost:8010/health`; l'alias `http://localhost:8010/api/health` est également disponible.

En développement, Next.js relaie `/api/*` vers le backend. Vérifier les trois processus, leurs fichiers d'environnement et les sorties de leurs terminaux. Les déploiements et leurs contrôles sont définis dans [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml); `develop` cible staging et `main` la production. Le script `deploy.sh` reste utilisé par le déploiement de production.

## Maintenance production

L'interrupteur est disponible dans **Actions → Maintenance production → Run workflow → main** après la livraison du workflow sur la branche par défaut et de la configuration Apache correspondante sur le VPS. Le workflow réutilise l'environnement GitHub `production` et ses autorisations ; il ne déploie pas l'application. La première livraison de la configuration Apache est un prérequis, pas une opération du bouton.

- `status` (par défaut) vérifie que l'interrupteur est installé et indique son état.
- `enable` affiche la page statique avec un HTTP 503 sur le site, l'API et les nouvelles connexions de duel. Laisser finir les duels ouverts avant de l'activer ; les connexions existantes et les accès directs à Supabase ne sont pas coupés.
- `disable` rouvre le site. Si l'accueil ou la santé du backend échoue, le workflow rétablit la maintenance.

Activer la maintenance avant de lancer les opérations et attendre la fin de chaque job avant de lancer le suivant. Le témoin hors du répertoire applicatif survit au déploiement ; staging n'est pas touché. Vérifier depuis l'extérieur que le site est en 503 pendant la fenêtre, puis recetter les parcours publics après réouverture.

## Restaurer

Les migrations historiques sont conservées dans `supabase/migrations/`. Pour initialiser ou restaurer un environnement Supabase, suivre [le guide de restauration et de configuration](docs/supabase-environments.md); il distingue le schéma, l'historique des migrations et les données applicatives. Ne pas rejouer les anciennes migrations sur une base existante sans avoir vérifié son historique. Les procédures ne restaurent pas les comptes Auth ni les objets Storage.

## Références

- [Index de la documentation](docs/README.md)
- [ARCHITECTURE.md](ARCHITECTURE.md) — architecture et composants
- [README-TESTS.md](README-TESTS.md) — commandes et conventions de tests
- [docs/supabase-environments.md](docs/supabase-environments.md) — staging, production et restauration
- [docs/engine-0.2.3-integration.md](docs/engine-0.2.3-integration.md) — archive moteur actuellement intégrée

### Mesure produit PostHog

La collecte est désactivée sans `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`.
Renseigner uniquement le token public du projet PostHog Cloud Europe avant le
build du frontend de production. Le client exige aussi l’origine
`https://novlearn.fr` et un accord explicite. Pour couper la collecte, retirer
la variable et reconstruire le frontend. Ne pas mettre ce token en staging.

Validation en production avec un compte de test : vérifier qu’un refus
n’envoie rien, puis accepter et terminer un exercice. Dans PostHog, vérifier
`training_started` et `training_exercise_graded` ; retirer ensuite l’accord
et vérifier que les nouveaux exercices ne génèrent plus d’événement.
