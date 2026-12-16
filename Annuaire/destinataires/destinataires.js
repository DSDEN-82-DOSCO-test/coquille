// Widget Grist du document central : destinataires des modèles d'export (table Destinataires_exports)
'use strict';

// Motif d'échec renvoyé par Grist (colonne absente, droits…), affiché en texte brut
const raison = (e) => (e && e.message ? String(e.message).slice(0, 200) : 'accordez l\'accès complet au widget (panneau de droite).');

const TABLE = 'Destinataires_exports';
const MAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const MAX_AJOUT = 50;

const $ = (id) => document.getElementById(id);
const afficher = (texte, classe) => { $('etat').textContent = texte; $('etat').className = classe || ''; };
let destinataires = [];
let modeles = [];
let coches = new Set();
let aConfirmer = null;

const sec = (v) => (v instanceof Date ? v.getTime() / 1000 : typeof v === 'number' ? v : null);
const enClair = (s) => new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const SANS = 'sans';
const modele = () => Number($('modele').value) || null;
// Destinataires du modèle choisi, ou sans modèle (saisis directement dans la table)
const duModele = () => ($('modele').value === SANS
  ? destinataires.filter((d) => !modeles.some((m) => m.id === d.Export))
  : destinataires.filter((d) => d.Export === modele()));

// Toute la table, sans dépendre de la liaison ni des filtres de la page
async function lireDestinataires() {
  const t = await grist.docApi.fetchTable(TABLE);
  const cles = Object.keys(t);
  destinataires = (t.id || []).map((_, i) => Object.fromEntries(cles.map((k) => [k, t[k][i]])));
}

// Modèles lus dans Exports (liste déroulante)
async function lireModeles() {
  const t = await grist.docApi.fetchTable('Exports');
  const choisi = modele();
  const avant = $('modele').value;
  modeles = t.id.map((id, i) => ({ id, Libelle: t.Libelle[i] || '(sans nom)', Actif: t.Actif[i] === true }))
    .sort((a, b) => a.Libelle.localeCompare(b.Libelle, 'fr'));
  const sel = $('modele');
  sel.replaceChildren();
  for (const m of modeles) {
    const o = document.createElement('option');
    o.value = String(m.id);
    o.textContent = m.Libelle + (m.Actif ? '' : ' (désactivé)');
    sel.appendChild(o);
  }
  if (destinataires.some((d) => !modeles.some((m) => m.id === d.Export))) {
    const o = document.createElement('option');
    o.value = SANS;
    o.textContent = '(destinataires sans modèle)';
    sel.appendChild(o);
  }
  if (avant === SANS && sel.querySelector('option[value="sans"]')) sel.value = SANS;
  else if (choisi && modeles.some((m) => m.id === choisi)) sel.value = String(choisi);
  $('ajouter').disabled = !modeles.length;
  if (!modeles.length) afficher('Créez d\'abord un modèle d\'export.');
}

