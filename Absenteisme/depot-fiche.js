// Dépôt d'une fiche PDF : contrôles dans le navigateur, puis envoi à n8n, qui recontrôle tout
'use strict';

const $ = (id) => document.getElementById(id);
const DELAI = 60000;
const MOIS = ['09', '10', '11', '12', '01', '02', '03', '04', '05', '06', '09_2'];
// Champs propres à la fiche attendue
const REPERES = ['ecole', 'eleve_nom', 'eleve_prenom', 'eleve_date_naissance', 'eleve_classe', 'date_signalement_1', 'resp_legal_1_nom', 'demi_jour_abs_09_2', 'date_envoi_dossier_proc'];

let pret = null;
let lecture = 0;

const propre = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
function dateValide(v) {
  const m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(propre(v));
  if (!m) return null;
  const d = new Date(Date.UTC(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), m[2] - 1, m[1]));
  return d.getUTCDate() === Number(m[1]) && d.getUTCMonth() === m[2] - 1 ? d : null;
}

function erreur(texte) {
  $('groupe').classList.toggle('fr-upload-group--error', !!texte);
  $('fichier').setAttribute('aria-invalid', String(!!texte));
  const zone = $('m-fichier');
  zone.textContent = '';
  if (!texte) return;
  const p = document.createElement('p');
  p.className = 'fr-message fr-message--error';
  p.textContent = texte;
  zone.append(p);
}

function etat(texte, classe) {
  $('etat').textContent = texte;
  $('etat').className = 'etat suite ' + (classe || '');
}

// Renvoie { fiche, points } ou lève une erreur affichable
function controler(champs) {
  if (!Object.keys(champs).length) throw new Error('Cette fiche a été scannée, imprimée ou convertie. Merci de déposer le PDF interactif rempli et enregistré tel quel.');
  if (!REPERES.every((n) => n in champs)) throw new Error('Ce PDF n\'est pas la fiche de signalement du 1er degré.');
  const ecole = propre(champs.ecole), nom = propre(champs.eleve_nom), prenom = propre(champs.eleve_prenom), naissance = dateValide(champs.eleve_date_naissance);
  const manque = [[/\d{7}[A-Z]$/i.test(ecole), 'l\'école'], [/\p{L}/u.test(nom), 'le nom de l\'élève'], [/\p{L}/u.test(prenom), 'le prénom de l\'élève'], [naissance, 'la date de naissance (JJ/MM/AAAA)']].filter((x) => !x[0]).map((x) => x[1]);
  if (manque.length) throw new Error('Fiche incomplète, il manque : ' + manque.join(', ') + '. Complétez-la, enregistrez-la, puis choisissez-la à nouveau.');
  if (naissance > new Date()) throw new Error('La date de naissance est dans le futur. Corrigez la fiche, enregistrez-la, puis choisissez-la à nouveau.');

  const absences = MOIS.map((m) => propre(champs['demi_jour_abs_' + m])).filter(Boolean);
  const lisibles = absences.filter((v) => /^\d{1,2}$/.test(v) && Number(v) <= 62);
  const total = lisibles.reduce((s, v) => s + Number(v), 0);
  const signale = dateValide(champs.date_signalement_1);
  const points = [];
  if (!total) points.push('aucune demi-journée d\'absence n\'est indiquée');
  if (lisibles.length < absences.length) points.push('un nombre de demi-journées d\'absence est illisible');
  if (!signale || signale > new Date()) points.push('la date du signalement est absente ou incorrecte');
  // INE facultatif : s'il est vide, le gestionnaire le complète
  const ine = propre(champs['Zone de texte 1']).replace(/[\s-]/g, '').toUpperCase();
  if (ine && !/^(\d{9}[A-Z]{2}|\d{10}[A-Z])$/.test(ine)) points.push('l\'INE n\'a pas le bon format (11 caractères : 9 chiffres et 2 lettres, ou 10 chiffres et 1 lettre)');
  if (!propre(champs.eleve_classe)) points.push('la classe n\'est pas indiquée');
  if (!propre(champs.resp_legal_1_nom)) points.push('le responsable légal 1 n\'est pas indiqué');
  else if (!/\b\d{5}\b/.test(propre(champs.resp_legal_1_adresse))) points.push('l\'adresse du responsable légal 1 est incomplète');
  return {
    points,
    fiche: [['École', ecole], ['Élève', nom + ' ' + prenom], ['Date de naissance', naissance.toLocaleDateString('fr-FR', { timeZone: 'UTC' })], ['Classe', propre(champs.eleve_classe) || 'Non indiquée'], ['Absences', total + (total > 1 ? ' demi-journées' : ' demi-journée')]],
  };
}

