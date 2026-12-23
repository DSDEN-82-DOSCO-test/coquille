# Absentéisme

Pages web externes de l'outil de gestion de l'absentéisme et de l'obligation scolaire, reliées à Grist via n8n. Lot 1 : signalement de niveau 1 et son traitement. Les lots suivants ajoutent leurs tables et colonnes.

## Contenu

- `grist/structure.json` : création de toutes les tables du document en un appel.
- `grist/donnees-initiales.json` : lignes de `Parametres`, `Missions`, `Listes_valeurs` et `Modeles`. Aucune donnée nominative.
- `grist/structure-depot-pdf.json` : module facultatif (lot 0), table `Depots_PDF` pour l'import d'anciens PDF par le gestionnaire.
- `signalement.html` : signalement en ligne de niveau 1. `lecture-pdf.js` y lit l'ancienne fiche PDF, dans le navigateur.
- `depot-fiche.html` : adresse de dépôt de la fiche PDF, qui ouvre `signalement.html?fiche`.
- `nivsup.html` : relance (niveaux 2 et 3) à partir du numéro de dossier, indiquée à l'établissement seulement après l'envoi de l'avertissement ou de la convocation.
- `actualisation.html` : absences actualisées et signalement de niveau 2 ou 3, ouvert par le lien reçu par e-mail.
- `config.js` : adresses des webhooks n8n, seul fichier différent entre TEST et PROD.
- `n8n/import-pdf.json` : lecture des PDF déposés et création des dossiers (lot 0).
- `n8n/fratries.json` : réunit ou écarte une fratrie, sur décision du gestionnaire.
- `n8n/brouillons.json` : brouillons du signalement en ligne, rappel et suppression.
- `n8n/actualisation.json` : lien à usage unique et signalements de niveaux 2 et 3.
- `n8n/dossier-recepisse.json` : dossier PDF, courrier d'avertissement et e-mails (récépissé, alerte, refus, notifications).
- `widgets/` : widgets Grist des gestionnaires, « Fratries », « Signalements à traiter » et « Tableau de bord ».

## Tables

| Table | Une ligne par | Rôle |
|---|---|---|
| Dossiers | élève et année scolaire | Identité, scolarité, numéro de dossier, étape, contrôles |
| Signalements | dossier et niveau | Dates, décision, courrier, notifications |
| Absences | signalement | Demi-journées par mois, de septembre à juillet |
| Fratries | famille et année scolaire | Numéro de fratrie, enfants, suivi ; créée par n8n, sans saisie |
| Personnes | personne | Responsables légaux et personnes en charge, communs aux fratries |
| Annuaire_etablissements | établissement | Remplie par le widget Annuaire, aucune saisie |
| Liens_etablissements | établissement | Jeton du lien « Déposer un nouveau signalement » |
| Liens_actualisation | demande de lien | Jeton valable 24 h pour un seul envoi ; effacée après 48 h |
| Brouillons | brouillon | Saisie inachevée et jeton du lien « Finaliser le signalement », 60 jours au plus |
| Interims | établissement | E-mail de secours en cas d'intérim |
| Depots_PDF (facultative) | PDF déposé | Journal des dépôts : résultat, rejet, points à vérifier, dossier créé |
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
2. `POST /docs/{docId}/tables` : coller `grist/structure.json`, puis `grist/structure-lien-fratrie.json` avec `POST /docs/{docId}/tables/Dossiers/columns` et, pour le dépôt de PDF, `grist/structure-depot-pdf.json` avec `POST /docs/{docId}/tables`.
   Puis `PATCH /docs/{docId}/tables/{tableId}/columns` : coller chaque bloc de `grist/structure-recalcul.json` dans sa table. La création des tables ne retient pas ce réglage, qui recopie l'annuaire quand `UAI` est saisi à la main. Dans un même `PATCH`, toutes les colonnes doivent avoir les mêmes champs, sinon Grist refuse l'ensemble (erreur 400).
