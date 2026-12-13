# Annuaire

Annuaire des établissements du département, centralisé dans un document Grist, mis à jour chaque année depuis data.gouv.fr, propagé vers les autres documents Grist et téléchargeable en .xlsx par lien personnalisé.

## Contenu

- `grist/` : modèles des tables du document central (`Parametres`, `Annuaire`, `Relations`, `Exports`, `Cibles`).
- `n8n/maj-annuelle.json` : mise à jour annuelle (1er septembre, 3 h) de `Annuaire`.
- `n8n/propagation.json` : copie manuelle de `Annuaire` vers les documents listés dans `Cibles`.
- `n8n/export-xlsx.json` : lien de téléchargement .xlsx paramétré par `Exports`.
- `n8n/envoi-modele.json` : envoi automatique par e-mail du modèle .csv de table aux utilisateurs d'un document cible.

## Sources

API tabulaire data.gouv.fr, sans clé :
- établissements ouverts : ressource `b22f04bf-64a8-495d-b8bb-d84dbc4c7983` (Annuaire de l'éducation) ;
- établissements fermés : ressource `8cc21ef1-911a-46c9-9145-a865f320be48`.

## Mise en place

1. Importer les fichiers de `grist/` comme nouvelles tables du document central, puis régler les types :

| Table | Colonnes | Type |
|---|---|---|
| Parametres | `Code_departement`, `Mail_expediteur`, `Mail_reponse`, `Compte_service_mail`, `Domaines_mail` | Texte |
| Annuaire | `UAI`, `Code_postal`, `Code_INSEE`, `Circonscription_UAI`, `Tel_API`, `Contact_tel` | Texte |
| Annuaire | `Degre` | Choix : 1D, 2D, N/A |
| Annuaire | `Type_etab` | Choix : Ecole, Collège, Lycée, Médico-social, Social, Pénitentiaire, Administratif, À classer |
| Annuaire | `Etat` / `Source` | Choix : Ouvert, Fermé / API, manuelle |
| Annuaire | `Categorie_manuelle` | Booléen |
| Annuaire | `Latitude`, `Longitude` | Numérique |
| Annuaire | `UAI_valide` (à ajouter) | Formule : `len($UAI or "") == 8 and $UAI[:7].isdigit() and $UAI[7].isupper()` |
| Relations | `UAI_1`, `UAI_2` | Référence → Annuaire (afficher `UAI`) |
| Relations | `Type_relation` | Choix : RPI, RPC, RASED, Rattachement collège, Rattachement lycée |
| Exports | `Actif`, `Avec_contacts`, `D1`, `D2`, `Medico_social`, `Social`, `Penitentiaire`, `Administratif`, `Public`, `Prive`, `Inclure_fermes` | Booléen |
| Exports | `Expire_le` | Date |
| Exports | `Jeton` | Formule à l'ajout d'une ligne : `UUID()` |
| Exports | `X` | Formule : `$Medico_social or $Social or $Penitentiaire or $Administratif` |
| Cibles | `Actif`, `Envoyer_modele` | Booléen |
| Cibles | `Modele_envoye_le` | Date |
| Cibles | `Bouton_envoi` (à ajouter) | Formule : `{"button": "Envoyer le modèle", "description": "Envoie le modèle .csv au contact", "actions": [["UpdateRecord", "Cibles", $id, {"Envoyer_modele": True}]]}` |

   Ajouter dans `Exports` une colonne formule `Lien` : `"<URL du webhook>?t=" + $Jeton`. Valeurs par défaut conseillées : `D1`, `D2`, `Public`, `Prive` cochés. Supprimer les lignes d'exemple.
2. Renseigner `Parametres` : `Code_departement` sur 3 caractères (ex. `082`, `02A`) ; adresse d'expédition et de réponse (fonctionnelles) ; adresse du compte de service Grist utilisé par n8n ; domaines de messagerie autorisés pour l'envoi du modèle, séparés par des virgules.
3. Dans les paramètres du document, créer un webhook Grist : table `Cibles`, événements ajout et mise à jour, colonne « prêt » `Envoyer_modele`, URL du webhook du workflow `envoi-modele`.
4. Importer les workflows dans n8n, choisir les identifiants Grist (lecture pour les lectures, éditeur pour les écritures), remplacer `ID_DOCUMENT_CENTRAL` par l'identifiant du document central et les chemins des webhooks par des UUID.

## Table Annuaire

Une ligne par UAI (format `0000000A` ; les lignes sans UAI valide sont ignorées par les workflows).

- `Source = API` : ligne mise à jour automatiquement.
- `Source = manuelle` : établissement absent de l'API (circonscriptions du 2d degré, services de la DSDEN, SESSAD, CMPP…), jamais modifié par les workflows.
- `Contact_mail_etab`, `Contact_mail_gest`, `Contact_tel` : saisis à la main, jamais écrasés. Adresses fonctionnelles uniquement.
- `Degre` et `Type_etab` sont calculés automatiquement ; cocher `Categorie_manuelle` pour conserver une correction.
- Fermetures : un établissement déjà présent qui figure dans la liste des fermés passe à `Etat = Fermé` avec sa `Date_fermeture`. Aucune ligne n'est supprimée.

## Relations

Une ligne par lien entre deux établissements (`UAI_1` → `UAI_2`) : écoles en RPI / RPC, RASED, rattachement collège ou lycée.

## Export .xlsx

Une ligne de `Exports` par destinataire ; communiquer la valeur de `Lien`.

- `Avec_contacts` : ajoute téléphone, mail et contacts saisis.
- `D1`, `D2` : 1er et 2d degré. `X` (automatique) : établissements hors degré, selon les types cochés (`Medico_social`, `Social`, `Penitentiaire`, `Administratif`).
- `Public`, `Prive` : secteurs. `Inclure_fermes` : établissements fermés.
- Décocher `Actif` ou dépasser `Expire_le` rend le lien inutilisable (réponse 404).

## Table Cibles

| Colonne | Rôle |
|---|---|
| `Actif` | la cible est traitée si coché |
| `Nom` | libellé libre |
| `Doc_id` / `Table_id` | document et table à alimenter |
| `Mail_contact` | adresse (fonctionnelle de préférence) qui reçoit le modèle |
| `Envoyer_modele` | mis à vrai par le bouton d'action ; remis à faux après envoi |
| `Modele_envoye_le` | date du dernier envoi |

Liaison d'un nouveau document : créer la ligne avec `Nom` et `Mail_contact`, puis cliquer sur le bouton d'action « Envoyer le modèle » (widget personnalisé Bouton d'action lié à `Cibles`, colonne `Bouton_envoi` ; `Envoyer_modele` peut rester masquée). Le contact reçoit un .csv (en-têtes + une ligne d'exemple) et les étapes : importer le fichier comme nouvelle table, partager le document en Éditeur avec le compte de service, renvoyer l'identifiant du document et le nom de la table. Renseigner alors `Doc_id`, `Table_id`, cocher `Actif` et lancer la propagation.

Toutes les cibles reçoivent le même format : toutes les colonnes de `Annuaire` sauf `Source`, `Categorie_manuelle` et `UAI_valide`, établissements fermés compris (filtrables par `Etat`). La table cible doit contenir ces colonnes, sans les renommer ; elle peut en avoir d'autres. Les profils sur mesure sont réservés à l'export .xlsx. L'identifiant éditeur n8n doit avoir accès au document cible.

## Sécurité

- Webhook d'envoi du modèle : n'utilise que les identifiants de lignes reçus, relit tout depuis Grist et n'envoie qu'aux domaines autorisés.
- Webhook d'export, en lecture seule, accessible uniquement avec un jeton UUID actif et non expiré ; jeton révocable dans Grist ; exécutions réussies non conservées.
- Clés Grist uniquement dans les identifiants n8n.
- Valeurs vérifiées avant écriture (format UAI, code département, identifiants de document et de table, liste fermée de colonnes) ; cellules commençant par `= + - @` neutralisées dans l'export.
