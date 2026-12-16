// Widget Grist du document central : accès à l'annuaire (table Cibles), widget et export .xlsx
'use strict';

// Motif d'échec renvoyé par Grist (colonne absente, droits…), affiché en texte brut
const raison = (e) => (e && e.message ? String(e.message).slice(0, 200) : 'accordez l\'accès complet au widget (panneau de droite).');

const TABLE = 'Cibles';
const MAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const USAGES = ['Widget', 'Export xlsx', 'Les deux'];
const MAX_AJOUT = 50;
const TOUS = 'tous';
const SANS = 'sans';

const $ = (id) => document.getElementById(id);
const afficher = (texte, classe) => { $('etat').textContent = texte; $('etat').className = classe || ''; };
let acces = [];
let presets = [];
let coches = new Set();
let aConfirmer = null;

const sec = (v) => (v instanceof Date ? v.getTime() / 1000 : typeof v === 'number' ? v : null);
const enClair = (v) => { const s = sec(v); return s ? new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : ''; };
const ref = (v) => (typeof v === 'number' ? v : Array.isArray(v) && v[0] === 'R' ? v[2] : 0) || 0;
const preset = (id) => presets.find((p) => p.id === id);
const visibles = () => {
  const f = $('filtre').value;
  if (f === SANS) return acces.filter((a) => !preset(ref(a.Preset)));
  if (f === TOUS || !f) return acces;
  return acces.filter((a) => ref(a.Preset) === Number(f));
};

// Tables lues en entier, sans dépendre de la liaison ni des filtres de la page
async function lireTable(nom) {
  const t = await grist.docApi.fetchTable(nom);
  const cles = Object.keys(t);
  return (t.id || []).map((_, i) => Object.fromEntries(cles.map((k) => [k, t[k][i]])));
}

function option(sel, valeur, texte) {
  const o = document.createElement('option');
  o.value = valeur;
  o.textContent = texte;
  sel.appendChild(o);
}

async function lire() {
  acces = await lireTable(TABLE);
  presets = (await lireTable('Exports'))
    .map((p) => ({ id: p.id, Libelle: p.Libelle || '(sans nom)', Actif: p.Actif === true }))
    .sort((a, b) => a.Libelle.localeCompare(b.Libelle, 'fr'));
  const nom = (p) => p.Libelle + (p.Actif ? '' : ' (désactivé)');
  const f = $('filtre'), avantF = f.value;
  f.replaceChildren();
  option(f, TOUS, 'Tous les accès');
  for (const p of presets) option(f, String(p.id), 'Preset : ' + nom(p));
  if (acces.some((a) => !preset(ref(a.Preset)))) option(f, SANS, '(accès sans preset)');
  if ([...f.options].some((o) => o.value === avantF)) f.value = avantF;
  const s = $('preset'), avantS = s.value;
  s.replaceChildren();
  for (const p of presets) option(s, String(p.id), nom(p));
  if ([...s.options].some((o) => o.value === avantS)) s.value = avantS;
  $('ajouter').disabled = !presets.length;
  if (!presets.length) afficher('Créez d\'abord un preset dans la page des exports.');
}

function lister() {
  const corps = $('liste');
  corps.replaceChildren();
  const liste = visibles().sort((a, b) => String(a.Mail_contact || '').localeCompare(String(b.Mail_contact || ''), 'fr'));
  coches = new Set([...coches].filter((id) => liste.some((a) => a.id === id)));
  for (const a of liste) {
    const tr = document.createElement('tr');
    const td0 = document.createElement('td');
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = coches.has(a.id);
    c.setAttribute('aria-label', 'Sélectionner ' + (a.Mail_contact || ''));
    c.addEventListener('change', () => { if (c.checked) coches.add(a.id); else coches.delete(a.id); boutons(); });
    td0.appendChild(c);
    tr.appendChild(td0);
    const p = preset(ref(a.Preset));
    const statut = a.Envoyer_modele ? 'Envoi en cours' : String(a.Statut || (a.Actif ? 'Active' : 'Désactivée'));
    for (const v of [a.Nom || '', a.Mail_contact || '', p ? p.Libelle : '(aucun)', a.Usage || 'Widget', statut,
      enClair(a.Modele_envoye_le) || 'jamais', enClair(a.Dernier_appel) || 'jamais']) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    corps.appendChild(tr);
  }
  $('tous').checked = liste.length > 0 && coches.size === liste.length;
  boutons();
}

function boutons() {
  const n = coches.size === 0;
  for (const id of ['envoyer', 'appliquer', 'basculer', 'renouveler', 'supprimer']) $(id).disabled = n;
}

async function agir(actions, ok) {
  try {
    await grist.docApi.applyUserActions(actions);
    if (ok) afficher(ok, 'ok');
    return true;
  } catch (e) {
    afficher('Action impossible : ' + raison(e), 'erreur');
    return false;
  }
}

// Réglages communs du formulaire : preset, usage, expiration
function reglages() {
  const p = Number($('preset').value);
  const u = $('usage').value;
  const v = $('expire').value;
  const exp = v ? Date.parse(v + 'T00:00:00Z') / 1000 : null;
  if (!preset(p)) { afficher('Choisissez un preset.', 'erreur'); return null; }
  if (!USAGES.includes(u)) { afficher('Choisissez un usage.', 'erreur'); return null; }
  if (v && !Number.isFinite(exp)) { afficher('Date d\'expiration invalide.', 'erreur'); return null; }
  return { Preset: p, Usage: u, Expire_le: exp };
}