3. `POST /docs/{docId}/tables/{tableId}/records` : coller chaque bloc de `grist/donnees-initiales.json` dans sa table.
4. Régler « Montrer la colonne » des références : `NumDos` pour `Signalements.Dossier`, `Absences.Dossier`, `Personnes.Dossiers` et `Depots_PDF.Dossier` ; `Libelle` (nom, prénom, classe, numéro) pour `Dossiers.Fratrie`, `Dossiers.Fratrie_proposee`, `Dossiers.Fratrie_ajout`, `Dossiers.Fratrie_ecartee`, `Dossiers.Fratrie_ref` et `Fratries.Enfants`, et pour `Absences.Signalement`.
5. Compléter `Parametres` et `Missions`, avec des adresses fonctionnelles uniquement.
6. Annuaire : dans le document central, créer un preset nommé exactement `etablissements` (1D, 2D, public, privé, ouverts et fermés, téléphone et e-mail, contacts supplémentaires), puis un accès au widget pour ce document. Le widget remplit la table `Annuaire_etablissements` déjà créée.
7. Règles d'accès : voir ci-dessous, avant tout partage du document.

## Dépôt des PDF (lot 0, 1er degré)

L'école passe par `depot-fiche.html` : sa fiche pré-remplit le signalement en ligne, où elle complète ce que la fiche ne demandait pas (titre, lien de parenté, lieu de vie, personne en charge). Le PDF n'est pas envoyé.

Le gestionnaire peut aussi ajouter des fiches reçues autrement dans `Depots_PDF`. n8n les lit et crée, pour chacune, le dossier, son signalement de niveau 1, les absences et les responsables légaux ; il reste alors à compléter ces informations. Le résultat est écrit dans `Depots_PDF`.

1. Comptes de service Grist : un compte Lecteur et un compte Éditeur, réservés à ce document. Le document leur est partagé, et chacun a sa ligne dans `Gestionnaires` (degré `Tous`, actif).
2. n8n : importer `n8n/import-pdf.json`. Renseigner l'identifiant du document dans « Extraire ids » et un UUID comme chemin du webhook. Créer deux identifiants « Header Auth » (`Authorization` : `Bearer <clé>`), limités au domaine de Grist : lecture pour les nœuds « Lire » et « Télécharger », écriture pour les nœuds « Créer », « Marquer », « Répartir » et « Retirer ».
3. Grist : dans les réglages du document, créer un webhook sur `Depots_PDF`, à l'ajout et à la mise à jour, avec `Resultat` dans « Filtrer les changements dans ces colonnes » et « Colonne de déclenchement » vide, vers l'adresse de production du webhook de `import-pdf.json`.

- Rejetés, avec un motif : fiche scannée ou imprimée, autre PDF, PDF protégé, fichier de plus de 10 Mo, école, nom, prénom ou date de naissance manquants.
- « Doublon probable » : fichier déjà importé, ou élève ayant déjà un dossier dans l'année. Rien n'est créé.
- INE : repris s'il est pré-rempli par l'école et au bon format, sinon complété par le gestionnaire.
- `Remarques` : ce que le gestionnaire doit compléter ou vérifier dans le dossier créé.
- Relancer une ligne : remettre `Resultat` à « À traiter ».
- Seul le niveau 1 est importé.

### Reprise des signalements déjà reçus

1. Joindre toutes les fiches PDF dans une seule ligne de `Depots_PDF` : n8n crée une ligne par fiche, puis retire la ligne de départ. Un signalement papier ou scanné est d'abord recopié dans la fiche PDF interactive.
2. La date du signalement est celle de la fiche. Si la fiche porte une date d'envoi de l'avertissement, le signalement est repris comme accepté et envoyé à cette date.
3. Traiter les lignes « Rejeté » et « Doublon probable », puis compléter chaque dossier d'après `Remarques`.
4. Aucun e-mail ne part à l'import. Une fois le dossier complet, « Renvoyer le dossier » dans `Signalements.Action` l'adresse à l'établissement.

- n8n n'enregistre aucune exécution de ces workflows, qui contiendrait des données d'élèves.

## Signalement en ligne (niveau 1, 1er et 2nd degré)

L'établissement remplit `signalement.html` en cinq étapes, sans identifiant : établissement, élève ou fratrie (même établissement, mêmes responsables légaux, même adresse), responsables légaux et personnes en charge, absences, validation. L'ancienne fiche PDF peut pré-remplir le formulaire ; elle est lue dans le navigateur et n'est pas envoyée. `n8n/formulaire.json` fournit l'annuaire à l'ouverture, recontrôle l'envoi, crée un dossier par élève avec des personnes communes, puis appelle le récépissé.

