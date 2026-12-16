// Widget Grist : récupère l'annuaire central et met à jour la table locale
'use strict';

const WEBHOOK = 'https://n8n.incubateur.education.gouv.fr/webhook/67d3ad6f-e527-4ec7-8e18-9b2bcc18683e';
// Tables proposées selon le preset de la cible : toutes, ouverts seuls, fermés seuls
const TABLES = [
  { id: 'Annuaire_etablissements', nom: 'ouverts et fermés', bouton: 'ajout-tous', garder: () => true, permis: (p) => p.ouverts && p.fermes },
  { id: 'Annuaire_etablissements_ouverts', nom: 'ouverts', bouton: 'ajout-ouverts', garder: (l) => l.Etat !== 'Fermé', permis: (p) => p.ouverts },
  { id: 'Annuaire_etablissements_fermes', nom: 'fermés', bouton: 'ajout-fermes', garder: (l) => l.Etat === 'Fermé', permis: (p) => p.fermes },
];
// Colonnes de la table locale, dans l'ordre : [id local, colonne source, type, libellé, contact ou contact caché]
const COLONNES = [
  ['Degre', 'Degre', 'Text'], ['Type_etab', 'Type_etab', 'Text'], ['Secteur', 'Secteur', 'Text'],
  ['Contrat_prive', 'Contrat_prive', 'Text'], ['Etat', 'Etat', 'Text'], ['Commune', 'Commune', 'Text'],
  ['UAI', 'UAI', 'Text'], ['Sigle', 'Sigle', 'Text'], ['Patronyme', 'Patronyme', 'Text'], ['Nom', 'Nom', 'Text'],
  ['Nom_court', 'Nom_court', 'Text', 'Nom court'], ['Nom_court_commune', 'Nom_court_commune', 'Text', 'Nom court (avec commune)'],
  ['Nom_concatene', 'Nom_concatene', 'Text'],
  ['Circonscription', 'Circonscription', 'Text'], ['Circonscription_UAI', 'Circonscription_UAI', 'Text'],
  ['Dispositifs', 'Dispositifs', 'Text'], ['Code_postal', 'Code_postal', 'Text'], ['Code_INSEE', 'Code_INSEE', 'Text'],
  ['Adresse', 'Adresse', 'Text'], ['Telephone', 'Tel_API', 'Text', 'Téléphone', 'contact'],
  ['Email_etab', 'Mail_API', 'Text', 'Email établ', 'contact'], ['Email_gest', 'Contact_mail_gest', 'Text', 'Email gest', 'contact'],
  // Contacts cachés : transmis seulement aux cibles autorisées dans le document central
  ['Email_IEN', 'Mail_IEN', 'Text', 'Email IEN', 'cache'], ['Email_CPC_num', 'Mail_CPC_num', 'Text', 'Email CPC num', 'cache'],
  ['Email_secr_circo', 'Mail_secretaire_circo', 'Text', 'Email Secr. Circo', 'cache'],
  ['Email_VieSco', 'Mail_CPE', 'Text', 'Email VieSco', 'cache'],
  ['Date_ouverture', 'Date_ouverture', 'Date'], ['Date_fermeture', 'Date_fermeture', 'Date'], ['Date_maj', 'Date_maj', 'Date'],
  ['Latitude', 'Latitude', 'Numeric'], ['Longitude', 'Longitude', 'Numeric'], ['Commentaire', 'Commentaire', 'Text'],
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UAI_RE = /^\d{7}[A-Z]$/;
const LOT = 500;

const etat = document.getElementById('etat');
const bouton = document.getElementById('maj');
const afficher = (texte, classe) => { etat.textContent = texte; etat.className = classe || ''; };

// Jeton lu dans l'ancre de l'URL (#t=...), jamais transmis à l'hébergeur du widget
const jeton = (new URLSearchParams(location.hash.slice(1)).get('t') || '').toLowerCase();

// Valeur nettoyée selon le type de colonne
function nettoyer(v, type) {
  if (v === null || v === undefined || v === '') return null;
  if (type === 'Numeric') { const n = Number(v); return Number.isFinite(n) ? n : null; }
  if (type === 'Date') {
    const s = typeof v === 'number' ? v : Date.parse(v) / 1000;
    return Number.isFinite(s) ? Math.floor(s) : null;
  }
  return String(v).slice(0, 500);
}

async function lireAnnuaire() {
  const rep = await fetch(WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ t: jeton }),
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!rep.ok) throw new Error('Lien invalide ou désactivé. Contactez le gestionnaire de l\'annuaire.');
  const data = await rep.json();
  if (!data || !Array.isArray(data.lignes)) throw new Error('Réponse inattendue.');
  // Périmètre du preset, appliqué par n8n ; repris ici pour les boutons et les colonnes vidées
  const p = { caches: data.caches === true, contacts: data.contacts === true, ouverts: data.ouverts === true, fermes: data.fermes === true };
  const permis = (k) => !k || (k === 'cache' ? p.caches : p.contacts);
  const lignes = new Map();
  for (const r of data.lignes) {
    if (!r || !UAI_RE.test(String(r.UAI))) continue;
    lignes.set(r.UAI, Object.fromEntries(COLONNES.map(([id, src, type, , k]) => [id, permis(k) ? nettoyer(r[src], type) : null])));
  }
  return { lignes, p };
}

