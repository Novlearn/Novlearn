# Reprise initiale du catalogue Production

**État : non applicable à Production.** `develop` audité :
`95da276a1210db2506e4b7d2bc054de23516cde7`. Référence du code historique :
`origin/main` à `e700a904e04b567178c2ec65a8abe76c242a958b` (le SHA réellement
déployé n'a pas été vérifié). Aucun projet hébergé n'a été modifié.
Le lot reprend les [propositions historiques](catalogue-production-delivery.md)
et le [contrat des publications futures](content-catalog-sync.md) ; leurs
anciens résultats ne valent pas recette de cette version.

## Audit en lecture seule du 1er décembre 2026

[Inventaire SQL](../supabase/proposals/catalogue-production/audit_schema.sql) :
comparaison par identité et empreinte, sans journaliser les corps ni les lignes.

| Objets | Production | Staging | Prod. seuls | Staging seuls | Communs divergents |
| --- | ---: | ---: | ---: | ---: | ---: |
| Relations (séquences comprises) | 35 | 49 | 3 | 17 | 23 |
| Types | 25 | 39 | 3 | 17 | 0 |
| Contraintes | 73 | 196 | 2 | 125 | 0 |
| Index | 62 | 106 | 1 | 45 | 0 |
| Routines | 27 | 84 | 7 | 64 | 20 |
| Triggers applicatifs | 5 | 32 | 0 | 27 | 0 |
| Politiques RLS | 91 | 116 | 34 | 59 | 23 |
| ACL par défaut | 6 | 6 | 0 | 0 | 0 |
| Publications | 2 | 2 | 0 | 0 | 0 |
| Entrées du journal de migrations | 76 | 103 | 6 | 33 | 0 |

- **Socle métier commun, Production autoritaire** : comptes, profils, amis,
  tentatives, duels, scores, progression, DS et feedback. Les ajouts
  de version d'une tentative et d'instance d'un duel restent nullables ;
  aucune tentative ni manche historique n'est réattribuée. Le corps du trigger
  de statistiques en Production correspond toujours à la garde de `005`.
- **Production seulement** : préserver notamment les deux vues `accounts`,
  `novlearn_admin_api.feedback_review_audit` et les RPC de lecture Admin et
  de revue du feedback. Le plan ne remplace ni ces schémas ni les ACL Admin.
- **Staging seulement** : workflow d'édition et d'approbation, journaux,
  artefacts de prévisualisation et états d'exécution. En Production on reprend
  les effets utiles (versions, protections, exécution locale et RPC cible),
  pas les migrations de source, de rotation, de reprise du staging ou le
  retrait de `content`. Ne pas recopier le journal ni lancer de `db push`.
- **Catalogue** : 111/111 mêmes clés et mêmes projections historiques ; l'écart
  initial sur le JSON brut venait des colonnes techniques du snapshot source.
  Toutes les versions actives publiées sont les révisions 1 d'origine,
  non archivées, avec empreinte de provenance vérifiée. Il y a 111 révisions
  `ready` plus récentes ; aucune n'est sélectionnée. Il n'y a pas d'autre
  version publiée dans le relevé, ni d'attribution renseignée dans les 111
  versions retenues. Une attribution apparaissant ultérieurement bloque la
  préparation : pas de copie d'Auth, d'acteur inventé ou d'attribution effacée.
  Les 8 chapitres, 28 compétences et 27 flashcards correspondent par clé et
  empreinte. Seules leurs identités sont reprises ; leurs états de travail
  `draft` de staging ne sont pas importés. Les deux flashcards sans chapitre
  restent inchangées en Production, sans dépendance inventée. Les 3 scores
  sans compétence et 2 tentatives sans exercice observés restent en place ;
  les références legacy des exercices demeurent dans les snapshots privés.
- **Realtime** : `public.duels` n'est pas publié. Le composant
  [DuelAcceptedRedirect](../frontend/app/components/DuelAcceptedRedirect.tsx)
  a un repli de polling toutes les 12 secondes hors page de duel. Mesurer
  cette redirection avec deux comptes de test sans Realtime. Ne proposer
  l'ajout à la publication que si le repli échoue ou ne satisfait pas un
  délai convenu, après contrôle RLS avec un non-participant. Aucun DDL
  Realtime n'est inclus.
- **Claude** : 217 lignes, aucune dépendance entrante non interne ni mention
  dans les routines ; séquence distincte utilisée par le défaut, sans autre
  consommateur catalogué. Revérifier dans la fenêtre ; les scripts externes,
  intégrations, SQL dynamique et consommateurs hors dépôt ne sont pas
  vérifiables par cet inventaire. Obtenir leur confirmation avant suppression.

## Génération et recette

1. Vérifier les références de projets et disposer de deux connexions SQL
   **déjà** autorisées en lecture seule ; ne créer ni rôle ni clé sur ces
   projets pour cette tâche. Installer les dépendances verrouillées du dépôt
   et de l'application. Lancer `npm --prefix frontend run verify:engine`.
2. Injecter en privé `NOVLEARN_STAGING_READONLY_DSN`,
   `NOVLEARN_PRODUCTION_READONLY_DSN` et `NOVLEARN_CATALOGUE_REVIEWER`.
   Lancer `node scripts/prepare-production-catalogue.mjs`. La lecture SQL
   sélectionne le pointeur actif conjointement à son parent, puis la
   révision `published` exacte, sans RPC d'export `ready`. La qualification
   vérifie les empreintes, les identités, les dépendances, la définition et
   la génération/projection aux graines 0, 1, 42, 123, 4294967295. Un
   écart arrête la génération entière. Sous Windows, préparer `.local`
   avec des ACL privées avant la génération (le mode POSIX ne règle pas
   les ACL NTFS). Ne jamais afficher ou joindre le fichier privé ; le
   script refuse d'écraser un manifeste existant.
3. **Blocage constaté** : 111/111 définitions locales correspondent à
   l'empreinte ordonnée des définitions publiées lues en staging et passent
   `validateDefinition` sous Engine 0.2.3 ; 109/111 s'instancient aux cinq
   graines. Les deux autres échouent à chaque graine (code `unsupported`).
   Les deux blocages concernent la réponse attendue d'un ensemble : une
   racine imbriquée dont la sérialisation convertit une racine d'un rationnel
   en puissance (1/2), et une exponentielle dont l'exposant exact contient
   un radical et n'est pas rationnel. Le format versionné n'est pas en
   cause. Pour retrouver les révisions sans afficher leurs données, lancer
   `node scripts/prepare-production-catalogue.mjs --diagnose-historical` :
   le rapport privé sous `.local` contient les identifiants, graines et
   chemins d'erreur, mais pas les énoncés ni les réponses. Ce mode ne génère
   jamais de manifeste d'import.
   Une piste de correction Engine a été préparée dans une copie locale
   du tag 0.2.3. Elle admet l'écriture équivalente d'une racine lorsque
   son radicand est prouvé non négatif et compare les exponentielles
   exactes admises par injectivité. Cette copie ne remplace pas le paquet
   officiel : pour garder les définitions publiées inchangées, publier et
   intégrer un artefact Engine qualifié et distinct du 0.2.3 actuel avant
   de régénérer le manifeste.
   Faire qualifier les corrections côté éditorial/Engine dans un travail
   séparé, puis réauditer les versions explicitement publiées et le
   périmètre. Ne pas exclure les deux exercices ni importer leur révision
   `ready`. La garde de provenance actuelle exige la révision historique
   1 : tout changement de version demande une décision et une qualification
   du nouveau lot, pas le relâchement silencieux de la garde. Aucun manifeste
   d'application réel n'a été généré.
4. La [recette SQL synthétique](../supabase/tests/run_production_bootstrap_pglite.mjs)
   se rejoue depuis la racine :
   `node supabase/tests/run_production_bootstrap_pglite.mjs`.
   Elle teste 111 exercices synthétiques, pilote puis lot complet,
   rejouabilité, conflit d'empreinte, rollback, conservation de l'activité,
   refus de données privées sous `anon` et `authenticated`, fermeture de
   l'ancien lecteur et refus de supprimer une séquence partagée.
   Les suites existantes PGlite cible et runtime RLS passent aussi.
   Pour rejouer la même recette sur PostgreSQL 17, créer une base **vide et
   jetable** de nom `novlearn_bootstrap_test_<suffixe>` sur le PostgreSQL
   local, et lancer la même commande avec `NOVLEARN_BOOTSTRAP_TEST_DSN`
   (URL `postgresql:` sur `127.0.0.1`, rôle `postgres`). La recette SQL
   a également passé sur PostgreSQL 17.11 et, sur ce socle, le client HTTP
   anonyme PostgREST 14.18 a reçu les 111 en-têtes sans accès aux définitions,
   corrections ni RPC legacy.
5. La [recette intégrée locale](../supabase/tests/README.md) a depuis été
   rejouée avec PostgreSQL 17.11, PostgREST 14.18 et le host Engine 0.2.3
   vérifié. Le modèle historique conserve les liens, permet le rejeu
   après archivage et le contrat de transfert source → cible → reçu
   passe sur les RPC réelles avec des données synthétiques. Pour une
   révision suivante, deux sessions PostgreSQL distinctes utilisant la
   même inspection produisent un seul reçu et un refus `40001`. Sur les 111
   exercices **synthétiques** importés, les parcours d'entraînement,
   d'invité sans récompense, de DS avec reçu idempotent, de réservation et
   génération de duel, et la lecture publique des flashcards passent.
   L'identité de connexion est injectée dans le test ; les parcours
   appellent les vrais services de recette.
6. Avant d'appliquer, refaire la recette sur une copie **isolée et
   représentative** du schéma Production, avec données d'activité
   synthétiques, PostgREST et le host Engine 0.2.3. Rejouer l'ancien code réel
   sur l'état intermédiaire, puis le candidat sur le lot qualifié : utilisateur
   connecté, invité (aucune récompense), DS, flashcards, réservations et
   rejeu de duel, redirection sans Realtime, lecture et revue de feedback Admin
   et refus pour un non-admin. Confirmer le passage d'une prochaine
   révision `ready` via l'importateur canonique avec le catalogue réel.
   Les tests applicatifs locaux (184 backend,
   158 frontend dont le repli de duel sans événement, 66 duel ; compilation
   duel passée) ne remplacent pas cette
   recette intégrée, qui n'est pas validée.

## Ordre opératoire (responsable uniquement, après levée des blocages)

1. Valider le manifeste et son SHA-256 hors journal. Capturer l'inventaire,
   les ACL précédentes, les pointeurs et les agrégats
   [d'activité](../supabase/proposals/catalogue-production/audit_activity.sql).
   Préparer une restauration **générale** testée du projet / PITR et
   relever le point de reprise. Confirmer l'absence de consommateurs Claude
   hors inventaire. Ne créer aucun export dédié de cette table.
2. Fermer les nouveaux démarrages, écritures de catalogue, tentatives,
   invitations et réservations, puis arrêter les tâches qui écrivent sur les
   tables contrôlées. Laisser finir les duels et sessions sur leurs processus
   d'origine avant de remplacer les lecteurs ; ne jamais recréer une manche
   à partir de la version active. Si une session ne peut ni terminer ni
   reprendre sur un snapshot vérifié, garder la fenêtre fermée jusqu'à
   résolution. Geler aussi les écritures Auth/profil/feedback si elles
   entrent dans le périmètre de restauration ; sinon documenter comment
   conserver et réappliquer chaque écriture postérieure au point de reprise.
3. Dans [les propositions SQL](../supabase/proposals/catalogue-production/),
   installer `001`, `002`, `003`, puis
   [la capacité cible canonique](../supabase/migrations/20261112123000_catalogue_sync_target.sql),
   puis `004` à `007`. Contrôler chaque transaction et son diff de schéma
   sans réconcilier le journal à l'aveugle. Garder les sélections durcies
   désactivées et `exercises.content` intact. Vérifier les anciens lecteurs,
   les déclencheurs, les ACL Admin et l'absence de version ajoutée à
   une ancienne tentative.
4. Le bootstrap diffère de l'import atomique futur : ce dernier remappe la
   définition et laisse PostgreSQL allouer l'UUID cible. Pour la reprise
   exactement identique, appeler avec des **paramètres liés**
   `SELECT novlearn_admin_private.apply_catalogue_bootstrap($1::jsonb,$2::text,$3::text)`
   sous le rôle opérateur `postgres`, avec les champs `manifest`, `sha256`
   de l'enveloppe et la phase. Ne pas loguer les valeurs des paramètres ou
   erreurs détaillées. Commencer par `pilot` (taxonomie + un exercice, plus
   petit ID) ; comparer l'activité, contrôler UUID, empreinte, dépendances et
   test de lecture sur le pilote. Puis `full` avec **le même** manifeste,
   contrôler les 111 pointeurs et le reçu, comparer l'activité et tester
   le rejeu du lot. En cas de réponse perdue, relire le reçu privé par
   phase et empreinte ; pas de second manifeste pour remplacer un lot
   incertain. Aucun journal d'édition ne passe d'un projet à l'autre.
5. Après la recette complète, appliquer `008` pour fermer l'accès public à
   `content` et au RPC historique qui le renvoie, sans supprimer les
   données. Aligner le mode durci des trois services avec le runtime SQL.
   Vérifier les lectures métadonnées et les refus via PostgREST, pas seulement
   via SQL. Ne rouvrir qu'après correspondance exacte des reçus et
   des agrégats, zéro fuite, disponibilité du host qualifié, succès de tous les
   parcours ci-dessus et aucun duel/session legacy bloqué. Les publications
   ordinaires reprennent ensuite avec `atomic-catalogue-target-v1` et ses
   propres reçus, indépendants du bootstrap.
6. `090_drop_exercises_claude.sql` est une transaction **séparée** avec
   `DROP … RESTRICT` ; tout autre objet dépendant, y compris d'une séquence
   partagée, fait annuler la transaction. Ne pas exécuter sur Staging.
   `099_retire_legacy_content.sql` est une opération ultérieure distincte :
   vérifier les clients anciens, RPC, exports et plans de retour. Réconcilier
   le RPC historique avant de supprimer la colonne ; le script s'arrête s'il
   existe encore.

## Retour arrière

- **Échec avant commit d'une phase** : rollback transactionnel, comparer le
  reçu et les contrôles avant de retenter. Une erreur de la phase complète
  ne retire pas un pilote déjà confirmé.
- **Après commit, avant réouverture** : maintenir le gel, vérifier qu'aucune
  écriture ni réservation nouvelle n'a été admise. Restaurer le point
  général éprouvé de pré-transition (ou une inverse qualifiée incluant les
  données, métadonnées, ACL, RPC et flags), puis relancer l'ancien code et
  contrôler tous les agrégats. La conservation de `content` seule ne remet
  pas les en-têtes ni les droits dans leur état initial.
- **Après réouverture** : geler à nouveau, isoler une copie de l'état courant
  et recenser les nouvelles écritures par domaine et les versions réservées.
  Privilégier une correction en avant ou un retour de lecteurs compatible
  avec les versions, sans supprimer les nouvelles lignes ni les réassigner.
  Si restauration nécessaire, réconcilier et rejouer les écritures
  postérieures sur une copie, préserver FK et identités, valider les
  agrégats et les parcours, puis seulement basculer. Ne pas sortir de
  maintenance en cas d'écriture impossible à récupérer. Le retour après
  `090` relève de la sauvegarde générale, pas d'un export dédié Claude.