async function ajouter(ev) {
  ev.preventDefault();
  const r = reglages();
  if (!r) return;
  const saisies = [];
  const fausses = [];
  for (const brut of $('adresses').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const parts = brut.split(';').map((x) => x.trim());
    const mail = parts.pop().toLowerCase();
    const nom = parts.join(' ').replace(/\s+/g, ' ').slice(0, 100);
    if (!MAIL.test(mail)) fausses.push(mail || brut); else saisies.push({ nom, mail });
  }
  if (!saisies.length || fausses.length) { afficher(fausses.length ? `Adresses invalides : ${fausses.join(', ')}` : 'Saisissez au moins une adresse.', 'erreur'); return; }
  if (saisies.length > MAX_AJOUT) { afficher(`${MAX_AJOUT} accès au plus par ajout.`, 'erreur'); return; }
  // Doublon : même adresse, même preset et même usage
  const cle = (m) => `${m}|${r.Preset}|${r.Usage}`;
  const deja = new Set(acces.map((a) => `${String(a.Mail_contact || '').toLowerCase()}|${ref(a.Preset)}|${a.Usage || 'Widget'}`));
  const vus = new Set();
  const nouveaux = saisies.filter((s) => !deja.has(cle(s.mail)) && !vus.has(s.mail) && vus.add(s.mail));
  if (!nouveaux.length) { afficher('Ces accès existent déjà.'); return; }
  const n = nouveaux.length;
  const rep = (v) => nouveaux.map(() => v);
  // Le jeton est créé par la formule UUID() de la colonne
  const ok = await agir([['BulkAddRecord', TABLE, rep(null), {
    Nom: nouveaux.map((s) => s.nom), Mail_contact: nouveaux.map((s) => s.mail), Actif: rep(true),
    Preset: rep(r.Preset), Usage: rep(r.Usage), Expire_le: rep(r.Expire_le),
  }]], `${n} accès ajouté(s)${saisies.length > n ? ', doublons ignorés' : ''}. Sélectionnez-les puis « Envoyer le lien ».`);
  if (ok) $('adresses').value = '';
}

// Actions sur la sélection, confirmées dans la page (pas de boîte de dialogue)
function confirmer(action, question) {
  aConfirmer = action;
  $('confirmation').hidden = !action;
  $('question').textContent = question || '';
}

function surSelection(champs, ok) {
  const ids = [...coches];
  const valeurs = typeof champs === 'function' ? champs(ids) : champs;
  return agir([['BulkUpdateRecord', TABLE, ids, valeurs]], ok);
}

function envoyer() {
  const prets = [...coches].map((id) => acces.find((a) => a.id === id))
    .filter((a) => a && a.Actif && preset(ref(a.Preset))?.Actif);
  if (!prets.length) { afficher('Aucun accès actif avec un preset actif dans la sélection.', 'erreur'); return; }
  const ids = prets.map((a) => a.id);
  confirmer(() => agir([['BulkUpdateRecord', TABLE, ids, { Envoyer_modele: ids.map(() => true) }]],
    `Envoi demandé pour ${ids.length} accès.`), `Envoyer le lien à ${ids.length} adresse(s) ?`);
}

function appliquer() {
  const r = reglages();
  if (!r) return;
  const n = coches.size;
  confirmer(() => surSelection((ids) => ({
    Preset: ids.map(() => r.Preset), Usage: ids.map(() => r.Usage), Expire_le: ids.map(() => r.Expire_le),
  }), 'Réglages appliqués.'), `Appliquer le preset « ${preset(r.Preset).Libelle} », l'usage « ${r.Usage} » et l'expiration à ${n} accès ?`);
}

function demarrer() {
  if (typeof grist === 'undefined') {
    afficher('API Grist indisponible : vérifiez que le réseau autorise grist.numerique.gouv.fr ou docs.getgrist.com.', 'erreur');
    return;
  }
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(async () => {
    try { await lire(); } catch (e) { afficher('Action impossible : ' + raison(e), 'erreur'); return; }
    lister();
    if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) afficher('');
  });
  // Presets créés entre-temps dans la page des exports
  for (const id of ['filtre', 'preset']) $(id).addEventListener('focus', () => lire().catch(() => {}));
  $('filtre').addEventListener('change', () => { coches.clear(); confirmer(null); lister(); });
  $('ajout').addEventListener('submit', ajouter);
  $('tous').addEventListener('change', () => { coches = $('tous').checked ? new Set(visibles().map((a) => a.id)) : new Set(); lister(); });
  $('envoyer').addEventListener('click', envoyer);
  $('appliquer').addEventListener('click', appliquer);
  $('basculer').addEventListener('click', () => surSelection((ids) => ({
    Actif: ids.map((id) => !acces.find((a) => a.id === id)?.Actif),
  }), 'État modifié.'));
  $('renouveler').addEventListener('click', () => confirmer(() => surSelection((ids) => ({
    Jeton: ids.map(() => crypto.randomUUID()),
  }), 'Liens renouvelés : les anciens ne fonctionnent plus.'), 'Renouveler les liens sélectionnés ? Les anciens ne fonctionneront plus.'));
  $('supprimer').addEventListener('click', () => confirmer(() => agir([['BulkRemoveRecord', TABLE, [...coches]]], 'Accès supprimés.'),
    'Supprimer les accès sélectionnés ? Leurs liens ne fonctionneront plus.'));
  $('oui').addEventListener('click', () => { const a = aConfirmer; confirmer(null); if (a) a(); });
  $('non').addEventListener('click', () => confirmer(null));
  afficher('Liez ce widget à la table Cibles et accordez-lui l\'accès complet (panneau de droite).');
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