1. n8n : importer `n8n/formulaire.json`. Renseigner l'identifiant du document dans « Contrôler la demande » et « Contrôler l'envoi », un UUID différent comme chemin de chaque webhook, l'origine de la page dans « Allowed Origins », les identifiants Grist (lecture pour « Lire », écriture pour « Créer », « Rattacher » et « Annuler ») et l'identifiant du workflow du récépissé.
2. Page : mettre l'adresse de production des deux webhooks dans `config.js`.

- Règles de saisie : `controles.js`, repris tel quel dans le nœud « Valider ». Modifier les deux ensemble.
- Lien personnel : créé au premier signalement de l'établissement (`Liens_etablissements`), rappelé dans le récépissé. Il présélectionne l'établissement, sans autre donnée. Pour le révoquer, supprimer sa ligne : un nouveau lien est créé au signalement suivant.
- Communes : suggestions de geo.api.gouv.fr, qui ne reçoit que le nom tapé et le code du département (`Parametres.Code_departement`). Celles du département viennent d'abord, puis les plus proches de l'établissement. n8n vérifie le code INSEE ; sinon `Personnes.Commune_hors_liste` est cochée.
- Responsable légal à l'étranger : ni adresse, ni téléphone, ni courrier postal, e-mail obligatoire (`Personnes.Vit_a_l_etranger`). Lien de parenté « Autre » : la précision est enregistrée à la suite, « Autre : cousine ».
- Téléphone : 10 chiffres, enregistrés sous la forme `05 00 00 00 00`.
- Limites : 8 élèves par envoi, 40 par établissement et 300 au total par jour. Un second envoi identique dans la journée ne crée rien.
- La page n'affiche jamais de numéro de dossier ni l'existence d'un dossier : tout passe par la boîte de l'établissement. Un élève déjà suivi dans l'année apparaît dans `Dossiers.Doublons_probables`.
- Si une écriture échoue, les lignes déjà créées sont retirées et la page conserve la saisie.

### Brouillons

« Enregistrer le brouillon », à partir de l'étape 2, garde la saisie sans la contrôler. L'établissement reçoit par e-mail un lien « Finaliser le signalement », qui reste le même jusqu'à l'envoi. La page n'affiche jamais ce lien. « Poursuivre la saisie » permet de continuer sans l'ouvrir.

1. n8n : importer `n8n/brouillons.json`, renseigner l'identifiant du document dans « Contrôler la demande » et « Jour », un UUID comme chemin du webhook, les identifiants Grist et SMTP. Mettre l'adresse de production dans `config.js` (`brouillon`).
2. Grist : fermer la table `Brouillons` aux gestionnaires par une règle d'accès.

- Le jeton est placé après `#` dans l'adresse : il n'est pas transmis au serveur de la page. Supprimer la ligne dans `Brouillons` désactive le lien.
- La page qui crée un brouillon peut le compléter le jour même grâce à une clé rangée dans `Contenu` (`page`), qui ne permet pas de l'ouvrir. Un enregistrement depuis le lien efface cette clé.
- Chaque jour à 8 h : suppression à 60 jours ; rappel à 15 jours, reporté au premier jour ouvré hors vacances (`Parametres.Zone_vacances`, calendrier de data.education.gouv.fr).
- À l'envoi d'un signalement, `formulaire.json` supprime le brouillon et ceux du même élève dans le même établissement.
- Au plus 10 nouveaux brouillons par établissement et 100 au total par jour. Si l'e-mail ne part pas, rien n'est conservé.
- `ENV` dans « Préparer » : même règle qu'au dossier PDF, seuls les établissements fictifs reçoivent un e-mail en TEST.

### Niveaux 2 et 3

L'établissement saisit le numéro de dossier dans `nivsup.html`. Il reçoit sur sa boîte un lien vers `actualisation.html`, valable 24 h et pour un seul envoi.

1. n8n : importer `n8n/actualisation.json`, renseigner l'identifiant du document dans « Contrôler la demande », deux UUID différents (chemin du webhook, clé du nœud « Empreinte »), le workflow du récépissé, les identifiants Grist et SMTP. Mettre l'adresse de production dans `config.js` (`actualisation`).
2. Grist : fermer la table `Liens_actualisation` aux gestionnaires.