function afficher({ fiche, points }) {
  $('fiche').replaceChildren(...fiche.map(([titre, valeur]) => {
    const bloc = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = titre;
    dd.textContent = valeur;
    bloc.append(dt, dd);
    return bloc;
  }));
  $('points').replaceChildren(...points.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
  $('a-completer').hidden = !points.length;
  $('recap').hidden = false;
}

async function choisir() {
  const n = ++lecture, fichiers = $('fichier').files;
  pret = null;
  $('recap').hidden = true;
  erreur('');
  etat('');
  if (!fichiers.length) return;
  try {
    if (fichiers.length > 1) throw new Error('Choisissez un seul fichier.');
    if (fichiers[0].size > MAX) throw new Error('Ce fichier dépasse 10 Mo.');
    const contenu = new Uint8Array(await fichiers[0].arrayBuffer());
    if (n !== lecture) return;
    let champs;
    try { champs = lireChamps(contenu); } catch (e) {
      throw new Error(/protégé/.test(e.message) ? 'Ce PDF est protégé. Enregistrez la fiche sans mot de passe.' : /pas un PDF/.test(e.message) ? 'Ce fichier n\'est pas un PDF.' : 'Ce PDF est illisible. Enregistrez à nouveau la fiche, puis choisissez-la.');
    }
    const resultat = controler(champs);
    pret = new Blob([contenu], { type: 'application/pdf' });
    afficher(resultat);
    etat(resultat.points.length ? 'Fiche lue, des points sont à vérifier.' : 'Fiche lue, elle peut être envoyée.');
  } catch (e) {
    erreur(e.name === 'NotReadableError' ? 'Ce fichier ne peut pas être ouvert. Choisissez-le à nouveau.' : e.message);
  }
}

async function envoyer(ev) {
  ev.preventDefault();
  if ($('envoyer').getAttribute('aria-disabled') === 'true') return;
  if (!pret) {
    if (!$('fichier').files.length) erreur('Choisissez la fiche à envoyer.');
    $('fichier').focus();
    return;
  }
  const donnees = new FormData();
  // Nom neutre : le nom d'origine peut contenir celui de l'élève
  donnees.append('fiche', pret, 'fiche.pdf');
  donnees.append('site', $('site').value);
  $('envoyer').setAttribute('aria-disabled', 'true');
  $('fichier').disabled = true;
  etat('Envoi en cours…');
  try {
    const r = await fetch(CONFIG.depotPdf, { method: 'POST', body: donnees, credentials: 'omit', signal: AbortSignal.timeout(DELAI) });
    if (r.status === 429) throw new Error('attente');
    if (r.status === 400) throw new Error('refus');
    if (!r.ok || (await r.json()).ok !== true) throw new Error('envoi');
    $('succes-texte').textContent = 'La fiche a bien été reçue le ' + new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) + '. Elle va être vérifiée par la DSDEN.';
    $('depot').hidden = true;
    $('succes').hidden = false;
    $('suite').hidden = false;
    vider();
    $('succes').focus();
  } catch (e) {
    etat({ attente: 'Trop de fiches reçues en peu de temps. Réessayez dans une heure.', refus: 'La fiche a été refusée. Choisissez-la à nouveau, puis réessayez.' }[e.message] || 'L\'envoi n\'a pas pu être confirmé. Vérifiez votre connexion, puis réessayez dans quelques minutes.', 'erreur');
  } finally {
    $('envoyer').removeAttribute('aria-disabled');
    $('fichier').disabled = false;
  }
}

function vider() {
  $('depot').reset();
  pret = null;
  lecture++;
  $('recap').hidden = true;
  $('fiche').replaceChildren();
  $('points').replaceChildren();
  erreur('');
  etat('');
}

$('fichier').addEventListener('change', choisir);
$('depot').addEventListener('submit', envoyer);
$('autre').addEventListener('click', () => {
  $('succes').hidden = true;
  $('suite').hidden = true;
  $('depot').hidden = false;
  $('fichier').focus();
});
$('depot').hidden = false;
