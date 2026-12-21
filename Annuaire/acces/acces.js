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
const afficher = (texte, classe) => { $('etat').textContent = texte; $('etat').className = 'etat ' + (classe || ''); };
let acces = [];
let presets = [];
let coches = new Set();
let aConfirmer = null;
// Expiration différente selon les accès sélectionnés : laissée telle quelle tant que le champ n'est pas modifié
let expireMixte = false;

const sec = (v) => (v instanceof Date ? v.getTime() / 1000 : typeof v === 'number' ? v : null);
const enClair = (v) => { const s = sec(v); return s ? new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : ''; };
const enIso = (v) => { const s = sec(v); return s ? new Date(s * 1000).toISOString().slice(0, 10) : ''; };
// Liste de références Grist (['L', id, …]) ou référence simple
const refs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'number') : typeof v === 'number' && v ? [v] : []);
const preset = (id) => presets.find((p) => p.id === id);
const nomPreset = (p) => p.Libelle + (p.Actif ? '' : ' (désactivé)');
const selection = () => [...coches].map((id) => acces.find((a) => a.id === id)).filter(Boolean);
const visibles = () => {
  const f = $('filtre').value;
  if (f === SANS) return acces.filter((a) => !refs(a.Preset).some(preset));
  if (f === TOUS || !f) return acces;
  return acces.filter((a) => refs(a.Preset).includes(Number(f)));
};

// Tables lues en entier, sans dépendre de la liaison ni des filtres de la page
async function lireTable(nom) {
  const t = await grist.docApi.fetchTable(nom);
  const cles = Object.keys(t);
  return (t.id || []).map((_, i) => Object.fromEntries(cles.map((k) => [k, t[k][i]])));
}

// Case à cocher du DSFR (input puis libellé, aide éventuelle), dans un conteneur
function caseACocher(c, texte, aide, classe) {
  const l = document.createElement('label');
  l.className = 'fr-label';
  l.htmlFor = c.id;
  l.textContent = texte;
  if (aide) {
    const s = document.createElement('span');
    s.className = 'fr-hint-text';
    s.textContent = aide;
    l.appendChild(s);
  }
  const g = document.createElement('div');
  g.className = 'fr-checkbox-group fr-checkbox-group--sm';
  g.append(c, l);
  const d = document.createElement('div');
  d.className = classe;
  d.appendChild(g);
  return d;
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
  const f = $('filtre'), avantF = f.value;
  f.replaceChildren();
  option(f, TOUS, 'Tous les accès');
  for (const p of presets) option(f, String(p.id), 'Preset : ' + nomPreset(p));
  if (acces.some((a) => !refs(a.Preset).some(preset))) option(f, SANS, '(accès sans preset)');
  if ([...f.options].some((o) => o.value === avantF)) f.value = avantF;
  // Cases des presets : recréées, état repris de la sélection
  const zone = $('presets');
  zone.querySelectorAll('.fr-fieldset__element').forEach((e) => e.remove());
  for (const p of presets) {
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.id = 'preset-' + p.id;
    c.value = String(p.id);
    zone.appendChild(caseACocher(c, nomPreset(p), '', 'fr-fieldset__element fr-fieldset__element--inline'));
  }
  if (!presets.length) afficher('Créez d\'abord un preset dans la page des presets.');
}