- Le niveau suivant n'est ouvert que si la date d'envoi du dernier courrier est saisie. Sinon, l'e-mail l'explique, sans lien.
- La page distingue seulement un numéro inconnu et une année passée. Aucun nom n'est affiché avant l'ouverture du lien.
- Limites sur 24 h : 20 numéros inconnus par origine, 5 demandes par dossier, 300 au total ; 10 demandes par heure et par origine. L'adresse IP n'est pas conservée, seulement une empreinte, 48 h au plus. Les établissements d'un même réseau partagent la même origine.
- Un mois déjà déclaré garde sa valeur : la correction est notée dans `Absences.Corrections`, à arbitrer par le gestionnaire.
- Frères et sœurs réunis, du même établissement et au même niveau : un signalement par enfant, en un seul envoi.
- Les règles de saisie existent en double, dans `actualisation.js` et le nœud « Préparer » : modifier les deux ensemble.

## Fratries

`Dossiers.Fratrie_proposee` cite les dossiers de la même année ayant un responsable légal de même nom à la même adresse, quels que soient le degré, l'établissement et l'origine du dossier : la famille peut être convoquée une seule fois pour tous ses enfants. Tous les gestionnaires voient les enfants d'une fratrie, quel que soit leur degré : ils font partie du même service. Chacun n'ouvre que les dossiers de son degré. Les personnes en charge ne sont jamais prises en compte. Rien n'est réuni sans décision du gestionnaire et rien n'est montré aux établissements.

Une fratrie réunie est une ligne de `Fratries`, avec un numéro propre (`F-…`), interne au service. Les dossiers y sont rattachés par `Dossiers.Fratrie_ref`. Des enfants signalés ensemble en ligne sont réunis dès l'envoi. Une fratrie sans enfant (`Etat` « Vide ») peut être supprimée.

- `Fratrie_decision` « Réunir » : les responsables communs deviennent une seule ligne de `Personnes`, rattachée à chaque dossier. Un téléphone ou un e-mail différent est noté dans `Fratrie_bilan`, sans être repris.
- « Écarter » : la proposition ne revient plus (`Fratrie_ecartee`).
- « Retirer » : le dossier quitte sa fratrie et garde sa propre copie des responsables. Réduite à un enfant, la fratrie est dissoute.
- Sans proposition, par exemple si les adresses diffèrent, choisir les dossiers dans `Fratrie_ajout`, puis « Réunir ». Sans responsable légal commun, `Fratrie_bilan` le signale.
- `Fratrie_a_traiter` : une seule ligne par famille et par degré, pour les filtres.

Page « Fratries » : une vue « Personnalisée » sur la table `Dossiers`, avec l'adresse de `widgets/fratries.html` et l'accès complet au document. Elle montre les propositions à traiter, les fratries réunies, et permet d'ajouter ou de retirer un enfant. La même adresse suivie de `?vue=propositions` n'affiche que les propositions.

- Le widget agit avec les droits de la personne connectée : les règles d'accès s'appliquent. Il n'écrit que `Fratrie_ajout`, `Fratrie_decision` et `Fratrie_bilan`, puis attend le résultat de n8n. Aucune donnée ne sort de Grist (`connect-src 'none'`).
- Il lit `Dossiers.Fiche`, `Fratrie_fiches`, `Fratrie_communs` et `Fratries.Fiches`. Les enfants de l'autre degré sont visibles dans les propositions et les fratries, mais ni recherchés, ni retirés.

1. n8n : importer `n8n/fratries.json`, renseigner l'identifiant du document dans « Extraire ids », un UUID comme chemin du webhook et les identifiants Grist (lecture pour « Lire », écriture pour « Copier », « Réunir », « Supprimer », « Créer », « Rattacher » et « Noter »).
2. Grist : créer un webhook sur `Dossiers`, à la mise à jour, avec `Fratrie_decision` dans « Filtrer les changements dans ces colonnes », vers l'adresse de production du webhook.

## Dossier PDF et récépissé

Après chaque signalement en ligne, ou avec « Renvoyer le dossier », n8n fabrique le dossier PDF de l'élève, le rattache à `Dossiers.Dossier_PDF`, puis envoie le récépissé à l'adresse de l'établissement dans l'annuaire, avec copie à l'adresse de secours en cas d'intérim. Le récépissé d'un dépôt ne contient pas le PDF : l'établissement le reçoit avec l'e-mail envoyé après validation et envoi du courrier, ou par « Renvoyer le dossier ». Le résultat est écrit dans `Signalements.Action_bilan`. `Recepisse_le` est la date du dernier envoi.

