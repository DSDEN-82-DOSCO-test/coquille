# Annuaire

Annuaire des établissements du département, centralisé dans un document Grist, mis à jour chaque année depuis data.gouv.fr, repris par les autres documents Grist grâce à un widget et téléchargeable en .xlsx par lien personnalisé.

## Contenu

- `grist/structure.json` : création de toutes les tables du document central en un appel ; `grist/donnees-initiales.json` : lignes de `Parametres` et `Dispositifs`.
- `grist/*.csv` : modèles des tables du document central (`Parametres`, `Annuaire`, `Regroupements`, `Relations`, `Dispositifs`, `Exports_Presets_`, `Cibles`, `Journal_sauvegardes`).
- `n8n/maj-annuelle.json` : mise à jour annuelle (1er septembre, 3 h) de `Annuaire` et du rattachement daté des écoles à leur circonscription (`Relations`).
- `widget/` : widget personnalisé Grist installé dans chaque document cible (publié par GitHub Pages).
- `reglages/` : page de réglages du document central (widget lié à `Parametres`) : saisie contrôlée des paramètres et importation manuelle depuis l'API.
- `exports/` : page de gestion des modèles d'export .xlsx du document central (widget lié à `Exports_Presets_`).
- `destinataires/` : second widget de la même page, lié à `Exports_Destinataires_` : adresses auxquelles envoyer un modèle.
- `n8n/envoi-export.json` : envoi par e-mail du lien personnel d'export d'un destinataire.
- `copier-lien/` : widget du document central qui copie le lien d'export de la ligne sélectionnée.
- `n8n/cloture-relations.json` : clôture automatique du lien précédent quand une relation commence.
- `n8n/flux-cible.json` : fournit l'annuaire au widget d'une cible, sur présentation de son jeton.
- `n8n/envoi-lien.json` : envoi par e-mail du lien personnel du widget et des étapes d'installation.
- `n8n/suivi-cibles.json` : relance et désactivation annuelles des cibles inactives.
- `n8n/export-xlsx.json` : lien de téléchargement .xlsx paramétré par `Exports_Presets_`.

## Sources

