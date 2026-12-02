# Christofle – Orchestration par vague

Extension OneStock (UI extension) pour préparer et lancer des vagues de commandes vers l'entrepôt.
Basée sur le template [Flaschenpost](https://github.com/mbousquet-onestock/Flaschenpost) : même sécurité, même
récupération des commandes, même design system OneStock.

## Écrans

1. **Stratégies** : liste des stratégies d'orchestration, avec le nombre de commandes / unités qu'elles prendraient
   maintenant. Boutons *Orchestration manuelle* et *Nouvelle stratégie* ; par stratégie : *Préparer la vague*,
   **planifier**, modifier, dupliquer, supprimer, réordonner (glisser ou Alt + flèches).
   Planification : jours, horaires, fuseau horaire. À chaque horaire, la vague est construite (critères + recherche de
   stock) et lancée automatiquement, sans validation (`api/cron.ts`, appelé toutes les 15 minutes par GitHub Actions, mode dynamique).
2. **Sélection des commandes** (création / modification de stratégie, et orchestration manuelle). À gauche les
   commandes à traiter, à droite les points de stock :
   - conditions sur la commande : statut de ligne, date de création (relative J-n ou dates fixes), canal de vente,
     type de commande, transporteur, pays de destination, n° de commande, client, nombre de lignes, nombre d'unités,
     rang de réservation (`reservation_rank` : intervalle alphabétique, renseigné ou vide),
     champs *information* (commande, client, destination, transporteur) ; ET dans un groupe, OU entre groupes ;
   - conditions sur les lignes : article, point de stock, quantité, informations article ; option *commandes
     complètes uniquement* ;
   - règles de priorité (date de création, date de livraison annoncée au client, rang de réservation, canal / type / transporteur / pays dans un ordre personnalisé, nb de lignes, nb
     d'unités, champ information) ;
   - taille de la vague (max commandes, max unités) et aperçu en direct ;
   - **types de stock** comptés dans le stock disponible : tous les types de la configuration du site
     (`GET /configurations`, clé `stock`), plus `on_hand` (stock physique, par défaut) et `in_transit` ; les réservations sont filtrées sur les mêmes types ;
   - **points de stock** (appliqués dans la simulation, une fois les commandes sélectionnées) : soit les points de
     stock saisis, triés par ordre de la liste ou « le plus de stock d'abord », commande complète ou éclatement
     (nombre maximum de points de stock par commande) ; soit un **jeu de règles d'orchestration de l'OMS**
     (`GET /rulesets`) : ses règles sont essayées tour à tour, chacune avec son filtre de points de stock, ses critères
     de tri et son maximum (`max`) de points de stock par commande. L'écran montre comment chaque règle est appliquée
     et signale ce qui ne peut pas être simulé (critère de tri `distance`, partie de filtre inconnue). Commande non
     servie en totalité écartée ou gardée avec les lignes en stock ; stock de sécurité.
3. **Commandes de la vague** : liste des commandes sélectionnées par priorité. Retrait (unitaire ou en masse),
   ajout de commandes chargées (en tête ou en fin, avec indication éligible / hors critères), priorité modifiable
   (saisie du rang, glisser-déposer, flèches, *mettre en premier*), inclusion / exclusion ligne par ligne.
   La colonne *Livraison annoncée* montre la date de livraison promise au client ; le détail montre code et libellé article.
4. **Simulation et validation** (lancement manuel) : commandes envoyées, partielles, écartées ; répartition par point de
   stock ; point de stock et stock disponible de chaque ligne ; suppression d'une commande (la simulation est recalculée). *Valider et lancer* affecte le stock du point de stock à la préparation de
   la commande : pour chaque ligne, par ordre de priorité, `PATCH /v3/line_item_groups/{id}` avec `endpoint_id` (quand
   le point de stock change) et `line_item_group: { from, to }` (si un statut après lancement est paramétré). En exécution planifiée, ce même résultat est lancé automatiquement.
5. **Paramétrage** (masqué) : l'onglet après *Vagues* est invisible tant qu'on ne le survole pas ; `?settings` dans
   l'URL l'ouvre directement. Source de données, environnement + site ID, **utilisateur et mot de passe API**
   (jeton demandé par `POST /login`), statuts de lignes à récupérer, statut après lancement, purge des vagues.

Onglet **Vagues** : historique des vagues lancées, avec le résultat du changement de statut ligne par ligne.

## Sécurité (reprise du template)

- Les appels OneStock sont faits côté serveur (fonctions Vercel `api/`) ; les identifiants ne vont jamais au navigateur.
- Mot de passe chiffré en AES-256-GCM (`CREDENTIALS_KEY`), jamais renvoyé ; jeton stocké en base et renouvelé sur 401.
- `SETTINGS_ADMIN_KEY` (optionnel) protège la modification du paramétrage et la purge.
- Données isolées par environnement + site ID. Handshake UI extension (`extension_ready` / `onestock_data`) dans `index.html`.
- Formes des appels OneStock vérifiées sur la spécification OpenAPI « API interne OneStock ».
- Pas encore fait (comme dans le template) : vérification serveur de `extension_signature`.

## API

| Fonction | Route OneStock |
|---|---|
| `POST /api/login` | `POST /v3/login` |
| `GET /api/orders` | `GET /v3/orders` filtré sur les statuts de lignes paramétrés (2 000 commandes max), avec `line_item_groups.endpoint_id`, `delivery.destination.address` (pays), `reservation_rank`, `sent_delivery_option` (date de livraison annoncée : `eta_end`) et `current_delivery_etas` ; redemandé sans les champs optionnels si OneStock les refuse |
| `GET /api/sales-channels` | `GET /v3/sales_channels` |
| `POST /api/items` | `GET /v3/items` `{ item_ids, features: ["name"], lang, get_total }` par lots de 50, puis `filters.ids` pour les articles manquants ; libellés gardés 24 h en base |
| `GET /api/endpoints` | `GET /v3/endpoints` `{ fields: ["_id", "name", "classification"], type }` — `type` = type de point de stock du paramétrage (ex. `warehouse`) |
| `POST /api/stocks` | `GET /v3/stocks` `{ item_ids, endpoint_ids }` par lots de 100 articles, par type de stock (`type`/`stock_type` ; sans type : `in_transit` pour un bon de commande ou une ETA future, `on_hand` sinon) et `GET /v3/reserved_stocks` `{ filter: { item_ids, endpoint_ids, global: false } }` : stock disponible = stock physique − réservations des autres commandes − stock de sécurité |
| `GET /api/rulesets` | `GET /v3/rulesets`, puis `GET /v3/rulesets/{id}` `{ current_ruleset: true }` pour les règles (réponses non décrites par la spec : lecture tolérante) |
| `GET /api/stock-types` | `GET /v3/configurations` `{ keys: ["stock"] }` : types de stock cherchés sous `stock_types` / `types` de la configuration `stock` (réponse non décrite par la spec) |
| `GET /api/cron` | exécutions planifiées (appel toutes les 15 min par `.github/workflows/scheduled-waves.yml`, en-tête `Authorization: Bearer CRON_SECRET`) |
| `POST /api/waves` | `PATCH /v3/line_item_groups/{id}` pour chaque ligne : `endpoint_id` (affectation au point de stock) et/ou `line_item_group: { from, to }` |
| `GET/PUT /api/config`, `GET/PUT/PATCH/DELETE /api/strategies`, `GET/DELETE /api/waves` | base de données uniquement |

## Lancer

```bash
npm install
npm run dev          # mode statique (commandes d'exemple)
```

Mode dynamique en local : copier `.env.example` en `.env.local`, puis `npm run dev:api` et `npm run dev`.
Ouvrir `http://localhost:3000/?env=qualif&site_id=<site>&settings`.

## Déployer sur Vercel

1. Projet Vercel sur ce dépôt ; Storage → base Postgres (Neon), qui définit `DATABASE_URL`.
2. Variables : `CREDENTIALS_KEY`, `CRON_SECRET` (planification), éventuellement `SETTINGS_ADMIN_KEY` et `VITE_DATA_MODE=dynamic`.
3. Planification : dans GitHub, Settings → Secrets and variables → Actions, créer la variable `APP_URL` (URL du
   déploiement) et le secret `CRON_SECRET` (même valeur que sur Vercel). Le workflow *Scheduled waves* appelle
   `/api/cron` toutes les 15 minutes. (Vercel Cron en plan Hobby n'autorise qu'une exécution par jour : ne pas
   l'ajouter à `vercel.json` hors plan Pro, sinon le déploiement échoue.)
4. Ouvrir l'extension, onglet Paramétrage : choisir *Dynamique*, saisir utilisateur / mot de passe API et les statuts de lignes.

Langue : paramètre `lang` envoyé par OneStock (français et anglais ; `npm run i18n:check` liste les textes non traduits).
