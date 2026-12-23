# Absentéisme

Pages web externes de l'outil de gestion de l'absentéisme et de l'obligation scolaire, reliées à Grist via n8n. Lot 1 : signalement de niveau 1 et son traitement. Les lots suivants ajoutent leurs tables et colonnes.

## Contenu

- `grist/structure.json` : création de toutes les tables du document en un appel.
- `grist/donnees-initiales.json` : lignes de `Parametres`, `Missions` et `Listes_valeurs`. Aucune donnée nominative.
- `grist/structure-depot-pdf.json` : module facultatif (lot 0), table `Depots_PDF` du dépôt de l'ancien PDF par les écoles.
- `depot-fiche.html` : page de dépôt de la fiche PDF par les écoles. `lecture-pdf.js` lit la fiche dans le navigateur.
- `nivsup.html` : page de relance (niveaux 2 et 3), indiquée dans le récépissé. Page d'attente jusqu'au lot 2.
- `config.js` : adresses des webhooks n8n, seul fichier différent entre TEST et PROD.
- `n8n/reception-pdf.json` : réception du fichier envoyé par la page.
- `n8n/import-pdf.json` : lecture des PDF déposés et création des dossiers (lot 0).
- `n8n/dossier-recepisse.json` : dossier PDF de l'élève et récépissé envoyé à l'établissement.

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
| Depots_PDF (facultative) | PDF déposé | Journal des dépôts : résultat, rejet, points à vérifier, dossier créé, fratrie proposée |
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
6. Annuaire : dans le document central, créer un preset nommé exactement `etablissements` (1D, 2D, public, privé, ouverts et fermés, téléphone et e-mail, contacts supplémentaires), puis un accès au widget pour ce document. Le widget remplit la table `Annuaire_etablissements` déjà créée.
7. Règles d'accès : voir ci-dessous, avant tout partage du document.

## Dépôt des PDF (lot 0, 1er degré)

L'école dépose la fiche PDF remplie à l'écran sur `depot-fiche.html`, sans identifiant. La page contrôle le fichier et affiche un récapitulatif avant l'envoi. n8n recontrôle le fichier, l'enregistre dans `Depots_PDF`, puis lit la fiche et crée le dossier, son signalement de niveau 1, les absences et les responsables légaux. Le résultat est écrit dans `Depots_PDF`.

1. Comptes de service Grist : un compte Lecteur et un compte Éditeur, réservés à ce document. Le document leur est partagé, et chacun a sa ligne dans `Gestionnaires` (degré `Tous`, actif).
2. n8n : importer `n8n/reception-pdf.json` et `n8n/import-pdf.json`. Renseigner l'identifiant du document dans « Contrôler le fichier » et « Extraire ids », et un UUID différent comme chemin de chaque webhook. Créer deux identifiants « Header Auth » (`Authorization` : `Bearer <clé>`), limités au domaine de Grist : lecture pour les nœuds « Lire » et « Télécharger », écriture pour les nœuds « Créer », « Enregistrer », « Marquer », « Réunir » et « Supprimer ».
3. Grist : dans les réglages du document, créer un webhook sur `Depots_PDF`, à l'ajout et à la mise à jour, avec `Resultat` et `Fratrie_decision` dans « Filtrer les changements dans ces colonnes » et « Colonne de déclenchement » vide, vers l'adresse de production du webhook de `import-pdf.json`.
4. Page : mettre l'adresse de production du webhook de `reception-pdf.json` dans `config.js`, et l'origine de la page dans « Allowed Origins » de ce webhook.

- La page n'envoie qu'un fichier à la fois, sous un nom neutre. n8n accepte 60 dépôts par heure au plus, et ne renvoie aucune information sur les dossiers existants.
- Rejetés, avec un motif : fiche scannée ou imprimée, autre PDF, PDF protégé, fichier de plus de 10 Mo, plusieurs fichiers, école, nom, prénom ou date de naissance manquants.
- « Doublon probable » : fichier déjà importé, ou élève ayant déjà un dossier dans l'année. Rien n'est créé.
- INE : repris s'il est pré-rempli par l'école et au bon format, sinon complété par le gestionnaire.
- `Remarques` : ce que le gestionnaire doit compléter ou vérifier dans le dossier créé.
- Fratrie : si un responsable légal a déjà un dossier dans l'année à la même adresse, `Fratrie_proposee` cite ce dossier. « Validée » réunit les responsables communs en une seule ligne de `Personnes`, rattachée à chaque dossier ; un téléphone ou un e-mail différent est noté dans `Remarques`, sans être repris. « Rejetée » ne change rien.
- Relancer une ligne : remettre `Resultat` à « À traiter ».
- Seul le niveau 1 est importé.
- n8n n'enregistre aucune exécution de ces workflows, qui contiendrait des données d'élèves.

## Signalement en ligne (niveau 1, 1er et 2nd degré)

