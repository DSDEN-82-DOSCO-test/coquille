// Widget Grist du document central : gestion des liens d'export .xlsx (table Exports)
'use strict';

const TABLE = 'Exports';
const CASES = ['Actif', 'D1', 'D2', 'Medico_social', 'Social', 'Penitentiaire', 'Administratif', 'Public', 'Prive', 'Avec_contacts'];
const HORS = { Medico_social: 'médico-social', Social: 'social', Penitentiaire: 'pénitentiaire', Administratif: 'administratif' };
const MAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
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
  return `${t.join(', ') || 'rien'} ; ${s.join(', ') || 'aucun secteur'}${r.Avec_contacts ? ' ; contacts' : ''}`;
}

function statut(r) {
  const e = sec(r.Expire_le);
  if (!r.Actif) return 'Désactivé';
  if (e && e * 1000 < Date.now() - 86400000) return `Expiré le ${enClair(e)}`;
  return e ? `Actif jusqu'au ${enClair(e)}` : 'Actif';
}

// Liste reconstruite sans HTML injecté (textContent)
function lister() {
  const corps = $('liste');
  corps.replaceChildren();
  for (const r of lignes) {
    const tr = document.createElement('tr');
    tr.setAttribute('aria-selected', String(r.id === choisi));
    tr.tabIndex = 0;
    for (const v of [(r.Libelle || '(sans libellé)') + (r.Mail_destinataire ? '' : ' (modèle)'), contenu(r), statut(r)]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    const choisir = () => {
      if (modifie && r.id !== choisi) { afficher('Enregistrez ou annulez les modifications en cours.', 'erreur'); return; }
      choisi = r.id; remplir(); lister();
    };
    tr.addEventListener('click', choisir);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') choisir(); });
    corps.appendChild(tr);
  }
}

function remplir() {
  const r = ligne();
  form.hidden = !r;
  confirmer(null);
  if (!r) return;
  $('titre').textContent = r.Libelle || 'Nouveau lien d\'export';
  form.elements.Libelle.value = r.Libelle || '';
  form.elements.Libelle.removeAttribute('aria-invalid');
  form.elements.Mail_destinataire.value = r.Mail_destinataire || '';
  form.elements.Mail_destinataire.removeAttribute('aria-invalid');
  const e = sec(r.Expire_le);
  form.elements.Expire_le.value = e === null ? '' : enDate(e);
  for (const k of CASES) form.elements[k].checked = r[k] === true;
  const lien = lienValide(r);
  $('copier').disabled = !lien;
  $('telecharger').href = lien || '#';
  $('telecharger').hidden = !lien || !statut(r).startsWith('Actif');
  modifie = false;
  $('enregistrer').disabled = true;
  $('annuler').disabled = true;
}

function recevoir(recs) {
  lignes = (recs || []).slice().sort((a, b) => String(a.Libelle || '').localeCompare(String(b.Libelle || ''), 'fr'));
  if (choisi !== null && !ligne()) { choisi = null; modifie = false; }
  if (!modifie) remplir();
  lister();
  $('nouveau').disabled = false;
  if ($('etat').textContent === 'Chargement…' || $('etat').textContent.startsWith('Liez')) {
    afficher(lignes.length ? 'Choisissez un lien pour le modifier.' : 'Aucun lien d\'export.');
  }
}

async function agir(actions, ok) {
  try {
    const res = await grist.docApi.applyUserActions(actions);
    if (ok) afficher(ok, 'ok');
    return res;
  } catch (e) {
    afficher('Action impossible : accordez l\'accès complet au widget.', 'erreur');
    return null;
  }
}

async function enregistrer(ev) {
  ev.preventDefault();
  const libelle = form.elements.Libelle.value.trim().replace(/\s+/g, ' ');
  const ok = libelle.length > 0 && libelle.length <= 100;
  form.elements.Libelle.setAttribute('aria-invalid', String(!ok));
  if (!ok) { afficher('Indiquez un libellé.', 'erreur'); return; }
  const mail = form.elements.Mail_destinataire.value.trim();
  form.elements.Mail_destinataire.setAttribute('aria-invalid', String(mail !== '' && !MAIL.test(mail)));
  if (mail !== '' && !MAIL.test(mail)) { afficher('Adresse e-mail invalide (ou laisser vide).', 'erreur'); return; }
  const v = form.elements.Expire_le.value;
  const exp = v ? Date.parse(v + 'T00:00:00Z') / 1000 : null;
  if (v && !Number.isFinite(exp)) { afficher('Date d\'expiration invalide.', 'erreur'); return; }
  const valeurs = { Libelle: libelle, Mail_destinataire: mail, Expire_le: exp };
  for (const k of CASES) valeurs[k] = form.elements[k].checked;
  // Formulaire rafraîchi par onRecords
  modifie = false;
  await agir([['UpdateRecord', TABLE, choisi, valeurs]], 'Lien enregistré.');
}

async function nouveau() {
  if (modifie) { afficher('Enregistrez ou annulez les modifications en cours.', 'erreur'); return; }
  // Valeurs par défaut conseillées ; le jeton est créé par la formule UUID() de la colonne
  const res = await agir([['AddRecord', TABLE, null, { Libelle: '', Actif: true, D1: true, D2: true, Public: true, Prive: true }]], 'Nouveau lien créé : indiquez un libellé puis enregistrez.');
  if (res && res.retValues) { choisi = res.retValues[0]; remplir(); lister(); }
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
  form.addEventListener('input', () => { modifie = true; $('enregistrer').disabled = false; $('annuler').disabled = false; });
  form.addEventListener('submit', enregistrer);
  $('annuler').addEventListener('click', () => { remplir(); afficher(''); });
  $('nouveau').addEventListener('click', nouveau);
  $('copier').addEventListener('click', copier);
  $('renouveler').addEventListener('click', () => confirmer(
    () => agir([['UpdateRecord', TABLE, choisi, { Jeton: crypto.randomUUID() }]], 'Lien renouvelé : l\'ancien ne fonctionne plus.'),
    'Renouveler le lien ? L\'ancien ne fonctionnera plus.'));
  $('supprimer').addEventListener('click', () => confirmer(
    () => agir([['RemoveRecord', TABLE, choisi]], 'Lien supprimé.'),
    'Supprimer ce lien d\'export ? Il ne fonctionnera plus.'));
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
