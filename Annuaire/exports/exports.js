// Widget Grist du document central : gestion des liens d'export .xlsx (table Exports)
'use strict';

// Motif d'échec renvoyé par Grist (colonne absente, droits…), affiché en texte brut
const raison = (e) => (e && e.message ? String(e.message).slice(0, 200) : 'accordez l\'accès complet au widget (panneau de droite).');

const TABLE = 'Exports';
const CASES = ['Actif', 'D1', 'D2', 'Medico_social', 'Social', 'Penitentiaire', 'Administratif', 'Public', 'Prive', 'Ouverts', 'Fermes', 'Avec_contacts'];
const HORS = { Medico_social: 'médico-social', Social: 'social', Penitentiaire: 'pénitentiaire', Administratif: 'administratif' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const $ = (id) => document.getElementById(id);
const form = $('form');
const afficher = (texte, classe) => { $('etat').textContent = texte; $('etat').className = classe || ''; };
let lignes = [];
let choisi = null;
let modifie = false;
let aConfirmer = null;

// Dates reçues décodées (Date) ou en secondes
const sec = (v) => (v instanceof Date ? v.getTime() / 1000 : typeof v === 'number' ? v : null);
const enDate = (s) => new Date(s * 1000).toISOString().slice(0, 10);
const enClair = (s) => new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const ligne = () => lignes.find((r) => r.id === choisi);
const lienValide = (r) => {
  const m = /^(https:\/\/\S+)\?t=([^&#]+)$/.exec(String((r && r.Lien) || ''));
  return m && UUID.test(m[2]) ? m[0] : '';
};

function contenu(r) {
  const t = [r.D1 && '1D', r.D2 && '2D', ...Object.keys(HORS).filter((k) => r[k]).map((k) => HORS[k])].filter(Boolean);
  const s = [r.Public && 'public', r.Prive && 'privé'].filter(Boolean);
  const e = [r.Ouverts && 'ouverts', r.Fermes && 'fermés'].filter(Boolean);
  return `${t.join(', ') || 'rien'} ; ${s.join(', ') || 'aucun secteur'} ; ${e.join(' et ') || 'aucun établissement'}${r.Avec_contacts ? ' ; contacts' : ''}`;
}

function statut(r) {
  const e = sec(r.Expire_le);
  if (!r.Actif) return 'Désactivé';
  if (e && e * 1000 < Date.now() - 86400000) return `Expiré le ${enClair(e)}`;
  return e ? `Actif jusqu'au ${enClair(e)}` : 'Actif';
}

// Deux vues : la liste des modèles, ou le formulaire d'un modèle (choisi = id, NOUVEAU ou null)
const NOUVEAU = 'nouveau';
const DEFAUTS = { Libelle: '', Actif: true, Expire_le: null, D1: true, D2: true, Public: true, Prive: true, Ouverts: true, Fermes: true };

function vue() {
  const edition = choisi !== null;
  $('vue-liste').hidden = edition;
  form.hidden = !edition;
}

// Liste reconstruite sans HTML injecté (textContent)
function lister() {
  const corps = $('liste');
  corps.replaceChildren();
  for (const r of lignes) {
    const tr = document.createElement('tr');
    tr.tabIndex = 0;
    for (const v of [r.Libelle || '(sans nom)', contenu(r), statut(r)]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    const ouvrir = () => { choisi = r.id; remplir(); afficher(''); };
    tr.addEventListener('click', ouvrir);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') ouvrir(); });
    corps.appendChild(tr);
  }
}

function remplir() {
  vue();
  confirmer(null);
  const neuf = choisi === NOUVEAU;
  const r = neuf ? DEFAUTS : ligne();
  if (!r) return;
  $('titre').textContent = neuf ? 'Nouveau modèle d\'export' : (r.Libelle || 'Modèle d\'export');
  $('enregistrer').textContent = neuf ? 'Créer le modèle' : 'Enregistrer';
  form.elements.Libelle.value = r.Libelle || '';
  form.elements.Libelle.removeAttribute('aria-invalid');
  const e = sec(r.Expire_le);
  form.elements.Expire_le.value = e === null ? '' : enDate(e);
  for (const k of CASES) form.elements[k].checked = r[k] === true;
  // Lien et actions : seulement pour un modèle déjà créé
  $('bloc-lien').hidden = neuf;
  const lien = neuf ? '' : lienValide(r);
  $('copier').disabled = !lien;
  $('telecharger').href = lien || '#';
  $('telecharger').hidden = !lien || !statut(r).startsWith('Actif');
  modifie = false;
}

function retour() {
  choisi = null;
  modifie = false;
  confirmer(null);
  vue();
  lister();
}

function recevoir(recs) {
  lignes = (recs || []).slice().sort((a, b) => String(a.Libelle || '').localeCompare(String(b.Libelle || ''), 'fr'));
  if (typeof choisi === 'number' && !ligne()) choisi = null;
  if (!modifie) remplir();
  vue();
  lister();
  $('nouveau').disabled = false;
  if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) {
    afficher(lignes.length ? 'Choisissez un modèle pour le modifier.' : 'Aucun modèle d\'export.');
  }
}

async function agir(actions, ok) {
  try {
    const res = await grist.docApi.applyUserActions(actions);
    if (ok) afficher(ok, 'ok');
    return res;
  } catch (e) {
    afficher('Action impossible : ' + raison(e), 'erreur');
    return null;
  }
}

// Validation : crée la ligne (nouveau modèle) ou l'enregistre ; rien n'est écrit avant
async function enregistrer(ev) {
  ev.preventDefault();
  const libelle = form.elements.Libelle.value.trim().replace(/\s+/g, ' ');
  const ok = libelle.length > 0 && libelle.length <= 100;
  form.elements.Libelle.setAttribute('aria-invalid', String(!ok));
  if (!ok) { afficher('Indiquez le nom du modèle.', 'erreur'); return; }
  const v = form.elements.Expire_le.value;
  const exp = v ? Date.parse(v + 'T00:00:00Z') / 1000 : null;
  if (v && !Number.isFinite(exp)) { afficher('Date d\'expiration invalide.', 'erreur'); return; }
  const valeurs = { Libelle: libelle, Expire_le: exp };
  for (const k of CASES) valeurs[k] = form.elements[k].checked;
  if (!valeurs.Ouverts && !valeurs.Fermes) { afficher('Cochez Ouverts, Fermés ou les deux.', 'erreur'); return; }
  if (choisi === NOUVEAU) {
    // Le jeton est créé par la formule UUID() de la colonne
    const res = await agir([['AddRecord', TABLE, null, valeurs]], 'Modèle créé.');
    if (res) retour();
    return;
  }
  const res = await agir([['UpdateRecord', TABLE, choisi, valeurs]], 'Modèle enregistré.');
  if (res) retour();
}

function nouveau() {
  choisi = NOUVEAU;
  remplir();
  afficher('Réglez le modèle puis cliquez sur « Créer le modèle » ; sans validation, rien n\'est ajouté.');
}

// Actions sensibles : confirmation dans la page (pas de boîte de dialogue)
function confirmer(action, question) {
  aConfirmer = action;
  $('confirmation').hidden = !action;
  $('question').textContent = question || '';
}

async function copier() {
  const lien = lienValide(ligne());
  try {
    await navigator.clipboard.writeText(lien);
    afficher('Lien copié.', 'ok');
  } catch (e) {
    afficher('Copie impossible : ouvrez la table Exports, sélectionnez la cellule Lien puis Ctrl+C.', 'erreur');
  }
}

function demarrer() {
  if (typeof grist === 'undefined') {
    afficher('API Grist indisponible : vérifiez que le réseau autorise grist.numerique.gouv.fr ou docs.getgrist.com.', 'erreur');
    return;
  }
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(recevoir);
  form.addEventListener('input', () => { modifie = true; });
  form.addEventListener('submit', enregistrer);
  $('annuler').addEventListener('click', () => { retour(); afficher(''); });
  $('nouveau').addEventListener('click', nouveau);
  $('copier').addEventListener('click', copier);
  $('renouveler').addEventListener('click', () => confirmer(
    () => agir([['UpdateRecord', TABLE, choisi, { Jeton: crypto.randomUUID() }]], 'Lien renouvelé : l\'ancien ne fonctionne plus.'),
    'Renouveler le lien ? L\'ancien ne fonctionnera plus.'));
  $('supprimer').addEventListener('click', () => confirmer(
    async () => { if (await agir([['RemoveRecord', TABLE, choisi]], 'Modèle supprimé.')) retour(); },
    'Supprimer ce modèle d\'export ? Son lien et ceux de ses destinataires ne fonctionneront plus.'));
  $('oui').addEventListener('click', () => { const a = aConfirmer; confirmer(null); if (a) a(); });
  $('non').addEventListener('click', () => confirmer(null));
  afficher('Liez ce widget à la table Exports et accordez-lui l\'accès complet (panneau de droite).');
}

if (typeof grist === 'undefined') {
  const s = document.createElement('script');
  s.src = 'https://docs.getgrist.com/grist-plugin-api.js';
  s.onload = demarrer;
  s.onerror = demarrer;
  document.head.appendChild(s);
} else {
  demarrer();
}
