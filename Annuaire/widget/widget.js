// Widget Grist : récupère l'annuaire central et met à jour la table locale
'use strict';

const WEBHOOK = 'https://n8n.incubateur.education.gouv.fr/webhook/67d3ad6f-e527-4ec7-8e18-9b2bcc18683e';
const TABLE = 'Annuaire_etablissements';
const COLS = {
  UAI: 'Text', Nom: 'Text', Nom_concatene: 'Text', Degre: 'Text', Type_etab: 'Text', Nature: 'Text', Secteur: 'Text',
  Contrat_prive: 'Text', Adresse: 'Text', Code_postal: 'Text', Commune: 'Text', Code_INSEE: 'Text',
  Circonscription_UAI: 'Text', Circonscription: 'Text', Education_prioritaire: 'Text', Dispositifs: 'Text',
  Latitude: 'Numeric', Longitude: 'Numeric', Tel_API: 'Text', Mail_API: 'Text',
  Contact_mail_etab: 'Text', Contact_mail_gest: 'Text', Contact_tel: 'Text', Etat: 'Text',
  Date_ouverture: 'Date', Date_fermeture: 'Date', Date_maj: 'Date',
};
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
  const lignes = new Map();
  for (const r of data.lignes) {
    if (!r || !UAI_RE.test(String(r.UAI))) continue;
    lignes.set(r.UAI, Object.fromEntries(Object.entries(COLS).map(([k, t]) => [k, nettoyer(r[k], t)])));
  }
  return lignes;
}

// Crée la table ou les colonnes manquantes, sans toucher aux autres
async function preparerTable() {
  const tables = await grist.docApi.listTables();
  if (!tables.includes(TABLE)) {
    const colonnes = Object.entries(COLS).map(([id, type]) => ({ id, type, isFormula: false }));
    await grist.docApi.applyUserActions([['AddTable', TABLE, colonnes]]);
    return;
  }
  const existantes = Object.keys(await grist.docApi.fetchTable(TABLE));
  const manquantes = Object.entries(COLS).filter(([id]) => !existantes.includes(id));
  if (manquantes.length) {
    await grist.docApi.applyUserActions(manquantes.map(([id, type]) => ['AddColumn', TABLE, id, { type, isFormula: false }]));
  }
}

function colonnes(lignes) {
  return Object.fromEntries(Object.keys(COLS).map((k) => [k, lignes.map((l) => l[k])]));
}

async function enLots(action, ids, lignes) {
  for (let i = 0; i < lignes.length; i += LOT) {
    const tranche = lignes.slice(i, i + LOT);
    const args = action === 'BulkAddRecord'
      ? [action, TABLE, tranche.map(() => null), colonnes(tranche)]
      : [action, TABLE, ids.slice(i, i + LOT), colonnes(tranche)];
    await grist.docApi.applyUserActions([args]);
  }
}

async function mettreAJour() {
  bouton.disabled = true;
  afficher('Mise à jour en cours…');
  try {
    const source = await lireAnnuaire();
    await preparerTable();
    const local = await grist.docApi.fetchTable(TABLE);
    const index = new Map((local.UAI || []).map((u, i) => [u, i]));
    const ajouts = [], majIds = [], majs = [];
    for (const [uai, ligne] of source) {
      const i = index.get(uai);
      if (i === undefined) { ajouts.push(ligne); continue; }
      if (Object.keys(COLS).some((k) => (local[k][i] ?? null) !== ligne[k])) {
        majIds.push(local.id[i]);
        majs.push(ligne);
      }
    }
    await enLots('BulkAddRecord', [], ajouts);
    await enLots('BulkUpdateRecord', majIds, majs);
    afficher(`Annuaire à jour : ${source.size} établissements (${ajouts.length} ajoutés, ${majs.length} modifiés).`, 'ok');
  } catch (e) {
    afficher(e && e.message ? e.message : 'Erreur inattendue.', 'erreur');
  } finally {
    bouton.disabled = false;
  }
}

grist.ready({ requiredAccess: 'full' });
if (!UUID_RE.test(jeton)) {
  afficher('Lien incomplet : recopiez l\'adresse complète reçue par e-mail.', 'erreur');
} else {
  bouton.addEventListener('click', mettreAJour);
  // Mise à jour automatique à l'ouverture, une fois l'accès complet accordé
  grist.docApi.listTables().then(mettreAJour, () => afficher('Accordez l\'accès complet au widget (panneau de droite) pour activer la mise à jour.'));
}
