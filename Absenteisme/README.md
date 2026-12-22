# Absentéisme

Pages web externes de l'outil de gestion de l'absentéisme et de l'obligation scolaire, reliées à Grist via n8n. Lot 1 : signalement de niveau 1 et son traitement. Les lots suivants ajoutent leurs tables et colonnes.

## Contenu

- `grist/structure.json` : création de toutes les tables du document en un appel.
- `grist/donnees-initiales.json` : lignes de `Parametres`, `Missions` et `Listes_valeurs`. Aucune donnée nominative.
- `grist/structure-depot-pdf.json` : module facultatif (lot 0), table `Depots_PDF` du dépôt de l'ancien PDF par les écoles.

## Tables

| Table | Une ligne par | Rôle |
|---|---|---|
| Dossiers | élève et année scolaire | Identité, scolarité, numéro de dossier, étape, contrôles |
| Signalements | dossier et niveau | Dates, décision, courrier, notifications |
| Absences | signalement | Demi-journées par mois, de septembre à juillet |
| Personnes | personne | Responsables légaux et personnes en charge, communs aux fratries |
| Annuaire_etablissements | établissement | Remplie par le widget Annuaire, aucune saisie |
| Liens_etablissements | établissement | Jeton du lien « Déposer un nouveau signalement » |
| Interims | établissement | E-mail de secours en cas d'intérim |
| Depots_PDF (facultative) | PDF déposé | Journal des dépôts : résultat, rejet, dossier créé, fratrie proposée |
| Modeles, Listes_valeurs | modèle, valeur | Textes des envois, liens de parenté, motifs de refus |
| Missions, Gestionnaires | degré, personne | Adresses fonctionnelles, signatures, droits |
| Parametres, Journal_sauvegardes | document, sauvegarde | Réglages et témoin de sauvegarde |

- `Dossiers.NumDos` : calculé à la création d'après le rang de la ligne et `Parametres.Cle_numeros`. Cette clé ne doit jamais être modifiée ni communiquée, sinon l'unicité n'est plus garantie. `Parametres` doit donc être remplie avant le premier dossier.
- `Dossiers.Degre`, `Etablissement`, `Type_etab`, `Secteur`, `Circonscription` : copiés de l'annuaire d'après `UAI`, et conservés si l'établissement en disparaît.
- `Dossiers.Blocages` : ce qui empêche l'envoi de l'avertissement (INE, adresse, lieu de vie). Vide : dossier prêt.
- `Dossiers.Alerte_INE` et `Doublons_probables` : ne citent jamais un dossier de l'autre degré.
- `Dossiers.Hors_instruction` : âge d'au moins 16 ans au dernier jour du dernier mois d'absences.
- `Signalements.Controle` : incohérences à corriger. `Date_relance` : date théorique, avant report au jour ouvré.
- `Signalements.Action` : action demandée par le gestionnaire, traitée par n8n, qui écrit `Action_bilan`.

## Mise en place

1. Créer un document Grist vide, puis ouvrir la console d'API (menu du compte > « Console API »).
2. `POST /docs/{docId}/tables` : coller `grist/structure.json`, puis, pour le dépôt de PDF, `grist/structure-depot-pdf.json` dans un second appel.
3. `POST /docs/{docId}/tables/{tableId}/records` : coller chaque bloc de `grist/donnees-initiales.json` dans sa table.
4. Régler « Afficher la colonne » des références : `NumDos` pour `Signalements.Dossier`, `Absences.Dossier`, `Personnes.Dossiers`, `Dossiers.Fratrie`, `Depots_PDF.Dossier` et `Depots_PDF.Fratrie_proposee` ; `Libelle` pour `Absences.Signalement`.
5. Compléter `Parametres` et `Missions`, avec des adresses fonctionnelles uniquement.
6. Annuaire : dans le document central, créer un preset nommé exactement `etablissements` (1D, 2D, administratif, public, privé, ouverts, téléphone et e-mail, e-mail de gestion), puis un accès au widget pour ce document. Le widget remplit la table `Annuaire_etablissements` déjà créée.
7. Règles d'accès : voir ci-dessous, avant tout partage du document.

## Règles d'accès

Attribut utilisateur `Gest` : table `Gestionnaires`, colonne `Compte`, propriété `Email`. Le compte de service de n8n a lui aussi une ligne dans `Gestionnaires`, avec le degré `Tous`.

Pour chaque table, dans cet ordre (première règle vérifiée appliquée) :

1. `user.Access == OWNER or (user.Gest.Actif and user.Gest.Degre == "Tous")` : tout autoriser.
2. Règle des gestionnaires, selon la table :

| Tables | Condition | Droits |
|---|---|---|
| Dossiers, Signalements, Absences, Interims, Depots_PDF | `user.Gest.Actif and user.Gest.Degre in ["1D", "2D"] and rec.Degre == user.Gest.Degre` | Lire, modifier, créer |
| Personnes | `user.Gest.Actif and user.Gest.Degre in ["1D", "2D"] and user.Gest.Degre in rec.Degres` | Lire, modifier, créer |
| Modeles, Listes_valeurs | `user.Gest.Actif` | Lire, modifier, créer |
| Annuaire_etablissements, Journal_sauvegardes | `user.Gest.Actif` | Lire |
| Parametres, colonnes `Annee_courante`, `Date_du_jour`, `Derniere_sauvegarde`, `Sauvegarde_en_retard` | `user.Gest.Actif` | Lire |

3. Tous les autres : tout refuser. `Missions`, `Gestionnaires`, `Liens_etablissements` et le reste de `Parametres` sont donc fermés aux gestionnaires.

Dans les règles spéciales, retirer aux éditeurs la modification de la structure et la copie intégrale du document.

Le partage public du document reste désactivé.