1. n8n : importer `n8n/dossier-recepisse.json`, renseigner l'identifiant du document dans « Extraire ids », un UUID comme chemin du webhook, les identifiants Grist et SMTP. Le publier avant `formulaire.json`, qui l'appelle.
2. Grist : compléter `Parametres` (`Nom_DSDEN`, `Academie`, `Mail_expediteur`, adresse « ne pas répondre » du compte SMTP). « Répondre à » est toujours l'adresse du gestionnaire actif du degré, à défaut `Missions.Mail_fonctionnel`, puis un gestionnaire `Tous` ; sans aucune adresse, rien n'est envoyé. « Dossier suivi par » reprend le premier gestionnaire actif du degré, à défaut du degré `Tous`, ayant un e-mail.
3. Grist : créer un webhook sur `Signalements`, à la mise à jour, avec `Action` dans « Filtrer les changements dans ces colonnes », vers l'adresse de production du webhook.

- Le PDF reprend la présentation de la fiche de signalement d'origine ; ses cadres grandissent avec le texte. Mise en page : `dossierPdf` dans « Préparer le dossier ». Logo et polices Marianne : `pdf/charte.json`, lu en ligne par « Lire la charte » (adresse à adapter en PROD). S'il est indisponible, rien n'est envoyé et `Action_bilan` l'indique.
- Objet et texte de l'e-mail : nœud « Rédiger les e-mails ». Il n'invite pas à relancer : l'établissement ne doit pas le faire avant l'avertissement (niveau 1) ou la convocation (niveau 2). Dans le PDF, l'adresse de relance `nivsup.html` n'apparaît qu'une fois `Date_envoi` saisie pour le dernier niveau ; elle figure, avec `?numdos=…`, dans l'e-mail annonçant l'envoi de l'avertissement.
- Signature de l'e-mail : `Prenom`, `Nom`, `Fonction` et `Service` du gestionnaire qui suit le dossier, `Parametres.Adresse`, son `Telephone`, `Parametres.Site_web`, puis le logo de `pdf/charte.json` en 450 px de large.
- Renvoyer un dossier : choisir « Renvoyer le dossier » dans `Signalements.Action`. Le PDF est refait avec les données à jour.
- En TEST (`ENV` dans « Préparer le dossier »), seuls les établissements fictifs listés reçoivent un e-mail. Pour un autre établissement, le PDF est créé mais rien n'est envoyé. En PROD, mettre `ENV` à `PROD`.
- Les coordonnées d'une personne en charge ne figurent jamais dans le dossier PDF.

## Tableau de bord

