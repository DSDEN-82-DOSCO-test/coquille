# Annuaire

Annuaire des établissements du département, centralisé dans un document Grist, mis à jour chaque année depuis data.gouv.fr et propagé vers les autres documents Grist.

## Contenu

- `grist/` : modèles des tables à importer dans le document central (`Parametres`, `Annuaire`, `Cibles`).
- `n8n/maj-annuelle.json` : mise à jour annuelle (1er septembre, 3 h) de la table `Annuaire`.
- `n8n/propagation.json` : copie manuelle de `Annuaire` vers les documents listés dans `Cibles`.

## Sources

API tabulaire data.gouv.fr, sans clé :
- établissements ouverts : ressource `b22f04bf-64a8-495d-b8bb-d84dbc4c7983` (Annuaire de l'éducation) ;
- établissements fermés : ressource `8cc21ef1-911a-46c9-9145-a865f320be48`.

## Mise en place

1. Importer les trois fichiers de `grist/` comme nouvelles tables du document central, puis :
   - passer en type Texte : `Parametres.Code_departement`, `Annuaire.UAI`, `Code_postal`, `Code_INSEE`, `Telephone`, `Circonscription_UAI` ;
   - passer en type Booléen : `Cibles.Actif`, `Cibles.Inclure_fermes`.
2. Renseigner `Parametres.Code_departement` sur 3 caractères (ex. `082`, `02A`).
3. Importer les workflows dans n8n, choisir les identifiants Grist (lecture pour les lectures, éditeur pour les écritures) et remplacer l'identifiant du document central si besoin.

## Table Annuaire

Une ligne par UAI. Colonne `Source` :
- `API` : ligne mise à jour automatiquement ;
- `manuelle` : ligne saisie à la main (circonscriptions du 2d degré, SESSAD, CMPP, services de la DSDEN…), jamais modifiée par le workflow.

Aucune ligne n'est supprimée : un établissement fermé passe à `Etat = Fermé`. Aucune donnée nominative n'est stockée.

## Table Cibles

| Colonne | Rôle |
|---|---|
| `Actif` | la cible est traitée si coché |
| `Nom` | libellé libre |
| `Doc_id` / `Table_id` | document et table à alimenter (la table doit avoir une colonne `UAI`) |
| `Colonnes` | colonnes de l'annuaire à copier, séparées par des virgules (vide = toutes sauf `Source`) |
| `Inclure_fermes` | copier aussi les établissements fermés |

La table cible doit contenir toutes les colonnes demandées. L'identifiant éditeur n8n doit avoir accès au document cible.

## Sécurité

- Aucun webhook : les deux workflows ne se lancent que depuis n8n.
- Clés Grist uniquement dans les identifiants n8n.
- Valeurs vérifiées avant écriture (format UAI, code département, identifiants de document et de table, liste fermée de colonnes).
