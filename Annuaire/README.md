# Annuaire

Annuaire des établissements du département, centralisé dans un document Grist, mis à jour chaque année depuis data.gouv.fr, repris par les autres documents Grist grâce à un widget et téléchargeable en .xlsx par lien personnalisé.

## Contenu

- `grist/` : modèles des tables du document central (`Parametres`, `Annuaire`, `Regroupements`, `Relations`, `Dispositifs`, `Exports`, `Cibles`, `Journal_sauvegardes`).
- `n8n/maj-annuelle.json` : mise à jour annuelle (1er septembre, 3 h) de `Annuaire`.
- `widget/` : widget personnalisé Grist installé dans chaque document cible (publié par GitHub Pages).
- `copier-lien/` : widget du document central qui copie le lien d'export de la ligne sélectionnée.
- `n8n/flux-cible.json` : fournit l'annuaire au widget d'une cible, sur présentation de son jeton.
- `n8n/envoi-lien.json` : envoi par e-mail du lien personnel du widget et des étapes d'installation.
- `n8n/suivi-cibles.json` : relance et désactivation annuelles des cibles inactives.
- `n8n/export-xlsx.json` : lien de téléchargement .xlsx paramétré par `Exports`.

## Sources

API tabulaire data.gouv.fr, sans clé :
- établissements ouverts : ressource `b22f04bf-64a8-495d-b8bb-d84dbc4c7983` (Annuaire de l'éducation) ;
- établissements fermés : ressource `8cc21ef1-911a-46c9-9145-a865f320be48`.

## Mise en place

1. Importer les fichiers de `grist/` comme nouvelles tables du document central, puis régler les types :

| Table | Colonnes | Type |
|---|---|---|
| Parametres | `Code_departement`, `Prefixe_UAI`, `Mail_expediteur`, `Mail_reponse`, `Domaines_mail`, `Url_widget` | Texte |
| Parametres | `Seuil_sauvegarde_jours` | Entier |
| Parametres | `Temoin_sauvegarde` (à ajouter) | Formule : voir « Sauvegardes » |
| Annuaire | `UAI`, `Code_postal`, `Code_INSEE`, `Circonscription_UAI`, `Tel_API`, `Contact_tel` | Texte |
| Annuaire | `Degre` | Choix : 1D, 2D, N/A |
| Annuaire | `Type_etab` | Choix : Ecole, Collège, Lycée, Médico-social, Social, Pénitentiaire, Administratif, À classer |
| Annuaire | `Etat` / `Source` | Choix : Ouvert, Fermé / API, manuelle |
| Annuaire | `Categorie_manuelle` | Booléen |
| Annuaire | `Latitude`, `Longitude` | Numérique |
| Annuaire | `UAI_valide` (à ajouter) | Formule : `len($UAI or "") == 8 and $UAI[:7].isdigit() and $UAI[7].isupper()` |
| Annuaire | `Nom_concatene` (à ajouter, libellé « Nom concaténé ») | Formule : voir ci-dessous |
| Regroupements | `Code`, `Nom`, `MCS_origine` | Texte |
| Regroupements | `Type_regroupement` | Choix : RPI, RPC, RASED |
| Regroupements | `UAI_support` | Référence → Annuaire (afficher `UAI`) |
| Regroupements | `Date_debut`, `Date_fin` | Date |
| Regroupements | `Code_valide` (à ajouter) | Formule : voir « Regroupements » |
| Relations | `UAI_mere`, `UAI_fille` | Référence → Annuaire (afficher `UAI`) |
| Relations | `Regroupement` | Référence → Regroupements (afficher `Code`) |
| Relations | `Type_relation` | Choix : RPI, RPC, RASED, Rattachement collège, Rattachement lycée, SEGPA, SEP |
| Relations | `Date_debut`, `Date_fin` | Date |
| Relations | `MCS_origine` | Texte |
| Relations | `Relation_valide` (à ajouter) | Formule : voir « Relations » |
| Dispositifs | `Code`, `Libelle` / `Actif` | Texte / Booléen |
| Annuaire | `Dispositifs` | Référence multiple → Dispositifs (afficher `Code`) |
| Exports | `Actif`, `Avec_contacts`, `D1`, `D2`, `Medico_social`, `Social`, `Penitentiaire`, `Administratif`, `Public`, `Prive` | Booléen |
| Exports | `Expire_le` | Date |
| Exports | `Jeton` | Formule à l'ajout d'une ligne : `UUID()` |
| Exports | `X` | Formule : `$Medico_social or $Social or $Penitentiaire or $Administratif` |
| Cibles | `Actif`, `Envoyer_modele` | Booléen |
| Cibles | `Modele_envoye_le`, `Dernier_appel`, `Relance_le` | Date |
| Cibles | `Jeton` | Formule à l'ajout d'une ligne : `UUID()` |
| Cibles | `Statut` (à ajouter) | Formule : voir « Table Cibles » |
| Cibles | `Bouton_envoi` (à ajouter) | Formule : `{"button": "Envoyer le lien", "description": "Envoie au contact le lien du widget", "actions": [["UpdateRecord", "Cibles", $id, {"Envoyer_modele": True}]]}` |
| Journal_sauvegardes | `Date` / `Statut` | Date / Choix : Réussie, Échec |
| Journal_sauvegardes | `Fichiers`, `Detail` | Texte |

   Ajouter dans `Exports` une colonne formule `Lien` : `"<URL du webhook>?t=" + $Jeton`. Mettre en gris le texte des colonnes techniques `Jeton` et `Lien` (Exports) et `Jeton` (Cibles). Pour copier un lien d'un clic, ajouter le widget personnalisé `copier-lien/` lié à `Exports` (accès en lecture, colonne associée `Lien`). Valeurs par défaut conseillées : `D1`, `D2`, `Public`, `Prive` cochés. Importer `Regroupements` avant `Relations`, avec `Code` en Texte (sinon le 0 initial disparaît). Supprimer les lignes d'exemple.
2. Renseigner `Parametres` : `Code_departement` sur 3 caractères (ex. `082`, `02A`) ; `Prefixe_UAI`, 3 premiers chiffres des UAI du département (ex. `082`, `620` pour la Corse-du-Sud, `720` pour la Haute-Corse) ; adresse d'expédition et adresse de réponse du gestionnaire (fonctionnelles, la seconde reçoit aussi le bilan annuel) ; domaines de messagerie autorisés, séparés par des virgules ; adresse publique du widget ; seuil d'alerte du témoin de sauvegarde, en jours (8 conseillé).
3. Dans les paramètres du document, créer un webhook Grist : table `Cibles`, événements ajout et mise à jour, colonne « prêt » `Envoyer_modele`, URL du webhook du workflow `envoi-lien`.
4. Importer les workflows dans n8n, choisir les identifiants Grist (lecture pour les lectures, éditeur pour les écritures), remplacer `ID_DOCUMENT_CENTRAL` par l'identifiant du document central et les chemins des webhooks par des UUID. Reporter le chemin du webhook `flux-cible` dans `widget/widget.js` et l'origine de publication du widget dans l'option CORS de ce webhook.


### Formule `Nom_concatene`

Format « COMMUNE - Sigle Nom (UAI) », par exemple « MONTAUBAN - E.M.PU Jules Guesde (0820224Y) » ou « ALBIAS - E.P.PU (0820178Y) » sans nom. Le type d'établissement en tête de `Nom` est remplacé par son sigle ; les autres noms sont repris tels quels.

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

Une ligne par UAI (format `0000000A` ; les lignes sans UAI valide sont ignorées par les workflows).

- `Source = API` : ligne mise à jour automatiquement.
- `Source = manuelle` : établissement absent de l'API (circonscriptions du 2d degré, services de la DSDEN, SESSAD, CMPP…), jamais modifié par les workflows.
- `Contact_mail_etab`, `Contact_mail_gest`, `Contact_tel` : saisis à la main, jamais écrasés. Adresses fonctionnelles uniquement.
- `Dispositifs` : saisis à la main (REP, REP+, UPE2A, ULIS, DAR, UEEA, UEMA, moins de 3 ans…), choisis parmi la table `Dispositifs` que l'on complète librement ; jamais écrasés et transmis aux cibles sous forme de codes séparés par des virgules.
- `Commentaire` : note libre interne (Texte), jamais écrasée et non transmise aux cibles ni dans les exports.
- `Degre` et `Type_etab` sont calculés automatiquement ; cocher `Categorie_manuelle` pour conserver une correction.
- Fermetures : un établissement déjà présent qui figure dans la liste des fermés passe à `Etat = Fermé` avec sa `Date_fermeture`. Aucune ligne n'est supprimée.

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

`Date_debut` et `Date_fin` bornent le lien (lecture à une date d'observation) ; `MCS_origine` comme dans `Regroupements`. Avant toute écriture automatique, n8n cherche une ligne de même clé (`UAI_fille`, `Type_relation`, `Regroupement` ou `UAI_mere`, `Date_debut`) : si elle existe, il s'y rattache sans créer de doublon ; si seule la date diffère, il alerte le gestionnaire sans rien écraser.

Formule de `Relation_valide` :

```python
dates_ok = not ($Date_debut and $Date_fin and $Date_fin < $Date_debut)
if $Type_relation in ("RPI", "RPC", "RASED"):
  lien_ok = bool($Regroupement) and not $UAI_mere and $Regroupement.Type_regroupement == $Type_relation and $Regroupement.Code_valide
else:
  lien_ok = bool($UAI_mere) and not $Regroupement
return bool($UAI_fille and $UAI_fille.UAI_valide and lien_ok and dates_ok)
```

## Export .xlsx

Une ligne de `Exports` par destinataire ; communiquer la valeur de `Lien`.

- `Avec_contacts` : ajoute téléphone, mail et contacts saisis.
- `D1`, `D2` : 1er et 2d degré. `X` (automatique) : établissements hors degré, selon les types cochés (`Medico_social`, `Social`, `Penitentiaire`, `Administratif`).
- `Public`, `Prive` : secteurs. Les établissements fermés sont toujours inclus (colonnes `Etat` et `Date_fermeture`), comme pour les cibles Grist.
- Décocher `Actif` ou dépasser `Expire_le` rend le lien inutilisable (réponse 404).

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

Liaison d'un nouveau document : créer la ligne avec `Nom` et `Mail_contact`, cocher `Actif`, puis cliquer sur le bouton d'action « Envoyer le lien » (widget personnalisé Bouton d'action lié à `Cibles`, colonne `Bouton_envoi`). Le contact reçoit son lien personnel (`Url_widget#t=Jeton`) et les étapes : ajouter une page avec un widget personnalisé, coller le lien, accorder l'accès complet. Le widget crée la table `Annuaire_etablissements` (toutes les colonnes de `Annuaire` sauf `Source`, `Categorie_manuelle`, `Commentaire` et `UAI_valide`, établissements fermés compris) et la met à jour à chaque ouverture de la page. Les colonnes ajoutées par l'utilisateur ne sont jamais modifiées.

Suivi annuel : le 1er juillet, les cibles sans appel depuis 12 mois sont relancées par e-mail ; le 31 août, celles restées sans appel sont désactivées. Le gestionnaire reçoit un bilan. La suppression des lignes reste manuelle ; pour réactiver une cible, recocher `Actif`.

## Sauvegardes

Le document central est sauvegardé par le workflow de sauvegarde commun aux documents Grist des différents sujets :

- chaque dimanche à 2 h, document complet (.grist) et export .xlsx déposés sur le Nuage apps.education.fr (compte dédié, dossier non partagé) ;
- conservation : toutes les sauvegardes de moins d'un mois, puis une par mois jusqu'à 12 mois ;
- chaque passage ajoute une ligne à `Journal_sauvegardes` ; un échec est signalé par e-mail à l'administrateur ;
- test de restauration chaque trimestre dans un document de test.

Pas de copie de secours pour les gestionnaires : les données publiques se rechargent depuis data.gouv.fr et chaque cible garde sa table `Annuaire_etablissements`. La sauvegarde protège les saisies manuelles, `Cibles` et `Exports`, qui contiennent des jetons : le dossier du Nuage n'est jamais partagé.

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

- Aucun accès aux documents cibles : le widget lit l'annuaire et écrit uniquement dans sa propre table.
- Webhook du flux cible : lecture seule, jeton UUID actif requis, transmis dans le corps de la requête (jamais dans l'URL) ; CORS limité à l'origine du widget ; exécutions réussies non conservées.
- Widget : jeton lu dans l'ancre de l'URL (non transmis à l'hébergeur), politique de sécurité du contenu restrictive, données contrôlées (UAI, types, longueur) et affichées sans HTML.
- Webhook d'envoi du lien : n'utilise que les identifiants de lignes reçus, relit tout depuis Grist et n'envoie qu'aux domaines autorisés.
- Webhook d'export, en lecture seule, accessible uniquement avec un jeton UUID actif et non expiré ; jeton révocable dans Grist ; exécutions réussies non conservées.
- Clés Grist uniquement dans les identifiants n8n.
- Valeurs vérifiées avant écriture (format UAI, code département, liste fermée de colonnes) ; cellules commençant par `= + - @` neutralisées dans l'export.
- Sauvegarde : identifiant n8n dédié, en lecture sur le document et en écriture sur `Journal_sauvegardes` seulement (règle d'accès Grist).