Page « Tableau de bord » : une vue « Personnalisée » sur la table `Signalements`, avec l'adresse de `widgets/tableau-de-bord.html` et l'accès complet au document (nécessaire pour lire plusieurs tables ; le widget n'écrit rien).

- Il compte seulement : signalements à traiter, courriers à envoyer, e-mails à relancer, propositions de fratrie. Le traitement se fait sur la page indiquée. Aucun nom d'élève n'est affiché.
- Les règles de comptage sont celles des widgets `signalements.js` et `fratries.js` : les modifier ensemble. Les règles d'accès limitent les compteurs au degré de la personne connectée.
- Dernière sauvegarde réussie : lue dans `Journal_sauvegardes`, signalée au-delà de 8 jours.

## Dossiers suivis

Page « Dossiers suivis » : une vue « Table » native sur `Dossiers`, sans widget, une ligne par élève.

- Tri enregistré : `Nom`, puis `Prenom`. Filtre enregistré : `Etat_dossier` = `Actif`, soit l'année scolaire en cours.
- Colonnes : `Nom`, `Prenom`, `Classe`, `Degre`, `Etablissement`, `Circonscription`, `NumDos`, `Niveau`, `Etape`, `Signale_niveau_1` à `Signale_niveau_3`, `Total_demi_journees`. Masquer les autres : l'export CSV ou Excel de la vue ne reprend que les colonnes visibles, avec le tri et le filtre.
- `Niveau` est le plus haut niveau non refusé. Un dossier dont le seul signalement est refusé reste au niveau 1, avec l'étape « Refusé ».

## Traitement du niveau 1

Page « Signalements à traiter » : une vue « Personnalisée » sur la table `Signalements`, avec l'adresse de `widgets/signalements.html` et l'accès complet au document. Le widget agit avec les droits de la personne connectée et n'envoie aucune donnée hors de Grist. Il écrit la décision et `Action` ; n8n (`dossier-recepisse.json`, même webhook que « Renvoyer le dossier ») recontrôle, agit, puis note `Action_bilan`.

1. Nouveau signalement : un e-mail d'alerte, sans nom d'élève, part aux gestionnaires actifs du degré.
2. Une mention signale l'élève qui atteint 16 ans pendant l'année scolaire. Contrôler : INE, « INE vérifié », lieu de vie. L'acceptation reste impossible tant que `Dossiers.Blocages` n'est pas vide.
3. Refuser : motif type ou texte libre, envoyé à l'établissement. Rien n'est envoyé aux responsables légaux.
4. Accepter : le courrier est rattaché à `Signalements.Courrier`, une page par adresse postale en France (les responsables légaux d'un même domicile partagent leur page). Un élève = un courrier, même dans une fratrie. Il exige `Parametres.Signataire_nom` et `Signataire_fonction` (`Delegation_signature` facultative).
5. Saisir la date d'envoi du courrier signé : l'établissement reçoit le dossier à jour et le lien de relance ; chaque responsable légal ayant un e-mail reçoit le sien, sans pièce jointe. `Date_relance` se calcule seule.

- Un e-mail non parti apparaît dans « E-mails à relancer » ; seuls les envois manquants repartent.
- En TEST, les e-mails des responsables légaux arrivent dans la boîte fictive de l'établissement, avec un objet « [TEST, pour …] ».
- Textes : table `Modeles`, par `Code` et `Degre` (le degré exact l'emporte sur « Tous »). Un modèle absent ou un champ inconnu bloque l'action, avec le motif dans `Action_bilan`.

| Code | Usage |
|---|---|
| AVERTISSEMENT | Courrier, un seul texte avec variantes ; `Objet` n'y est pas imprimé |
| MAIL_AVERTISSEMENT_RL | Responsable légal ayant reçu le courrier |
| MAIL_AVERTISSEMENT_RL_16 | Responsable légal d'un élève hors instruction obligatoire |
| MAIL_AVERTISSEMENT_RL_SANS_COURRIER | Responsable légal à l'étranger ou sans adresse complète |
| MAIL_AVERTISSEMENT_ETAB, MAIL_REFUS | Établissement |
| MAIL_ALERTE | Gestionnaire |

- Champs : `{eleve}`, `{ne}` (né ou née), `{naissance}`, `{classe}`, `{etablissement}`, `{lieu_scolaire}` (« l'école X de Y »), `{mail_as}` (`Mail_AS_secteur` de l'annuaire, écoles seulement ; s'il est vide pour une école en REP, l'action est bloquée), `{numdos}`, `{niveau}`, `{demi_journees}`, `{date_signalement}`, `{date_decision}`, `{date_envoi}`, `{date_relance}`, `{motif}`, `{lien_relance}`, et `{civilite}` pour les responsables légaux. Aucun champ ne donne accès aux personnes en charge.
- Variantes : `{si REP}…{sinon}…{fin}`, `{sinon}` facultatif, imbrication possible. Cas : `REP` (code REP ou REP+ dans `Dispositifs`), `1D`, `2D`, `16+` (hors instruction obligatoire, sans sanction pénale).
- Mise en forme : ligne vide entre les paragraphes, `- ` pour une liste, `**gras**` ; dans les e-mails seulement, `## ` pour un titre et `[texte]({lien_relance})`.
- Mise en page du courrier : `courrierPdf` dans « Préparer le dossier ». `POSITION_ADRESSE` place l'adresse du destinataire en bas à gauche (`bas`) ou dans la fenêtre de l'enveloppe (`fenetre`). Police Liberation Sans (mêmes dimensions qu'Arial, licence OFL) dans `pdf/charte.json`, clé `courrier`.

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
| Annuaire_etablissements, Fratries, Journal_sauvegardes | `user.Gest.Actif` | Lire |
| Parametres, colonnes `Annee_courante`, `Date_du_jour`, `Derniere_sauvegarde`, `Sauvegarde_en_retard` | `user.Gest.Actif` | Lire |

3. Tous les autres : tout refuser. `Missions`, `Gestionnaires`, `Liens_etablissements`, `Liens_actualisation`, `Brouillons` et le reste de `Parametres` sont donc fermés aux gestionnaires.

Dans les règles spéciales, retirer aux éditeurs la modification de la structure et la copie intégrale du document.

Le partage public du document reste désactivé.