L'établissement remplit `signalement.html` en cinq étapes, sans identifiant : établissement, élève ou fratrie, responsables légaux et personnes en charge, absences, validation. L'ancienne fiche PDF peut pré-remplir le formulaire ; elle est lue dans le navigateur et n'est pas envoyée. `n8n/formulaire.json` fournit l'annuaire à l'ouverture, recontrôle l'envoi, crée un dossier par élève avec des personnes communes, puis appelle le récépissé.

1. n8n : importer `n8n/formulaire.json`. Renseigner l'identifiant du document dans « Contrôler la demande » et « Contrôler l'envoi », un UUID différent comme chemin de chaque webhook, l'origine de la page dans « Allowed Origins », les identifiants Grist (lecture pour « Lire », écriture pour « Créer » et « Annuler ») et l'identifiant du workflow du récépissé.
2. Page : mettre l'adresse de production des deux webhooks dans `config.js`.

- Règles de saisie : `controles.js`, repris tel quel dans le nœud « Valider ». Modifier les deux ensemble.
- Lien personnel : créé au premier signalement de l'établissement (`Liens_etablissements`), rappelé dans le récépissé. Il présélectionne l'établissement, sans autre donnée. Pour le révoquer, supprimer sa ligne : un nouveau lien est créé au signalement suivant.
- Communes : suggestions de geo.api.gouv.fr, qui ne reçoit que le nom tapé et le code du département (`Parametres.Code_departement`). Celles du département viennent d'abord, puis les plus proches de l'établissement. n8n vérifie le code INSEE ; sinon `Personnes.Commune_hors_liste` est cochée.
- Responsable légal à l'étranger : ni adresse, ni téléphone, ni courrier postal, e-mail obligatoire (`Personnes.Vit_a_l_etranger`). Lien de parenté « Autre » : la précision est enregistrée à la suite, « Autre : cousine ».
- Téléphone : 10 chiffres, enregistrés sous la forme `05 00 00 00 00`.
- Limites : 8 élèves par envoi, 40 par établissement et 300 au total par jour. Un second envoi identique dans la journée ne crée rien.
- La page n'affiche jamais de numéro de dossier ni l'existence d'un dossier : tout passe par la boîte de l'établissement. Un élève déjà suivi dans l'année apparaît dans `Dossiers.Doublons_probables`.
- Si une écriture échoue, les lignes déjà créées sont retirées et la page conserve la saisie.

## Dossier PDF et récépissé

Après chaque import, n8n fabrique le dossier PDF de l'élève, le rattache à `Dossiers.Dossier_PDF`, puis envoie le récépissé à l'adresse de l'établissement dans l'annuaire, avec copie à l'adresse de secours en cas d'intérim. Le résultat est écrit dans `Signalements.Action_bilan`. `Recepisse_le` est la date du dernier envoi.

1. n8n : importer `n8n/dossier-recepisse.json`, renseigner l'identifiant du document dans « Extraire ids », un UUID comme chemin du webhook, les identifiants Grist et SMTP. Le publier, puis reporter son identifiant dans le nœud « Envoyer le récépissé » de `import-pdf.json`.
2. Grist : compléter `Parametres` (`Nom_DSDEN`, `Academie`, `Mail_expediteur`, adresse « ne pas répondre » du compte SMTP). « Répondre à » est toujours l'adresse du gestionnaire actif du degré, à défaut `Missions.Mail_fonctionnel`, puis un gestionnaire `Tous` ; sans aucune adresse, rien n'est envoyé. « Dossier suivi par » reprend le premier gestionnaire actif du degré, à défaut du degré `Tous`, ayant un e-mail.
3. Grist : créer un webhook sur `Signalements`, à la mise à jour, avec `Action` dans « Filtrer les changements dans ces colonnes », vers l'adresse de production du webhook.

- Le PDF reprend la présentation de la fiche de signalement d'origine ; ses cadres grandissent avec le texte. Mise en page : `dossierPdf` dans « Préparer le dossier ». Logo et polices Marianne : `pdf/charte.json`, lu en ligne par « Lire la charte » (adresse à adapter en PROD). S'il est indisponible, rien n'est envoyé et `Action_bilan` l'indique.
- Objet et texte de l'e-mail : nœud « Rédiger l'e-mail ». L'adresse de relance est `nivsup.html?numdos=…`, dans le même dossier que `Parametres.Url_formulaire`.
- Signature de l'e-mail : `Nom`, `Prenom`, `Fonction`, `Service`, `Signature` (texte libre, à défaut `Parametres.Nom_DSDEN`), `Telephone` du gestionnaire qui suit le dossier, puis l'adresse « Répondre à ». `Image_signature`, facultative : PNG ou JPEG de 300 Ko au maximum, sinon ignorée. Elle remplace alors la signature en texte, conservée comme texte de remplacement.
- Renvoyer un dossier : choisir « Renvoyer le dossier » dans `Signalements.Action`. Le PDF est refait avec les données à jour.
- En TEST (`ENV` dans « Préparer le dossier »), seuls les établissements fictifs listés reçoivent un e-mail. Pour un autre établissement, le PDF est créé mais rien n'est envoyé. En PROD, mettre `ENV` à `PROD`.
- Les coordonnées d'une personne en charge ne figurent jamais dans le dossier PDF.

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
