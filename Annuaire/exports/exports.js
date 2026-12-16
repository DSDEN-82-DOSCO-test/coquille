// Widget Grist du document central : presets de contenu (table Exports), pour le widget des cibles et l'export .xlsx
'use strict';

// Motif d'échec renvoyé par Grist (colonne absente, droits…), affiché en texte brut
const raison = (e) => (e && e.message ? String(e.message).slice(0, 200) : 'accordez l\'accès complet au widget (panneau de droite).');

const TABLE = 'Exports';
const CASES = ['Actif', 'D1', 'D2', 'Medico_social', 'Social', 'Penitentiaire', 'Administratif', 'Public', 'Prive', 'Ouverts', 'Fermes', 'Communes', 'Avec_contacts', 'Contacts_caches'];
const HORS = { Medico_social: 'médico-social', Social: 'social', Penitentiaire: 'pénitentiaire', Administratif: 'administratif' };

const $ = (id) => document.getElementById(id);
const form = $('form');
const afficher = (texte, classe) => { $('etat').textContent = texte; $('etat').className = classe || ''; };
let lignes = [];
let choisi = null;
let modifie = false;
let aConfirmer = null;
let nbAcces = new Map();

const ligne = () => lignes.find((r) => r.id === choisi);
const refs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'number') : typeof v === 'number' && v ? [v] : []);
// Table créée chez les cibles, fixée à la création du preset (un renommage ne la change pas)
const nomTable = (libelle) => 'Annuaire_' + (libelle.normalize('NFD').replace(/[^ -~]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'preset');

function contenu(r) {
  const t = [r.D1 && '1D', r.D2 && '2D', ...Object.keys(HORS).filter((k) => r[k]).map((k) => HORS[k])].filter(Boolean);
  const s = [r.Public && 'public', r.Prive && 'privé'].filter(Boolean);
  const e = [r.Ouverts && 'ouverts', r.Fermes && 'fermés'].filter(Boolean);
  return `${t.join(', ') || 'rien'} ; ${s.join(', ') || 'aucun secteur'} ; ${e.join(' et ') || 'aucun établissement'}${r.Communes ? ' ; communes sans école' : ''}${r.Avec_contacts ? ' ; contacts' : ''}${r.Contacts_caches ? ' ; contacts cachés' : ''}`;
}

const statut = (r) => (r.Actif ? 'Actif' : 'Désactivé');

// Deux vues : la liste des presets, ou le formulaire d'un preset (choisi = id, NOUVEAU ou null)
const NOUVEAU = 'nouveau';
const DEFAUTS = { Libelle: '', Actif: true, D1: true, D2: true, Public: true, Prive: true, Ouverts: true, Fermes: true };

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
    for (const v of [r.Libelle || '(sans nom)', contenu(r), statut(r), String(nbAcces.get(r.id) || 0)]) {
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
  $('titre').textContent = neuf ? 'Nouveau preset' : (r.Libelle || 'Preset');
  $('enregistrer').textContent = neuf ? 'Créer le preset' : 'Enregistrer';
  form.elements.Libelle.value = r.Libelle || '';
  form.elements.Libelle.removeAttribute('aria-invalid');
  for (const k of CASES) form.elements[k].checked = r[k] === true;
  $('bloc-suppr').hidden = neuf;
  $('table').textContent = neuf ? 'Table chez les cibles : fixée à la création, d\'après le nom.' : `Table chez les cibles : ${r.Table || nomTable(r.Libelle || '')}`;
  modifie = false;
}

function retour() {
  choisi = null;
  modifie = false;
  confirmer(null);
  vue();
  lister();
}

async function compterAcces() {
  try {
    const t = await grist.docApi.fetchTable('Cibles');
    nbAcces = new Map();
    for (const v of t.Preset || []) for (const id of refs(v)) nbAcces.set(id, (nbAcces.get(id) || 0) + 1);
  } catch (e) { nbAcces = new Map(); }
}

async function recevoir(recs) {
  await compterAcces();
  lignes = (recs || []).slice().sort((a, b) => String(a.Libelle || '').localeCompare(String(b.Libelle || ''), 'fr'));
  if (typeof choisi === 'number' && !ligne()) choisi = null;
  if (!modifie) remplir();
  vue();
  lister();
  $('nouveau').disabled = false;
  if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) {
    afficher(lignes.length ? 'Choisissez un preset pour le modifier.' : 'Aucun preset.');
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

// Validation : crée la ligne (nouveau preset) ou l'enregistre ; rien n'est écrit avant
async function enregistrer(ev) {
  ev.preventDefault();
  const libelle = form.elements.Libelle.value.trim().replace(/\s+/g, ' ');
  const ok = libelle.length > 0 && libelle.length <= 100;
  form.elements.Libelle.setAttribute('aria-invalid', String(!ok));
  if (!ok) { afficher('Indiquez le nom du preset.', 'erreur'); return; }
  const valeurs = { Libelle: libelle };
  for (const k of CASES) valeurs[k] = form.elements[k].checked;
  if (!valeurs.Ouverts && !valeurs.Fermes && !valeurs.Communes) { afficher('Cochez Ouverts, Fermés ou Communes sans école.', 'erreur'); return; }
  if (choisi === NOUVEAU || !ligne().Table) valeurs.Table = nomTable(libelle);
  if (choisi === NOUVEAU) {
    const res = await agir([['AddRecord', TABLE, null, valeurs]], 'Preset créé.');
    if (res) retour();
    return;
  }
  const res = await agir([['UpdateRecord', TABLE, choisi, valeurs]], 'Preset enregistré.');
  if (res) retour();
}

function nouveau() {
  choisi = NOUVEAU;
  remplir();
  afficher('Réglez le preset puis cliquez sur « Créer le preset » ; sans validation, rien n\'est ajouté.');
}

// Actions sensibles : confirmation dans la page (pas de boîte de dialogue)
function confirmer(action, question) {
  aConfirmer = action;
  $('confirmation').hidden = !action;
  $('question').textContent = question || '';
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
  $('supprimer').addEventListener('click', () => confirmer(
    async () => { if (await agir([['RemoveRecord', TABLE, choisi]], 'Preset supprimé.')) retour(); },
    `Supprimer ce preset ? Ses ${nbAcces.get(choisi) || 0} accès ne fonctionneront plus.`));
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