function lister() {
  const zone = $('liste');
  zone.replaceChildren();
  const liste = visibles().sort((a, b) => String(a.Nom || a.Mail_contact || '').localeCompare(String(b.Nom || b.Mail_contact || ''), 'fr'));
  coches = new Set([...coches].filter((id) => liste.some((a) => a.id === id)));
  for (const a of liste) {
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.id = 'acces-' + a.id;
    c.checked = coches.has(a.id);
    c.addEventListener('change', () => { if (c.checked) coches.add(a.id); else coches.delete(a.id); selectionner(); });
    const noms = refs(a.Preset).map(preset).filter(Boolean).map((p) => p.Libelle).join(', ');
    const statut = String(a.Statut || (a.Actif ? 'Active' : 'Désactivée'));
    const envoi = a.Envoyer_modele ? 'envoi en cours' : String(a.Envoi_bilan || (enClair(a.Modele_envoye_le) ? 'Envoyé le ' + enClair(a.Modele_envoye_le) : 'jamais envoyé'));
    const aide = [a.Nom ? a.Mail_contact : '', statut, a.Usage || 'Widget', 'presets : ' + (noms || 'aucun'), envoi,
      'dernier appel : ' + (enClair(a.Dernier_appel) || 'jamais')].filter(Boolean).join(' · ');
    zone.appendChild(caseACocher(c, a.Nom || a.Mail_contact || '(sans adresse)', aide, 'fr-fieldset__element'));
  }
  if (!liste.length) {
    const p = document.createElement('p');
    p.className = 'mention';
    p.textContent = 'Aucun accès.';
    zone.appendChild(p);
  }
  $('tous').checked = liste.length > 0 && coches.size === liste.length;
  $('tous').indeterminate = coches.size > 0 && coches.size < liste.length;
  selectionner();
}

