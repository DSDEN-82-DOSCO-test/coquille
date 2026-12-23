// Widget Grist : compteurs du tableau de bord. Lecture seule ; le traitement se fait sur les pages nommées.
'use strict';

const $ = (id) => document.getElementById(id);
const JOUR = 86400, MAX_SAUVEGARDE = 8, RELECTURE = 60000;
let enCours = false;

const pluriel = (n, un, des) => `${n} ${n > 1 ? des : un}`;
const jour = (s) => new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit' });
const aujourdhui = () => Date.parse(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) + 'T00:00:00Z') / 1000;
const age = (s) => Math.max(0, Math.floor((aujourdhui() - s) / JOUR));

function el(balise, props = {}, ...enfants) {
  const e = Object.assign(document.createElement(balise), props);
  e.append(...enfants.filter(Boolean));
  return e;
}

// Mêmes règles que les pages « Signalements à traiter » et « Fratries » : les modifier ensemble
const PAGES = [
  { titre: 'Signalements', page: 'Signalements à traiter', compteurs: [
    { un: 'signalement à traiter', des: 'signalements à traiter', source: 'signalements', filtre: (s) => s.Etape === 'À traiter', depuis: 'Date_signalement' },
    { un: 'courrier à envoyer', des: 'courriers à envoyer', source: 'signalements', filtre: (s) => s.Etape === 'Courrier à envoyer', depuis: 'Date_decision' },
    { un: 'envoi d\'e-mails à relancer', des: 'envois d\'e-mails à relancer', source: 'signalements', filtre: (s) => ['Refusé', 'Courrier envoyé'].includes(s.Etape) && /non notifié|à relancer/.test(s.Action_bilan || '') },
  ] },
  { titre: 'Fratries', page: 'Fratries', compteurs: [
    { un: 'proposition de fratrie à traiter', des: 'propositions de fratrie à traiter', source: 'dossiers', filtre: (d) => d.Fratrie_a_traiter },
  ] },
];

async function lire() {
  const lignes = async (t) => {
    const c = await grist.docApi.fetchTable(t), noms = Object.keys(c);
    return c.id.map((_, i) => Object.fromEntries(noms.map((k) => [k, c[k][i]])));
  };
  const [signalements, tous, sauvegardes] = await Promise.all([lignes('Signalements'), lignes('Dossiers'), lignes('Journal_sauvegardes').catch(() => null)]);
  const dossiers = tous.filter((d) => d.Etat_dossier === 'Actif'), parId = new Map(dossiers.map((d) => [d.id, d]));
  return {
    dossiers, sauvegardes,
    signalements: signalements.filter((s) => s.Niveau === 1 && parId.has(s.Dossier)).map((s) => ({ ...s, Degre: parId.get(s.Dossier).Degre })),
  };
}

function compteur(c, donnees) {
  const l = donnees[c.source].filter(c.filtre), details = [];
  const degres = [...new Set(l.map((x) => x.Degre).filter(Boolean))].sort();
  if (degres.length > 1) details.push(degres.map((d) => `${d} : ${l.filter((x) => x.Degre === d).length}`).join(', '));
  const dates = c.depuis ? l.map((x) => x[c.depuis]).filter(Boolean) : [];
  if (dates.length) {
    const n = age(Math.min(...dates));
    details.push(n ? `le plus ancien attend depuis ${pluriel(n, 'jour', 'jours')}` : 'depuis aujourd\'hui');
  }
  return el('li', { className: l.length ? 'attente' : '' },
    el('span', { className: 'nombre', textContent: l.length }),
    el('span', {}, ' ' + (l.length > 1 ? c.des : c.un), details.length > 0 && el('span', { className: 'mention', textContent: ' ' + details.join(' · ') })));
}

function afficherSauvegarde(l) {
  const p = $('sauvegarde'), dates = (l || []).filter((s) => s.Resultat === 'Réussie' && s.Date_sauvegarde).map((s) => s.Date_sauvegarde);
  p.hidden = !l;
  const derniere = dates.length ? Math.max(...dates) : 0, retard = derniere && age(derniere) > MAX_SAUVEGARDE;
  p.className = retard ? 'erreur' : 'mention';
  p.textContent = derniere ? `Dernière sauvegarde réussie le ${jour(derniere)}.${retard ? ` Elle date de plus de ${MAX_SAUVEGARDE} jours : prévenez l'administrateur.` : ''}` : 'Aucune sauvegarde enregistrée pour l\'instant.';
}

function afficher(donnees) {
  $('blocs').replaceChildren(...PAGES.map((b, i) => {
    const s = el('section', {}, el('h2', { className: 'fr-h5', id: 'b' + i, textContent: b.titre }),
      el('p', { className: 'mention', textContent: `À traiter dans la page « ${b.page} ».` }),
      el('ul', { className: 'compteurs' }, ...b.compteurs.map((c) => compteur(c, donnees))));
    s.setAttribute('aria-labelledby', 'b' + i);
    return s;
  }));
  afficherSauvegarde(donnees.sauvegardes);
  $('contenu').hidden = false;
}

async function actualiser() {
  if (enCours) return;
  enCours = true;
  try {
    afficher(await lire());
    $('etat').textContent = '';
    $('etat').className = 'etat';
  } catch (e) {
    $('contenu').hidden = true;
    $('etat').textContent = 'Données inaccessibles. Autorisez l\'accès complet au document dans les réglages du widget et vérifiez vos droits.';
    $('etat').className = 'etat erreur';
  }
  enCours = false;
}

grist.ready({ requiredAccess: 'full' });
grist.onRecords(actualiser);
// Les autres tables ne préviennent pas le widget : relecture régulière quand la page est visible
setInterval(() => { if (!document.hidden) actualiser(); }, RELECTURE);
actualiser();