function lister() {
  const corps = $('liste');
  corps.replaceChildren();
  const liste = duModele().sort((a, b) => String(a.Mail || '').localeCompare(String(b.Mail || ''), 'fr'));
  coches = new Set([...coches].filter((id) => liste.some((d) => d.id === id)));
  for (const d of liste) {
    const tr = document.createElement('tr');
    const td0 = document.createElement('td');
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = coches.has(d.id);
    c.setAttribute('aria-label', 'Sélectionner ' + (d.Mail || ''));
    c.addEventListener('change', () => { if (c.checked) coches.add(d.id); else coches.delete(d.id); boutons(); });
    td0.appendChild(c);
    tr.appendChild(td0);
    const e = sec(d.Envoye_le);
    const etat = !d.Actif ? 'Désactivé' : d.Envoyer ? 'Envoi en cours' : 'Actif';
    for (const v of [d.Mail || '', etat, e ? enClair(e) : 'jamais']) {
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
  for (const id of ['envoyer', 'basculer', 'renouveler', 'supprimer']) $(id).disabled = n;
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

async function ajouter(ev) {
  ev.preventDefault();
  if (!modele()) { afficher('Choisissez un modèle avant d\'ajouter des adresses.', 'erreur'); return; }
  const saisies = [...new Set($('adresses').value.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
  const fausses = saisies.filter((x) => !MAIL.test(x));
  if (!saisies.length || fausses.length) { afficher(fausses.length ? `Adresses invalides : ${fausses.join(', ')}` : 'Saisissez au moins une adresse.', 'erreur'); return; }
  if (saisies.length > MAX_AJOUT) { afficher(`${MAX_AJOUT} adresses au plus par ajout.`, 'erreur'); return; }
  const deja = new Set(duModele().map((d) => String(d.Mail || '').toLowerCase()));
  const nouvelles = saisies.filter((x) => !deja.has(x));
  if (!nouvelles.length) { afficher('Ces adresses sont déjà destinataires de ce modèle.'); return; }
  // Le jeton est créé par la formule UUID() de la colonne
  const ok = await agir([['BulkAddRecord', TABLE, nouvelles.map(() => null),
    { Export: nouvelles.map(() => modele()), Mail: nouvelles, Actif: nouvelles.map(() => true) }]],
  `${nouvelles.length} destinataire(s) ajouté(s)${saisies.length > nouvelles.length ? ', doublons ignorés' : ''}. Sélectionnez-les puis « Envoyer le lien ».`);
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
  const ids = [...coches];
  const actifs = ids.filter((id) => destinataires.find((d) => d.id === id)?.Actif);
  const m = modeles.find((x) => x.id === modele());
  if (!m) { afficher('Rattachez d\'abord ces destinataires à un modèle (colonne Modèle d\'export).', 'erreur'); return; }
  if (!m.Actif) { afficher('Ce modèle est désactivé : réactivez-le dans la page des exports.', 'erreur'); return; }
  if (!actifs.length) { afficher('Aucun destinataire actif sélectionné.', 'erreur'); return; }
  confirmer(() => agir([['BulkUpdateRecord', TABLE, actifs, { Envoyer: actifs.map(() => true) }]],
    `Envoi demandé pour ${actifs.length} adresse(s).`), `Envoyer le lien à ${actifs.length} adresse(s) ?`);
}

function demarrer() {
  if (typeof grist === 'undefined') {
    afficher('API Grist indisponible : vérifiez que le réseau autorise grist.numerique.gouv.fr ou docs.getgrist.com.', 'erreur');
    return;
  }
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(async () => {
    try { await lireDestinataires(); await lireModeles(); } catch (e) { afficher('Accordez l\'accès complet au widget (panneau de droite).', 'erreur'); return; }
    lister();
    if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) afficher('');
  });
  // Modèles créés entre-temps dans la page des exports
  $('modele').addEventListener('focus', () => lireModeles().catch(() => {}));
  $('modele').addEventListener('change', () => { coches.clear(); confirmer(null); lister(); });
  $('ajout').addEventListener('submit', ajouter);
  $('tous').addEventListener('change', () => { coches = $('tous').checked ? new Set(duModele().map((d) => d.id)) : new Set(); lister(); });
  $('envoyer').addEventListener('click', envoyer);
  $('basculer').addEventListener('click', () => surSelection((ids) => ({
    Actif: ids.map((id) => !destinataires.find((d) => d.id === id)?.Actif),
  }), 'État modifié.'));
  $('renouveler').addEventListener('click', () => confirmer(() => surSelection((ids) => ({
    Jeton: ids.map(() => crypto.randomUUID()),
  }), 'Liens renouvelés : les anciens ne fonctionnent plus.'), 'Renouveler les liens sélectionnés ? Les anciens ne fonctionneront plus.'));
  $('supprimer').addEventListener('click', () => confirmer(() => agir([['BulkRemoveRecord', TABLE, [...coches]]], 'Destinataires supprimés.'),
    'Supprimer les destinataires sélectionnés ? Leurs liens ne fonctionneront plus.'));
  $('oui').addEventListener('click', () => { const a = aConfirmer; confirmer(null); if (a) a(); });
  $('non').addEventListener('click', () => confirmer(null));
  afficher('Liez ce widget à la table Destinataires_exports et accordez-lui l\'accès complet (panneau de droite).');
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