// Crée la table si demandé, puis les colonnes manquantes, sans toucher aux autres
async function preparerTable(table, caches, tables) {
  const attendues = COLONNES.filter((c) => c[4] !== 'cache' || caches).map(([id, , type, label]) => [id, type, label]);
  const info = ([id, type, label]) => ({
    type, isFormula: false, label: label || id, untieColIdFromLabel: true,
    ...(type === 'Date' ? { widgetOptions: JSON.stringify({ dateFormat: 'DD/MM/YY', isCustomDateFormat: true }) } : {}),
  });
  if (!tables.includes(table)) {
    await grist.docApi.applyUserActions([['AddTable', table, attendues.map((c) => ({ id: c[0], ...info(c) }))]]);
    return;
  }
  const existantes = Object.keys(await grist.docApi.fetchTable(table));
  const manquantes = attendues.filter(([id]) => !existantes.includes(id));
  if (manquantes.length) {
    await grist.docApi.applyUserActions(manquantes.map((c) => ['AddColumn', table, c[0], info(c)]));
  }
}

function colonnes(cles, lignes) {
  return Object.fromEntries(cles.map((k) => [k, lignes.map((l) => l[k])]));
}

async function enLots(table, action, ids, lignes, cles) {
  for (let i = 0; i < lignes.length; i += LOT) {
    const tranche = lignes.slice(i, i + LOT);
    const args = action === 'BulkAddRecord'
      ? [action, table, tranche.map(() => null), colonnes(cles, tranche)]
      : [action, table, ids.slice(i, i + LOT), colonnes(cles, tranche)];
    await grist.docApi.applyUserActions([args]);
  }
}

// Met une table à jour d'après l'annuaire reçu ; renvoie le nombre de lignes concernées
async function majTable(t, source, caches, tables) {
  await preparerTable(t.id, caches, tables);
  const local = await grist.docApi.fetchTable(t.id);
  // Contacts déjà présents mais plus autorisés : vidés
  const cles = COLONNES.map((c) => c[0]).filter((k) => k in local);
  const index = new Map((local.UAI || []).map((u, i) => [u, i]));
  const gardes = new Set();
  const ajouts = [], majIds = [], majs = [];
  for (const [uai, ligne] of source) {
    if (!t.garder(ligne)) continue;
    gardes.add(uai);
    const i = index.get(uai);
    if (i === undefined) { ajouts.push(ligne); continue; }
    if (cles.some((k) => (local[k][i] ?? null) !== ligne[k])) {
      majIds.push(local.id[i]);
      majs.push(ligne);
    }
  }
  await enLots(t.id, 'BulkAddRecord', [], ajouts, cles);
  await enLots(t.id, 'BulkUpdateRecord', majIds, majs, cles);
  // Lignes sorties du périmètre (changement d'état ou de preset) retirées, sauf réponse vide
  if (source.size) {
    const retraits = (local.UAI || []).map((u, i) => [u, local.id[i]]).filter(([u]) => !gardes.has(u)).map(([, id]) => id);
    for (let i = 0; i < retraits.length; i += LOT) {
      await grist.docApi.applyUserActions([['BulkRemoveRecord', t.id, retraits.slice(i, i + LOT)]]);
    }
  }
  return gardes.size;
}

// Boutons « Ajouter » : seulement les annuaires permis par le preset et absents du document
function boutons(tables, actif, p) {
  for (const t of TABLES) {
    const b = document.getElementById(t.bouton);
    if (p) b.hidden = !t.permis(p);
    b.disabled = !actif || tables.includes(t.id);
  }
  bouton.disabled = !actif || !TABLES.some((t) => tables.includes(t.id));
}

// Met à jour les tables présentes, et ajoute celle demandée
async function mettreAJour(ajout) {
  let tables = await grist.docApi.listTables();
  let p = null;
  boutons(tables, false);
  afficher('Lecture de l\'annuaire…');
  try {
    const rep = await lireAnnuaire();
    p = rep.p;
    const cibles = TABLES.filter((t) => tables.includes(t.id) || (t.id === ajout && t.permis(p)));
    if (!cibles.length) {
      afficher('Choisissez l\'annuaire à ajouter à ce document.');
      return;
    }
    afficher('Mise à jour en cours…');
    const bilan = [];
    for (const t of cibles) bilan.push(`${t.nom} : ${await majTable(t, rep.lignes, p.caches, tables)}`);
    afficher(`Annuaire à jour (${bilan.join(' ; ')} établissements).`, 'ok');
  } catch (e) {
    afficher(e && e.message ? e.message : 'Erreur inattendue.', 'erreur');
  } finally {
    tables = await grist.docApi.listTables();
    boutons(tables, !!p, p);
  }
}

// Démarrage : API Grist de l'instance, à défaut celle de getgrist.com
function demarrer() {
  if (typeof grist === 'undefined') {
    afficher('API Grist indisponible : vérifiez que le réseau autorise grist.numerique.gouv.fr ou docs.getgrist.com.', 'erreur');
    return;
  }
  grist.ready({ requiredAccess: 'full' });
  if (!UUID_RE.test(jeton)) {
    afficher('Lien incomplet : recopiez l\'adresse complète reçue par e-mail.', 'erreur');
    return;
  }
  bouton.addEventListener('click', () => mettreAJour());
  for (const t of TABLES) document.getElementById(t.bouton).addEventListener('click', () => mettreAJour(t.id));
  afficher('Accordez l\'accès complet au widget (panneau de droite) pour activer la mise à jour.');
  // Mise à jour automatique des tables présentes à l'ouverture, une fois l'accès complet accordé
  grist.docApi.listTables().then(() => mettreAJour(), () => {});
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