API tabulaire data.gouv.fr, sans clé :
- établissements ouverts : ressource `b22f04bf-64a8-495d-b8bb-d84dbc4c7983` (Annuaire de l'éducation) ;
- établissements fermés : ressource `8cc21ef1-911a-46c9-9145-a865f320be48`.

## Mise en place

1. Créer les tables dans la console d'API de Grist (menu du compte > « Console API », connecté avec son compte) :
   - `POST /docs/{docId}/tables` : coller `grist/structure.json` (remplacer `URL_WEBHOOK_EXPORT` par l'URL du webhook `export-xlsx`) ;
   - `POST /docs/{docId}/tables/Parametres/records` puis `.../Dispositifs/records` : coller les blocs de `grist/donnees-initiales.json` ;
   - régler « Afficher la colonne » des références : `UAI` pour `Regroupements.UAI_support`, `Relations.UAI_mere` et `UAI_fille`, `Code` pour `Relations.Regroupement` et `Annuaire.Dispositifs`.

   Tables et colonnes créées (référence ; import CSV possible en secours) :

| Table | Colonnes | Type |
|---|---|---|
| Parametres | `Code_departement`, `Prefixe_UAI`, `Mail_expediteur`, `Mail_reponse`, `Domaines_mail`, `Url_widget`, `UAI_exclus` | Texte |
| Parametres | `Seuil_sauvegarde_jours` | Entier |
| Parametres | `Date_observation` | Date (vide : aujourd'hui) |
| Parametres | `Temoin_sauvegarde` (à ajouter) | Formule : voir « Sauvegardes » |
| Parametres | `Import_demande` | Booléen (coché par la page de réglages) |
| Parametres | `Import_etat` | Choix : Demandé, En cours, Terminé, Erreur |
| Parametres | `Import_date` | Date et heure |
| Parametres | `Import_bilan` | Texte (écrit par n8n) |
| Annuaire | `UAI`, `Code_postal`, `Code_INSEE`, `Circonscription_UAI`, `Tel_API` | Texte |
| Annuaire | `Mail_IEN`, `Mail_CPC_num`, `Mail_secretaire_circo`, `Mail_CPE` | Texte (contacts cachés) |
| Annuaire | `Contacts_caches_ok` (à ajouter) | Formule : voir « Contacts cachés » |
| Annuaire | `Degre` | Choix : 1D, 2D, N/A |
| Annuaire | `Type_etab` | Choix : Ecole, Collège, Lycée, Médico-social, Social, Pénitentiaire, Administratif, À classer |
| Annuaire | `Etat` / `Source` | Choix : Ouvert, Fermé / API, manuelle |
| Annuaire | `Categorie_manuelle` | Booléen |
| Annuaire | `Latitude`, `Longitude` | Numérique |
| Annuaire | `UAI_valide` (à ajouter) | Formule : `len($UAI or "") == 8 and $UAI[:7].isdigit() and $UAI[7].isupper()` |
| Annuaire | `Nom_concatene` (à ajouter, libellé « Nom concaténé ») | Formule : voir ci-dessous |
| Annuaire | `Ouvert_obs`, `Circonscription_obs`, `Regroupements_obs` (à ajouter) | Formules : voir « Lecture à une date » |
| Annuaire | `Date_ouverture`, `Date_fermeture`, `Date_maj` | Date (`DD/MM/YY`) |
| Annuaire | `Patronyme`, `Sigle`, `Cle_tri` | Formules (voir `grist/structure.json`) |
| Sigles | `Nature`, `Sigle` | Texte |
| Regroupements | `Code`, `Nom`, `MCS_origine` | Texte |
| Regroupements | `Type_regroupement` | Choix : RPI, RPC, RASED |
| Regroupements | `UAI_support` | Référence → Annuaire (afficher `UAI`) |
| Regroupements | `Date_debut`, `Date_fin` | Date |
| Regroupements | `Code_valide` (à ajouter) | Formule : voir « Regroupements » |
| Regroupements | `Actif_obs` (à ajouter) | Formule : voir « Lecture à une date » |
| Relations | `UAI_mere`, `UAI_fille` | Référence → Annuaire (afficher `UAI`) |
| Relations | `Regroupement` | Référence → Regroupements (afficher `Code`) |
| Relations | `Type_relation` | Choix : Circonscription, RPI, RPC, RASED, Rattachement collège, Rattachement lycée, SEGPA, SEP |
| Relations | `Date_debut`, `Date_fin` | Date |
| Relations | `MCS_origine` | Texte |
| Relations | `Relation_valide` (à ajouter) | Formule : voir « Relations » |
| Relations | `Active_obs` (à ajouter) | Formule : voir « Lecture à une date » |
| Dispositifs | `Code`, `Libelle` / `Actif` | Texte / Booléen |
| Annuaire | `Dispositifs` | Référence multiple → Dispositifs (afficher `Code`) |
| Exports | `Actif`, `Avec_contacts`, `D1`, `D2`, `Medico_social`, `Social`, `Penitentiaire`, `Administratif`, `Public`, `Prive` | Booléen |
| Exports | `Expire_le` | Date |
| Exports | `Jeton` | Formule à l'ajout d'une ligne : `UUID()` |
| Exports | `X` | Formule : `$Medico_social or $Social or $Penitentiaire or $Administratif` |
| Cibles | `Actif`, `Envoyer_modele`, `Contacts_caches` | Booléen |
| Cibles | `Modele_envoye_le`, `Dernier_appel`, `Relance_le` | Date |
| Cibles | `Jeton` | Formule à l'ajout d'une ligne : `UUID()` |
| Cibles | `Statut` (à ajouter) | Formule : voir « Table Cibles » |
| Cibles | `Bouton_envoi` (à ajouter) | Formule : `{"button": "Envoyer le lien", "description": "Envoie au contact le lien du widget", "actions": [["UpdateRecord", "Cibles", $id, {"Envoyer_modele": True}]]}` |
| Journal_sauvegardes | `Date` / `Statut` | Date / Choix : Réussie, Échec |
| Journal_sauvegardes | `Fichiers`, `Detail` | Texte |

   `Exports_Presets_.Lien` : `"<URL du webhook>?t=" + $Jeton`. `Jeton` (Exports_Presets_, Cibles) et `Lien` sont en gris. Pour copier un lien d'un clic, ajouter le widget personnalisé `copier-lien/` lié à `Exports_Presets_` (accès en lecture, colonne associée `Lien`). Valeurs par défaut conseillées : `D1`, `D2`, `Public`, `Prive` cochés. En import CSV : `Regroupements` avant `Relations`, `Code` en Texte, lignes d'exemple à supprimer.
2. Renseigner `Parametres` : `Code_departement` sur 3 caractères (ex. `082`, `02A`) ; `Prefixe_UAI`, 3 premiers chiffres des UAI du département (ex. `082`, `620` pour la Corse-du-Sud, `720` pour la Haute-Corse) ; adresse d'expédition et adresse de réponse du gestionnaire (fonctionnelles, la seconde reçoit aussi le bilan annuel) ; domaines de messagerie autorisés, séparés par des virgules ; adresse publique du widget ; seuil d'alerte du témoin de sauvegarde, en jours (8 conseillé) ; `Date_observation` vide, sauf pour consulter le réseau à une autre date.
3. Dans les paramètres du document, créer un webhook Grist : table `Cibles`, événements `add` et `update`, colonne de déclenchement `Envoyer_modele`, URL du webhook du workflow `envoi-lien`. Créer un webhook pour l'importation manuelle : table `Parametres`, événement `update`, colonne de déclenchement `Import_demande`, URL du webhook « Webhook Grist Parametres » du workflow `maj-annuelle`. Créer un autre webhook : table `Relations`, événements `add` et `update`, sans colonne de déclenchement, URL du webhook du workflow `cloture-relations`.
4. Importer les workflows dans n8n, choisir les identifiants Grist (lecture pour les lectures, éditeur pour les écritures), remplacer `ID_DOCUMENT_CENTRAL` par l'identifiant du document central et les chemins des webhooks par des UUID. Reporter le chemin du webhook `flux-cible` dans `widget/widget.js` et l'origine de publication du widget dans l'option CORS de ce webhook.


### Page de réglages

Ajouter une page avec un widget personnalisé, URL `<racine GitHub Pages>/Annuaire/reglages/`, lié à la table `Parametres`, accès complet. La page affiche les paramètres par rubrique, les contrôle avant enregistrement (format du code département, des adresses, des UAI, des domaines, de l'URL) et donne l'état de la dernière importation.

Le bouton « Importation manuelle depuis l'API » (avec confirmation) coche `Import_demande` ; le webhook Grist déclenche `maj-annuelle`, qui relit la demande dans Grist, la décoche (« En cours »), puis écrit « Terminé » et un bilan, ou « Erreur » et le message. L'importation automatique du 1er septembre écrit le même compte rendu. Sans compte rendu après 45 minutes, la page le signale.

### Formule `Nom_concatene`

Format « COMMUNE - Sigle Patronyme - UAI », par exemple « MONTAUBAN - E.M.PU Françoise Dolto - 0820224Y », « MONTAUBAN - IEN Montauban - 0820037V » ou « LÉOJAC - E.P.PU - 0820157A » sans patronyme. Sans patronyme reconnu, le sigle est suivi du `Nom` complet. Pas de commune pour le type Administratif. `Nom_court` (« Nom court ») : « Sigle Patronyme », par exemple « E.M.PU Françoise Dolto » ; `Nom_court_commune` (« Nom court (avec commune) ») : « E.M.PU Françoise Dolto (MONTAUBAN) », ou « Sigle COMMUNE » sans patronyme. `Nom_concatene` et `Circonscription` s'appuient sur `Nom_court`.

```python
import re, unicodedata
nom = ($Nom or "").strip()
cle = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
sp = "PR" if ($Secteur or "").lower().startswith("priv") else "PU"
regles = [
  (r"ecole maternelle", "E.M." + sp),
  (r"ecole elementaire", "E.E." + sp),
  (r"ecole primaire", "E.P." + sp),
  (r"lycee professionnel", "LP"),
  (r"lycee polyvalent", "LPO"),
  (r"lycee( general et technologique| general| technologique)?", "LYC"),
  (r"college", "CLG"),
]
sigle = ""
if len(cle) == len(nom):
  for motif, s in regles:
    m = re.match(motif + r"( publique?| privee?)?\b", cle)
    if m:
      sigle, nom = s, nom[m.end():].strip(" -")
      break
milieu = " ".join(x for x in [sigle, nom] if x)
texte = " - ".join(x for x in [($Commune or "").strip().upper(), milieu] if x)
return "%s (%s)" % (texte, $UAI) if texte and $UAI else texte or $UAI or ""
```

## Table Annuaire

Ordre d'affichage : trier la vue sur `Cle_tri` (masquée) = degré (1D, 2D, N/A), secteur (public, privé, vide), type (école, collège, lycée, médico-social, pénitentiaire, social, administratif), commune, patronyme, sigle, UAI. Le widget et l'export suivent le même ordre.

- `Commune` : nom officiel du COG (API Découpage administratif, d'après `Code_INSEE`), en capitales accentuées.
- `Patronyme` (formule) : nom propre extrait de `Nom` ; `Sigle` (formule) : d'après `Nature`, table `Sigles` (à compléter si une nature n'a pas de sigle). Écoles : E.P. (ou E.P.A.) si `Classes_maternelles` et `Classes_elementaires` (colonnes de l'API) sont cochées, d'après « École primaire » dans `Nom` à défaut ; suffixe collé PU ou PR pour E.M., E.E., E.P. (pas pour les écoles d'application). 2D privé : « PR » après le sigle (CLG PR, LP PR…). Privé hors contrat : « HC » en plus.
- Dates au format JJ/MM/AA (`DD/MM/YY`) dans toutes les colonnes Date.

Une ligne par UAI (format `0000000A` ; les lignes sans UAI valide sont ignorées par les workflows).

- `Source = API` : ligne mise à jour automatiquement.
- `Source = manuelle` : établissement absent de l'API (circonscriptions du 2d degré, services de la DSDEN, SESSAD, CMPP…), jamais modifié par les workflows.
- `Contact_mail_gest` : saisi à la main, jamais écrasé. Adresse fonctionnelle uniquement.
- Contacts cachés, saisis à la main et jamais écrasés : `Mail_IEN`, `Mail_CPC_num`, `Mail_secretaire_circo` (circonscriptions), `Mail_CPE` (établissements du 2d degré). Jamais dans les exports .xlsx ; transmis par le widget aux seules cibles dont `Contacts_caches` est coché. Voir « Contacts cachés ».
- `Dispositifs` : saisis à la main (REP, REP+, UPE2A, ULIS, DAR, UEEA, UEMA, moins de 3 ans…), choisis parmi la table `Dispositifs` que l'on complète librement ; jamais écrasés et transmis aux cibles sous forme de codes séparés par des virgules.
- `Commentaire` : annotation saisie à la main (Texte), jamais écrasée, transmise aux cibles par le widget (pas dans l'export .xlsx) : rien de confidentiel.
- `Degre` et `Type_etab` sont calculés automatiquement ; cocher `Categorie_manuelle` pour conserver une correction.
- Circonscriptions du 1er degré : la mise à jour crée leur ligne d'après les écoles (`Nature = CIRCONSCRIPTION`, type Administratif) ; une circonscription qui n'a plus d'école passe à `Etat = Fermé` (date du passage, à corriger au besoin). Une circonscription déjà fermée avant la mise en service (ex. `0820903L`) se saisit à la main (`Source = manuelle`, `Etat = Fermé`, `Date_fermeture`).
- `Circonscription_UAI` et `Circonscription` donnent le rattachement actuel ; l'historique est dans `Relations`. `Circonscription` est une formule : le `Nom_court` de la circonscription.
- Fermetures : un établissement déjà présent qui figure dans la liste des fermés passe à `Etat = Fermé` avec sa `Date_fermeture` ; un établissement fermé absent est ajouté (`Etat = Fermé`, sans circonscription), pour l'historique. Aucune ligne n'est supprimée.
- Exclusions : établissements d'enseignement supérieur (natures 400 à 499) et UAI listés dans `Parametres.UAI_exclus` (séparés par des virgules) ne sont ni ajoutés ni mis à jour ; une ligne déjà présente se supprime à la main.

## Regroupements

Une ligne par RPI, RPC ou RASED, identifié par son code RAMSESE (`Code`), distinct de l'UAI. Le code commence par `Prefixe_UAI` :

| Type | Format | Exemple (082) |
|---|---|---|
| RASED | préfixe + 2 chiffres (5 caractères) | `08206` |
| RPI, RPC | préfixe + 3 chiffres (6 caractères) | `082001` |

Les secteurs et districts scolaires de RAMSESE ne sont pas repris. Un code n'est jamais saisi dans une colonne `UAI` : l'annuaire reste limité aux UAI à 8 caractères. `UAI_support` : école siège, facultative. `Date_debut` et `Date_fin` bornent l'existence du regroupement (fin vide : en cours). `MCS_origine` : référence de la mesure de carte scolaire qui a créé la ligne (vide si saisie manuelle).

Formule de `Code_valide` :

```python
dep = Parametres.lookupOne().Prefixe_UAI or ""
n = {"RASED": 2, "RPI": 3, "RPC": 3}.get($Type_regroupement)
c = $Code or ""
fin_ok = not ($Date_debut and $Date_fin and $Date_fin < $Date_debut)
doublon = len(Regroupements.lookupRecords(Code=$Code)) > 1
return bool(n and len(dep) == 3 and dep.isdigit() and len(c) == 3 + n and c.startswith(dep) and c[3:].isdigit() and fin_ok and not doublon)
```

Contrôle équivalent pour les workflows et pages (JavaScript) : `new RegExp('^' + dep + (type === 'RASED' ? '\\d{2}' : '\\d{3}') + '$')`, où `dep` est `Prefixe_UAI`, après vérification qu'il fait 3 chiffres. Une ligne dont `Code_valide` est faux est ignorée par les workflows.

## Relations

Une ligne par lien, rattachée à l'établissement concerné (`UAI_fille`) :

- RPI, RPC, RASED : `Regroupement` renseigné, `UAI_mere` vide. Le type doit être celui du regroupement.
- Rattachement collège ou lycée, SEGPA, SEP : `UAI_mere` renseigné (collège ou lycée), `Regroupement` vide.
- Circonscription : `UAI_mere` = circonscription, `Regroupement` vide. Lignes tenues par la mise à jour annuelle pour les écoles (voir ci-dessous).

`Date_debut` et `Date_fin` bornent le lien (lecture à une date d'observation) ; `MCS_origine` comme dans `Regroupements`. Avant toute écriture automatique, n8n cherche une ligne de même clé (`UAI_fille`, `Type_relation`, `Regroupement` ou `UAI_mere`, `Date_debut`) : si elle existe, il s'y rattache sans créer de doublon ; si seule la date diffère, il alerte le gestionnaire sans rien écraser.

Formule de `Relation_valide` :

```python
dates_ok = not ($Date_debut and $Date_fin and $Date_fin < $Date_debut)
if $Type_relation in ("RPI", "RPC", "RASED"):
  lien_ok = bool($Regroupement) and not $UAI_mere and $Regroupement.Type_regroupement == $Type_relation and $Regroupement.Code_valide
else:
  lien_ok = bool($UAI_mere) and not $Regroupement
# Deux liens de même type ne se chevauchent pas pour un même établissement
def chevauche(r):
  return (not r.Date_fin or not $Date_debut or r.Date_fin >= $Date_debut) and (not $Date_fin or not r.Date_debut or $Date_fin >= r.Date_debut)
seul = not any(chevauche(r) for r in Relations.lookupRecords(UAI_fille=$UAI_fille, Type_relation=$Type_relation) if r.id != $id)
return bool($UAI_fille and $UAI_fille.UAI_valide and lien_ok and dates_ok and seul)
```

### Historique des circonscriptions

À chaque passage, pour chaque école ouverte (`Source = API`) :

- lien en cours ou déjà programmé vers la circonscription de l'API : rien ;
- sinon le lien en cours reçoit `Date_fin` = veille du passage et un nouveau lien commence le jour du passage ;
- première fois : lien sans `Date_debut`, donc valable aussi pour le passé ;
- école fermée : son lien en cours se termine à `Date_fermeture` ;
- un lien dont la fin a été saisie à la main n'est pas modifié par la mise à jour annuelle.

### Clôture automatique (toutes relations)

À chaque ajout ou modification d'une ligne de `Relations` ayant une `Date_debut` (saisie manuelle, MCS ou mise à jour annuelle), le workflow `cloture-relations` :

- si c'est le lien le plus récent et qu'il n'a pas de fin : met `Date_fin` = veille de son début sur le lien précédent de même type du même établissement (fin vide ou postérieure) ;
- si un lien plus récent existe déjà (saisie d'historique) et qu'il n'a pas de fin : lui met `Date_fin` = veille du début du lien suivant.

Il ne relit que les identifiants reçus et n'écrit que `Date_fin`.

Historique antérieur (redécoupages passés) : fixer `Date_debut` du lien actuel, puis ajouter les liens anciens avec leur date de début (la fin est calculée) (l'UAI de la circonscription fermée doit exister dans `Annuaire`). Un chevauchement rend les deux lignes invalides.

## Lecture à une date

`Parametres.Date_observation` (vide : aujourd'hui) fixe la date de lecture, par exemple le 1er septembre d'une année scolaire passée.

`Active_obs` (Relations) :

```python
d = Parametres.lookupOne().Date_observation or TODAY()
return bool($Relation_valide and (not $Date_debut or $Date_debut <= d) and (not $Date_fin or $Date_fin >= d))
```

`Actif_obs` (Regroupements) :

```python
d = Parametres.lookupOne().Date_observation or TODAY()
return bool($Code_valide and (not $Date_debut or $Date_debut <= d) and (not $Date_fin or $Date_fin >= d))
```

`Ouvert_obs` (Annuaire, Booléen) :

```python
d = (Parametres.lookupOne().Date_observation or TODAY()).isoformat()
o = str($Date_ouverture or "")[:10]
f = str($Date_fermeture or "")[:10]
return (not o or o <= d) and (not f or f > d)
```

`Circonscription_obs` (Annuaire, Texte) :

```python
r = [x for x in Relations.lookupRecords(UAI_fille=$id, Type_relation="Circonscription") if x.Active_obs]
return r[0].UAI_mere.Nom_court if r else ""
```

`Regroupements_obs` (Annuaire, Texte) :

```python
r = Relations.lookupRecords(UAI_fille=$id)
return ", ".join(sorted(x.Regroupement.Code for x in r if x.Regroupement and x.Active_obs and x.Regroupement.Actif_obs))
```

Ces colonnes restent dans le document central : le widget transmet l'état actuel.

## Contacts cachés

Adresses directes, souvent nominatives : à masquer dans les vues du document central et à réserver aux gestionnaires par une règle d'accès Grist sur ces quatre colonnes (lecture : propriétaires et compte de service en lecture). Formule de `Contacts_caches_ok` (Booléen, à mettre en rouge quand faux) :

```python
import re
dom = [d.strip().lower() for d in (Parametres.lookupOne().Domaines_mail or "").split(",") if d.strip()]
def ok(m):
  return not m or bool(re.match(r"^[A-Za-z0-9._%+-]{1,64}@([A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,})$", m)) and m.split("@")[1].lower() in dom
circo = ($Nature or "") == "CIRCONSCRIPTION" or $Type_etab == "Administratif"
mails_circo = [$Mail_IEN, $Mail_CPC_num, $Mail_secretaire_circo]
return all(ok(m) for m in mails_circo + [$Mail_CPE]) and (circo or not any(mails_circo)) and ($Degre == "2D" or not $Mail_CPE)
```

Le widget d'une cible qui perd l'autorisation vide ces colonnes à sa mise à jour suivante.

## Export .xlsx

Une ligne de `Exports_Presets_` par destinataire ; communiquer la valeur de `Lien`.

- `Avec_contacts` : ajoute téléphone, mail et contacts saisis.
- `D1`, `D2` : 1er et 2d degré. `X` (automatique) : établissements hors degré, selon les types cochés (`Medico_social`, `Social`, `Penitentiaire`, `Administratif`).
- `Public`, `Prive` : secteurs.
- `Ouverts`, `Fermes` : établissements ouverts, fermés ou les deux (colonnes `Etat` et `Date_fermeture` dans le fichier).
- Décocher `Actif` ou dépasser `Expire_le` rend le lien inutilisable (réponse 404).

Page de gestion : widget personnalisé, URL `<racine GitHub Pages>/Annuaire/exports/`, lié à la table `Exports_Presets_`, accès complet. Elle affiche soit la liste des modèles (nom, contenu, état), soit le formulaire d'un modèle. « Nouveau modèle d'export » ouvre un formulaire prérempli des valeurs conseillées ; la ligne n'est créée qu'au clic sur « Créer le modèle ». Elle modifie le contenu et l'expiration, copie le lien, télécharge le fichier, renouvelle le jeton (l'ancien lien cesse de fonctionner) et supprime un lien, avec confirmation pour ces deux dernières actions. Elle remplace le widget `copier-lien/`.

### Destinataires des exports

Noms des tables : « Exports (Presets) » (identifiant `Exports_Presets_`) et « Exports (Destinataires) » (identifiant `Exports_Destinataires_`) ; widgets et workflows utilisent l'identifiant.

Table `Exports_Destinataires_` : `Export` (Référence vers `Exports_Presets_`, le modèle), `Mail`, `Actif`, `Jeton` (UUID), `Lien` (formule : adresse du modèle avec le jeton du destinataire), `Envoyer`, `Envoye_le`. Chaque adresse a son propre lien, désactivable ou renouvelable sans toucher aux autres ; le contenu du fichier et l'expiration suivent le modèle. Le workflow d'export accepte le jeton du modèle ou celui d'un destinataire actif.

Widget personnalisé, URL `<racine GitHub Pages>/Annuaire/destinataires/`, à ajouter sur la même page que les exports, lié à `Exports_Destinataires_`, accès complet : choix du modèle, ajout d'adresses en lot (contrôlées, doublons ignorés), sélection puis Envoyer le lien, Activer / désactiver, Renouveler le lien, Supprimer (confirmation pour l'envoi, le renouvellement et la suppression). Envoyer coche `Envoyer` ; un webhook Grist (table `Exports_Destinataires_`, événements `add` et `update`, colonne de déclenchement `Envoyer`) déclenche `envoi-export`, qui relit tout dans Grist, envoie le lien (copie à `Mail_reponse`), puis décoche la case et date l'envoi.

## Table Cibles

Une ligne par document Grist qui utilise l'annuaire. Le central n'a aucun accès à ces documents : c'est le widget de la cible qui vient chercher l'annuaire.

| Colonne | Rôle |
|---|---|
| `Actif` | décoché : le lien du widget ne fonctionne plus |
| `Nom` | libellé libre |
| `Mail_contact` | adresse (fonctionnelle de préférence) qui reçoit le lien |
| `Jeton` | UUID propre à la cible, contenu dans son lien |
| `Envoyer_modele` | mis à vrai par le bouton d'action ; remis à faux après envoi |
| `Modele_envoye_le` | date du dernier envoi du lien |
| `Dernier_appel` | date du dernier appel du widget |
| `Relance_le` | date de la dernière relance pour inactivité |
| `Contacts_caches` | coché : le widget reçoit aussi les contacts cachés |

Formule de `Statut` :

```python
if not $Actif:
  return "Désactivée"
if not $Dernier_appel:
  return "Jamais connectée"
if (TODAY() - $Dernier_appel).days > 365:
  return "Inactive"
return "Active"
```

Liaison d'un nouveau document : créer la ligne avec `Nom` et `Mail_contact`, cocher `Actif`, puis cliquer sur le bouton d'action « Envoyer le lien » (widget personnalisé Bouton d'action lié à `Cibles`, colonne `Bouton_envoi`). Le contact reçoit son lien personnel (`Url_widget#t=Jeton`) et les étapes : ajouter une page avec un widget personnalisé, coller le lien, accorder l'accès complet. Le widget ne crée aucune table d'office : la cible choisit, sous « Ajouter : », un ou plusieurs annuaires, chacun dans sa table : établissements ouverts et fermés (`Annuaire_etablissements`), ouverts (`Annuaire_etablissements_ouverts`), fermés (`Annuaire_etablissements_fermes`). Colonnes et libellés définis dans `COLONNES` de `widget.js` : `Tel_API` → Téléphone, `Mail_API` → Email établ, `Contact_mail_gest` → Email gest, contacts cachés → Email IEN, CPC num, Secr. Circo, VieSco, seulement pour une cible autorisée ; chaque table présente est mise à jour à chaque ouverture de la page. Les tables « ouverts » et « fermés » retirent les établissements qui ont changé d'état (une référence vers une ligne retirée devient vide) ; la table complète ne retire jamais de ligne. `Commentaire` reprend les annotations du gestionnaire central destinées aux cibles (ex. « Établissement labellisé en 2025 ») : rien de confidentiel ni de nominatif. Les colonnes ajoutées par l'utilisateur ne sont jamais modifiées. L'ordre des colonnes est fixé à la création de la table : pour l'appliquer à une table existante, la supprimer puis relancer le widget.

Suivi annuel : le 1er juillet, les cibles sans appel depuis 12 mois sont relancées par e-mail ; le 31 août, celles restées sans appel sont désactivées. Le gestionnaire reçoit un bilan. La suppression des lignes reste manuelle ; pour réactiver une cible, recocher `Actif`.

## Sauvegardes

Le document central est sauvegardé par le workflow de sauvegarde commun aux documents Grist des différents sujets :

- chaque dimanche à 2 h, document complet (.grist) et export .xlsx déposés sur le Nuage apps.education.fr (compte dédié, dossier non partagé) ;
- conservation : toutes les sauvegardes de moins d'un mois, puis une par mois jusqu'à 12 mois ;
- chaque passage ajoute une ligne à `Journal_sauvegardes` ; un échec est signalé par e-mail à l'administrateur ;
- test de restauration chaque trimestre dans un document de test.

Pas de copie de secours pour les gestionnaires : les données publiques se rechargent depuis data.gouv.fr et chaque cible garde ses tables d'annuaire. La sauvegarde protège les saisies manuelles, `Cibles` et `Exports_Presets_`, qui contiennent des jetons : le dossier du Nuage n'est jamais partagé.

Formule de `Temoin_sauvegarde` (mettre la cellule en rouge quand elle ne commence pas par « Dernière ») :

```python
ok = [r.Date for r in Journal_sauvegardes.all if r.Statut == "Réussie" and r.Date]
if not ok:
  return "Aucune sauvegarde"
d = max(ok)
txt = "Dernière sauvegarde réussie le " + d.strftime("%d/%m/%Y")
return "En retard : " + txt.lower() if (TODAY() - d).days > $Seuil_sauvegarde_jours else txt
```

Restauration : importer le .grist comme nouveau document, vérifier, puis reporter son identifiant dans les workflows n8n.

## Sécurité

- Contacts cachés : exclus des exports .xlsx, transmis au seul widget des cibles autorisées.
- Aucun accès aux documents cibles : le widget lit l'annuaire et écrit uniquement dans sa propre table.
- Webhook du flux cible : lecture seule, jeton UUID actif requis, transmis dans le corps de la requête (jamais dans l'URL) ; CORS limité à l'origine du widget ; exécutions réussies non conservées.
- Widget : jeton lu dans l'ancre de l'URL (non transmis à l'hébergeur), politique de sécurité du contenu restrictive, données contrôlées (UAI, types, longueur) et affichées sans HTML.
- Webhook d'envoi du lien : n'utilise que les identifiants de lignes reçus, relit tout depuis Grist et n'envoie qu'aux domaines autorisés.
- Webhook d'export, en lecture seule, accessible uniquement avec un jeton UUID actif et non expiré ; jeton révocable dans Grist ; exécutions réussies non conservées.
- Webhook d'importation manuelle : contenu ignoré, la demande est relue dans Grist ; la case est décochée dès le début du traitement.
- Page de réglages : aucune donnée hors du document central, valeurs contrôlées avant écriture.
- Clés Grist uniquement dans les identifiants n8n.
- Valeurs vérifiées avant écriture (format UAI, code département, liste fermée de colonnes) ; cellules commençant par `= + - @` neutralisées dans l'export.
- Sauvegarde : identifiant n8n dédié, en lecture sur le document et en écriture sur `Journal_sauvegardes` seulement (règle d'accès Grist).
