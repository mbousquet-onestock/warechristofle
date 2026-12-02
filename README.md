# Christofle – Orchestration par vague

Extension OneStock (UI extension) pour préparer et lancer des vagues de commandes vers l'entrepôt.
Basée sur le template [Flaschenpost](https://github.com/mbousquet-onestock/Flaschenpost) : même sécurité, même
récupération des commandes, même design system OneStock.

## Écrans

1. **Stratégies** : liste des stratégies d'orchestration, avec le nombre de commandes / unités qu'elles prendraient
   maintenant. Boutons *Orchestration manuelle* et *Nouvelle stratégie* ; par stratégie : *Préparer la vague*,
   modifier, dupliquer, supprimer, réordonner (glisser ou Alt + flèches).
2. **Sélection des commandes** (création / modification de stratégie, et orchestration manuelle) :
   - conditions sur la commande : statut de ligne, date de création (relative J-n ou dates fixes), canal de vente,
     type de commande, transporteur, pays de destination, n° de commande, client, nombre de lignes, nombre d'unités,
     champs *information* (commande, client, destination, transporteur) ; ET dans un groupe, OU entre groupes ;
   - conditions sur les lignes : article, point de stock, quantité, informations article ; option *commandes
     complètes uniquement* ;
   - règles de priorité (date, canal / type / transporteur / pays dans un ordre personnalisé, nb de lignes, nb
     d'unités, champ information) ;
   - taille de la vague (max commandes, max unités) et aperçu en direct.
3. **Commandes de la vague** : liste des commandes sélectionnées par priorité. Retrait (unitaire ou en masse),
   ajout de commandes chargées (en tête ou en fin, avec indication éligible / hors critères), priorité modifiable
   (saisie du rang, glisser-déposer, flèches, *mettre en premier*), inclusion / exclusion ligne par ligne.
   *Lancer la vague* enregistre la vague et, si un statut après lancement est paramétré, passe chaque ligne à ce
   statut dans OneStock par ordre de priorité (`PATCH /v3/line_item_groups/{id}`).
4. **Paramétrage** (masqué) : l'onglet après *Vagues* est invisible tant qu'on ne le survole pas ; `?settings` dans
   l'URL l'ouvre directement. Source de données, environnement + site ID, **utilisateur et mot de passe API**
   (jeton demandé par `POST /login`), statuts de lignes à récupérer, statut après lancement, purge des vagues.

Onglet **Vagues** : historique des vagues lancées, avec le résultat du changement de statut ligne par ligne.

## Sécurité (reprise du template)

- Les appels OneStock sont faits côté serveur (fonctions Vercel `api/`) ; les identifiants ne vont jamais au navigateur.
- Mot de passe chiffré en AES-256-GCM (`CREDENTIALS_KEY`), jamais renvoyé ; jeton stocké en base et renouvelé sur 401.
- `SETTINGS_ADMIN_KEY` (optionnel) protège la modification du paramétrage et la purge.
- Données isolées par environnement + site ID. Handshake UI extension (`extension_ready` / `onestock_data`) dans `index.html`.
- Pas encore fait (comme dans le template) : vérification serveur de `extension_signature`.

## API

| Fonction | Route OneStock |
|---|---|
| `POST /api/login` | `POST /v3/login` |
| `GET /api/orders` | `GET /v3/orders` filtré sur les statuts de lignes paramétrés (2 000 commandes max) ; champs optionnels (`line_item_groups.endpoint_id`, pays) redemandés sans eux si OneStock les refuse |
| `GET /api/sales-channels` | `GET /v3/sales_channels` |
| `POST /api/items` | `GET /v3/items/{id}` (feature `name`) pour les articles des commandes chargées, libellés gardés 24 h en base |
| `POST /api/waves` | `PATCH /v3/line_item_groups/{id}` pour chaque ligne, si un statut après lancement est paramétré |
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
2. Variables : `CREDENTIALS_KEY`, éventuellement `SETTINGS_ADMIN_KEY` et `VITE_DATA_MODE=dynamic`.
3. Ouvrir l'extension, onglet Paramétrage : choisir *Dynamique*, saisir utilisateur / mot de passe API et les statuts de lignes.

Langue : paramètre `lang` envoyé par OneStock (français et anglais ; `npm run i18n:check` liste les textes non traduits).