// Boutons, usage, expiration et presets selon la sélection
function selectionner() {
  const sel = selection();
  const n = sel.length;
  $('nb-coches').textContent = n ? `${n} accès sélectionné(s)` : 'Aucun accès sélectionné';
  for (const id of ['envoyer', 'basculer', 'renouveler', 'supprimer', 'appliquer', 'associer']) $(id).disabled = n === 0;
  // Une ligne désactivée dans la sélection : le bouton les active toutes
  $('basculer').textContent = sel.some((a) => !a.Actif) ? 'Activer' : 'Désactiver';
  if (!n) { expireMixte = false; $('expire-aide').textContent = 'Vide : sans limite'; return; }
  const usages = new Set(sel.map((a) => a.Usage || 'Widget'));
  $('usage').value = usages.size === 1 ? [...usages][0] : '';
  const dates = new Set(sel.map((a) => enIso(a.Expire_le)));
  expireMixte = dates.size > 1;
  $('expire').value = expireMixte ? '' : [...dates][0];
  $('expire-aide').textContent = expireMixte ? 'Dates différentes : laissées telles quelles si le champ reste vide' : 'Vide : sans limite';
  for (const c of document.querySelectorAll('#presets input')) {
    const k = sel.filter((a) => refs(a.Preset).includes(Number(c.value))).length;
    c.checked = k === n;
    c.indeterminate = k > 0 && k < n;
  }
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

// Erreur du DSFR sous le champ, annoncée par la zone de messages liée
function signaler(id, message) {
  const champ = $(id);
  champ.closest('.fr-input-group').classList.toggle('fr-input-group--error', !!message);
  champ.classList.toggle('fr-input--error', !!message);
  champ.setAttribute('aria-invalid', String(!!message));
  const p = document.createElement('p');
  p.className = 'fr-message fr-message--error';
  p.textContent = message;
  $('m-' + id).replaceChildren(...(message ? [p] : []));
}

const choisis = () => [...document.querySelectorAll('#presets input:checked')].filter((c) => !c.indeterminate).map((c) => Number(c.value)).filter((id) => preset(id));

// Expiration saisie : null (sans limite), secondes, ou undefined si invalide
function expiration() {
  const v = $('expire').value;
  const exp = v ? Date.parse(v + 'T00:00:00Z') / 1000 : null;
  const ok = !v || Number.isFinite(exp);
  signaler('expire', ok ? '' : 'Date d\'expiration invalide.');
  return ok ? exp : undefined;
}

function ouvrirAjout(ouvert) {
  $('ajout').hidden = !ouvert;
  $('nouveau').setAttribute('aria-expanded', String(ouvert));
  if (ouvert) {
    // Nouveaux accès : réglages repartis des valeurs par défaut
    coches.clear();
    lister();
    $('usage').value = 'Widget';
    $('expire').value = '';
    for (const c of document.querySelectorAll('#presets input')) { c.checked = false; c.indeterminate = false; }
    $('adresses').focus();
  } else {
    signaler('adresses', '');
    lister();
    $('nouveau').focus();
  }
}

async function ajouter(ev) {
  ev.preventDefault();
  const p = choisis();
  const u = $('usage').value;
  const exp = expiration();
  if (!p.length) { afficher('Cochez au moins un preset dans le bloc Presets.', 'erreur'); $('presets').querySelector('input')?.focus(); return; }
  if (!USAGES.includes(u)) { afficher('Choisissez un usage.', 'erreur'); $('usage').focus(); return; }
  if (exp === undefined) { $('expire').focus(); return; }
  const saisies = [];
  const fausses = [];
  for (const brut of $('adresses').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const parts = brut.split(';').map((x) => x.trim());
    const mail = parts.pop().toLowerCase();
    const nom = parts.join(' ').replace(/\s+/g, ' ').slice(0, 100);
    if (!MAIL.test(mail)) fausses.push(mail || brut); else saisies.push({ nom, mail });
  }
  const invalide = !saisies.length || fausses.length > 0;
  signaler('adresses', invalide ? (fausses.length ? `Adresses invalides : ${fausses.join(', ')}` : 'Saisissez au moins une adresse.') : '');
  if (invalide) { $('adresses').focus(); return; }
  if (saisies.length > MAX_AJOUT) { afficher(`${MAX_AJOUT} accès au plus par ajout.`, 'erreur'); return; }
  // Doublon : même adresse, mêmes presets et même usage
  const cle = (m) => `${m}|${p.slice().sort().join(',')}|${u}`;
  const deja = new Set(acces.map((a) => `${String(a.Mail_contact || '').toLowerCase()}|${refs(a.Preset).sort().join(',')}|${a.Usage || 'Widget'}`));
  const vus = new Set();
  const nouveaux = saisies.filter((s) => !deja.has(cle(s.mail)) && !vus.has(s.mail) && vus.add(s.mail));
  if (!nouveaux.length) { afficher('Ces accès existent déjà.'); return; }
  const n = nouveaux.length;
  const rep = (v) => nouveaux.map(() => v);
  // Le jeton est créé par la formule UUID() de la colonne
  const ok = await agir([['BulkAddRecord', TABLE, rep(null), {
    Nom: nouveaux.map((s) => s.nom), Mail_contact: nouveaux.map((s) => s.mail), Actif: rep(true),
    Preset: rep(['L', ...p]), Usage: rep(u), Expire_le: rep(exp),
  }]], `${n} accès ajouté(s)${saisies.length > n ? ', doublons ignorés' : ''}. Sélectionnez-les puis « Envoyer le lien ».`);
  if (ok) { $('adresses').value = ''; ouvrirAjout(false); }
}

// Actions sur la sélection, confirmées dans la page (pas de boîte de dialogue)
let declencheur = null;
function confirmer(action, question) {
  const ouvert = !$('confirmation').hidden;
  if (action && !ouvert) declencheur = document.activeElement;
  aConfirmer = action;
  $('confirmation').hidden = !action;
  $('question').textContent = question || '';
  // Focus sur la question à l'ouverture, retour au bouton déclencheur à la fermeture
  if (action) $('question').focus(); else if (ouvert && declencheur && !declencheur.disabled) declencheur.focus();
}

function surSelection(champs, ok) {
  const ids = [...coches];
  const valeurs = typeof champs === 'function' ? champs(ids) : champs;
  return agir([['BulkUpdateRecord', TABLE, ids, valeurs]], ok);
}

function envoyer() {
  const prets = selection().filter((a) => a.Actif && refs(a.Preset).some((id) => preset(id)?.Actif));
  if (!prets.length) { afficher('Aucun accès actif avec un preset actif dans la sélection.', 'erreur'); return; }
  const ids = prets.map((a) => a.id);
  confirmer(() => agir([['BulkUpdateRecord', TABLE, ids, { Envoyer_modele: ids.map(() => true) }]],
    `Envoi demandé pour ${ids.length} accès.`), `Envoyer le lien à ${ids.length} adresse(s) ?`);
}

// Usage et expiration ; une valeur « différente » non modifiée reste celle de chaque accès
function appliquer() {
  const u = $('usage').value;
  const exp = expiration();
  if (exp === undefined) { $('expire').focus(); return; }
  const garderExp = expireMixte && exp === null;
  if (!u && garderExp) { afficher('Choisissez un usage ou une date d\'expiration.', 'erreur'); return; }
  const sel = selection();
  confirmer(() => surSelection((ids) => {
    const v = {};
    if (u) v.Usage = ids.map(() => u);
    if (!garderExp) v.Expire_le = ids.map(() => exp);
    return v;
  }, 'Usage et expiration appliqués.'), `Appliquer ${u ? `l'usage « ${u} »` : ''}${u && !garderExp ? ' et ' : ''}${garderExp ? '' : `l'expiration ${exp ? 'au ' + enClair(exp) : 'sans limite'}`} à ${sel.length} accès ?`);
}

// Presets : case cochée ajoutée, décochée retirée, à moitié cochée inchangée
function associer() {
  const cases = [...document.querySelectorAll('#presets input')];
  const ajout = cases.filter((c) => c.checked && !c.indeterminate).map((c) => Number(c.value));
  const retrait = new Set(cases.filter((c) => !c.checked && !c.indeterminate).map((c) => Number(c.value)));
  const sel = selection();
  const nouveaux = sel.map((a) => [...new Set([...refs(a.Preset).filter((id) => !retrait.has(id)), ...ajout])].filter(preset));
  if (nouveaux.some((l) => !l.length)) { afficher('Chaque accès doit garder au moins un preset.', 'erreur'); return; }
  confirmer(() => agir([['BulkUpdateRecord', TABLE, sel.map((a) => a.id), { Preset: nouveaux.map((l) => ['L', ...l]) }]], 'Presets appliqués.'),
    `Appliquer ces presets à ${sel.length} accès ?`);
}

function demarrer() {
  if (typeof grist === 'undefined') {
    afficher('API Grist indisponible : vérifiez que le réseau autorise grist.numerique.gouv.fr ou docs.getgrist.com.', 'erreur');
    return;
  }
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(async () => {
    try { await lire(); } catch (e) { afficher('Action impossible : ' + raison(e), 'erreur'); return; }
    if ($('ajout').hidden) lister();
    if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) afficher('');
  });
  // Presets créés entre-temps dans la page des presets
  $('filtre').addEventListener('focus', () => lire().then(lister).catch(() => {}));
  $('filtre').addEventListener('change', () => { coches.clear(); confirmer(null); lister(); });
  $('tous').addEventListener('change', () => { coches = $('tous').checked ? new Set(visibles().map((a) => a.id)) : new Set(); lister(); });
  $('nouveau').addEventListener('click', () => ouvrirAjout($('ajout').hidden));
  $('fermer-ajout').addEventListener('click', () => ouvrirAjout(false));
  $('ajout').addEventListener('submit', ajouter);
  $('expire').addEventListener('input', () => { expireMixte = false; });
  $('envoyer').addEventListener('click', envoyer);
  $('appliquer').addEventListener('click', appliquer);
  $('associer').addEventListener('click', associer);
  $('basculer').addEventListener('click', () => {
    const activer = selection().some((a) => !a.Actif);
    surSelection((ids) => ({ Actif: ids.map(() => activer) }), activer ? 'Accès activés.' : 'Accès désactivés.');
  });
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
