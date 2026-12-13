# Consignes communes

Consignes valables pour toutes les tâches menées sur ce dépôt, quel que soit le projet concerné.

## Projets concernés

| Projet | Dossier |
|---|---|
| Grist absentéisme | `Absenteisme/` |
| Grist IEF | `IEF/` |
| Annuaire établissements | `Annuaire/` |

D'autres projets peuvent s'ajouter. Une consigne de ce fichier prime sur les habitudes propres à un projet, sauf demande contraire explicite.

## Environnements TEST et PROD

- **TEST** : ce dépôt (`DSDEN-82-DOSCO-test/coquille`). Tout développement se fait ici d'abord.
- **PROD** : compte GitHub `dsden82-dosco`. Les modifications appliquées en PROD sont reprises de TEST.

Règles propres à PROD :

- n'éditer des fichiers et n'ouvrir des pull requests que sur demande explicite ;
- code aussi minimal que nécessaire ;
- commentaires courts : ils décrivent la structure du fichier et expliquent le fonctionnement simplement, sans détail superflu ;
- aucune donnée permettant d'identifier une personne ;
- aucun indice (fichier, commentaire, message de commit, branche, description de PR) laissant comprendre que les modifications ont été réalisées avec Claude. Ce fichier `CLAUDE.md` ne doit donc jamais être copié en PROD.

## Sécurité

- Appliquer les recommandations OWASP de sécurité applicative, à un niveau proportionné : sûr sans être excessif ni lourd techniquement.
- Priorité : ne jamais offrir de brèche donnant accès aux données stockées dans Grist (pas de clé d'API ni de secret côté client ou dans le dépôt, validation des entrées, contrôle des jetons côté serveur, échappement des sorties, CORS restreint, en-têtes de sécurité, réponses minimales).

## Accès des utilisateurs finaux

- Privilégier les workflows qui n'imposent pas de connexion par identifiant et mot de passe.
- Solution préférée : l'envoi de liens personnalisés (URL contenant un UUID non devinable).
- D'autres workflows fluides peuvent être proposés selon les mêmes principes, à condition de garantir un haut niveau de sécurité.

## Sources de données

- Coordonnées des établissements scolaires :
  - ouverts : [Annuaire de l'éducation](https://www.data.gouv.fr/datasets/annuaire-de-leducation?resource_id=9eb02ac9-4bce-4fa8-a6f7-451c5b366f66) ;
  - fermés : [Établissements fermés](https://www.data.gouv.fr/datasets/etablissements-fermes).
- Informations géographiques et cartographie : [Contours administratifs](https://www.data.gouv.fr/datasets/contours-administratifs?resource_id=ea93b68a-9fcc-4f7d-bc82-55197d04f141).
  - La généralisation à 100 m est en général le bon compromis entre poids et précision.
  - Dans une même visualisation, utiliser un niveau de généralisation homogène pour que les contours coïncident d'une couche à l'autre.
- Requêtage de ces sources par API : via n8n ou dans QGIS.
