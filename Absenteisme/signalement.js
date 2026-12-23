// Signalement de niveau 1 en ligne : cinq étapes, contrôles dans la page, puis envoi à n8n, qui recontrôle tout
'use strict';

const $ = (id) => document.getElementById(id);
const ETAPES = ['Votre établissement', 'Élève', 'Responsables légaux', 'Absences', 'Validation'];
const NOMS_MOIS = ['Sept.', 'Oct.', 'Nov.', 'Déc.', 'Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.'];
const NOMS_CLASSES = { PS: 'Petite section', MS: 'Moyenne section', GS: 'Grande section' };
const FIN_ANCIEN_PDF = '2028-09-01';
// Rappels affichés quand une fiche PDF a pré-rempli le formulaire
const RAPPELS = {
  2: 'Votre fiche PDF a pré-rempli ce formulaire. Vérifiez chaque étape et complétez ce que la fiche ne demandait pas.',
  3: 'Absents de la fiche PDF, à compléter : le titre et le lien de parenté de chaque responsable, l\'adresse où vit l\'élève et, s\'il ne vit pas chez un responsable légal, la personne en charge.',
  4: 'Absentes de la fiche PDF, à ajouter si besoin : les absences justifiées fréquentes et les informations complémentaires.',
};
const API_GEO = 'https://geo.api.gouv.fr/';
const CHAMPS_COMMUNE = 'fields=nom,code,codesPostaux,codeDepartement,centre';
// Éléments à contrôler avant de quitter chaque étape
const PREFIXES = { 2: ['eleves'], 3: ['personnes'], 4: ['absences', 'infos'], 5: ['signataire', 'confirme'] };

let service = null;
let voisines = null;
let etab = null;
let etape = 1;
let modifie = false;
let reprise = false;
// Jeton du brouillon ouvert, lu dans la partie de l'adresse qui n'est jamais envoyée au serveur
let jetonBrouillon = '';
let rappelBrouillon = '';
// Clé de cette page : complète le brouillon qu'elle vient de créer, sans pouvoir l'ouvrir
let clePage = '';
let S;

const nouveau = () => ({ eleves: [{}], personnes: [{ cat: 'RL', role: ROLES.RL[0] }], absences: [{ mois: [] }], memes: true, infos: '', signataire: '', confirme: false });

function h(nom, attributs = {}, ...enfants) {
  const e = document.createElement(nom);
  for (const [k, v] of Object.entries(attributs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...enfants.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const lire = (chemin) => chemin.split('.').reduce((o, k) => o?.[k], S);
function ecrire(chemin, v) {
  const cles = chemin.split('.'), fin = cles.pop();
  cles.reduce((o, k) => (o[k] ??= {}), S)[fin] = v;
  modifie = true;
  $('etat').textContent = '';
}
const idDe = (chemin) => 'c-' + chemin.replace(/\./g, '-');
const dateFr = (iso) => iso.split('-').reverse().join('/');

/* ---- Champs ---- */
const messages = (id) => h('div', { id: 'm-' + id, class: 'fr-messages-group', 'aria-live': 'polite' });
function etiquette(id, titre, facultatif, aide) {
  return h('label', { class: 'fr-label', for: id }, titre + (facultatif ? ' (facultatif)' : ''), aide && h('span', { id: 'a-' + id, class: 'fr-hint-text' }, aide));
}
function champ(chemin, titre, o = {}) {
  const id = idDe(chemin), decrit = (o.aide ? 'a-' + id + ' ' : '') + 'm-' + id, v = lire(chemin) ?? '';
  let e;
  if (o.choix) {
    e = h('select', { id, class: 'fr-select' }, h('option', { value: '' }, 'Choisir'), ...o.choix.map((c) => h('option', { value: c }, NOMS_CLASSES[c] || c)));
    e.disabled = !!o.ferme;
    e.value = o.choix.includes(v) && !o.ferme ? v : '';
  } else {
    e = h(o.long ? 'textarea' : 'input', { id, class: 'fr-input', type: o.long ? null : o.type || 'text', rows: o.long, inputmode: o.clavier, maxlength: o.max || 100, autocomplete: 'off', min: o.min, max: o.type === 'date' ? service.jour : null, disabled: o.ferme });
    e.value = o.ferme ? '' : v;
  }
  if (!o.facultatif) e.required = true;
  // Le message disparaît dès que la saisie change, un nouveau contrôle a lieu en quittant l'étape
  e.addEventListener('input', () => message(id, ''));
  e.setAttribute('aria-describedby', decrit);
  e.addEventListener(o.choix ? 'change' : 'input', () => { ecrire(chemin, o.nombre ? (e.value === '' ? null : Number(e.value.replace(',', '.'))) : e.value); if (o.suite) o.suite(e.value); });
  // Mise en forme visible dès la sortie du champ
  if (o.forme) e.addEventListener('change', () => { e.value = o.forme(e.value); ecrire(chemin, e.value); });
  return h('div', { id: 'g-' + id, class: (o.choix ? 'fr-select-group' : 'fr-input-group') + (o.classe ? ' ' + o.classe : '') }, etiquette(id, titre, o.facultatif && !o.muet, o.aide), e, messages(id));
}
function coche(chemin, titre, suite, ferme) {
  const id = idDe(chemin), e = h('input', { id, type: 'checkbox', disabled: ferme, 'aria-describedby': 'm-' + id });
  e.checked = lire(chemin) === true && !ferme;
  e.addEventListener('change', () => { ecrire(chemin, e.checked); message(id, ''); if (chemin.endsWith('.vit')) message('personnes', ''); if (suite) suite(); });
  return h('div', { id: 'g-' + id, class: 'fr-checkbox-group large' }, e, h('label', { class: 'fr-label', for: id }, titre), messages(id));
}

/* ---- Erreurs ---- */
function message(id, texte, type = 'error') {
  const zone = $('m-' + id), groupe = $('g-' + id), cible = $(id);
  if (!zone) return;
  zone.replaceChildren(...(texte ? [h('p', { class: 'fr-message fr-message--' + type }, texte)] : []));
  const base = groupe?.className.match(/fr-(input|select|upload|checkbox)-group/)?.[0];
  if (base) groupe.classList.toggle(base + '--error', !!texte && type === 'error');
  if (cible) cible.setAttribute('aria-invalid', String(!!texte && type === 'error'));
}
function envoi() {
  const absences = S.eleves.map((_, i) => S.absences[S.memes ? 0 : i] || { mois: [] });
  return { ...S, absences: absences.map((a) => ({ ...a, mois: MOIS_ABS.map((_, m) => a.mois?.[m] ?? null) })), uai: etab?.uai };
}
const controler = () => valider(envoi(), { jour: service.jour, type: etab.type, liens: service.liens });
// Affiche les erreurs de l'étape et place le curseur sur la première
function etapeValide(n) {
  const erreurs = controler().erreurs.filter((e) => PREFIXES[n].includes(e.champ.split('.')[0]) && !(S.memes && /^absences\.[1-9]/.test(e.champ)));
  $('etape-' + n).querySelectorAll('.fr-messages-group[id^="m-c-"]').forEach((z) => message(z.id.slice(2), ''));
  for (const z of ['eleves', 'personnes']) message(z, '');
  const vus = new Set();
  for (const e of erreurs) {
    const id = $('m-' + e.champ) ? e.champ : idDe(e.champ);
    if (!vus.has(id)) message(id, e.texte);
    vus.add(id);
  }
  if (!erreurs.length) return true;
  const champs = [...vus].map((id) => $(id)).filter((e) => e && e.matches('input, select, textarea'));
  (champs.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))[0] || $('ajout-PC')).focus();
  $('etat').textContent = erreurs.length > 1 ? erreurs.length + ' points à corriger dans cette étape.' : 'Un point à corriger dans cette étape.';
  $('etat').className = 'etat erreur';
  return false;
}

/* ---- Suggestions (motif combobox) ---- */
function suggestions(entree, titre, chercher, choisir) {
  const liste = h('ul', { id: entree.id + '-liste', class: 'suggestions', role: 'listbox', 'aria-label': titre, hidden: true }), annonce = h('p', { class: 'fr-sr-only', role: 'status' });
  entree.after(liste, annonce);
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': liste.id })) entree.setAttribute(k, v);
  let options = [], actif = -1, tour = 0, attente;
  const fermer = () => { liste.hidden = true; actif = -1; tour++; clearTimeout(attente); entree.setAttribute('aria-expanded', 'false'); entree.removeAttribute('aria-activedescendant'); };
  const activer = (i) => {
    actif = (i + options.length) % options.length;
    [...liste.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === actif)));
    entree.setAttribute('aria-activedescendant', liste.children[actif].id);
    liste.children[actif].scrollIntoView({ block: 'nearest' });
  };
  const prendre = (i) => { const o = options[i]; fermer(); choisir(o); };
  entree.addEventListener('input', () => {
    clearTimeout(attente);
    const n = ++tour;
    attente = setTimeout(async () => {
      const r = await chercher(entree.value);
      if (n !== tour || document.activeElement !== entree) return;
      options = r;
      actif = -1;
      entree.removeAttribute('aria-activedescendant');
      liste.replaceChildren(...r.map((o, i) => h('li', { id: `${liste.id}-${i}`, role: 'option', 'aria-selected': 'false', onmousedown: (ev) => { ev.preventDefault(); prendre(i); } }, o.titre)));
      liste.hidden = !r.length;
      entree.setAttribute('aria-expanded', String(!!r.length));
      annonce.textContent = entree.value.trim().length < 2 ? '' : r.length ? r.length + (r.length > 1 ? ' suggestions' : ' suggestion') : 'Aucune suggestion';
    }, 200);
  });
  entree.addEventListener('keydown', (ev) => {
    if (liste.hidden) return;
    if (ev.key === 'ArrowDown') activer(actif + 1);
    else if (ev.key === 'ArrowUp') activer(actif < 0 ? options.length - 1 : actif - 1);
    else if (ev.key === 'Enter' && actif >= 0) prendre(actif);
    else if (ev.key === 'Escape') fermer();
    else return;
    ev.preventDefault();
  });
  entree.addEventListener('blur', fermer);
}

/* ---- Étape 1 : établissement ---- */
const pourChercher = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function chercherEtab(q) {
  const mots = pourChercher(q).split(' ').filter(Boolean);
  if (mots.join('').length < 2) return [];
  const r = service.etablissements.filter((e) => mots.every((m) => e.cle.includes(m)));
  message('etab', r.length ? '' : 'Aucun établissement ouvert ne correspond. Essayez avec la commune ou l\'UAI.');
  return r.slice(0, 12).map((e) => ({ ...e, titre: `${e.nom}, ${e.commune} (${e.uai})` }));
}
function choisirEtab(e, focus = true) {
  etab = e;
  message('etab', '');
  $('choisi-nom').textContent = `${e.nom}, ${e.commune} (${e.uai})`;
  $('choisi-degre').textContent = e.degre === '1D' ? '1er degré' : '2nd degré';
  $('recherche').hidden = true;
  $('choisi').hidden = false;
  if (focus) $('choisi').focus();
}

/* ---- Étape 2 : élèves ---- */
const boutonRetirer = (texte, action) => h('div', { class: 'actions large' }, h('button', { type: 'button', class: 'fr-btn fr-btn--tertiary-no-outline fr-btn--sm', onclick: action }, texte));
function afficherEleves() {
  $('eleves').replaceChildren(...S.eleves.map((_, i) => {
    const p = `eleves.${i}.`;
    return h('fieldset', { class: 'bloc' }, h('legend', {}, S.eleves.length > 1 ? 'Élève ' + (i + 1) : 'Élève'), h('div', { class: 'champs' },
      champ(p + 'nom', 'Nom', { forme: enCapitales }), champ(p + 'prenom', 'Prénom', { forme: enPrenom }),
      champ(p + 'naissance', 'Date de naissance', { type: 'date' }), champ(p + 'genre', 'Genre', { choix: ['Féminin', 'Masculin'] }),
      champ(p + 'classe', 'Classe', { choix: CLASSES[etab.type] }),
      champ(p + 'ine', 'INE', { forme: enIne, facultatif: true, max: 20, aide: '11 caractères. S\'il est inconnu, le/la gestionnaire absentéisme le complétera.' }),
      S.eleves.length > 1 && boutonRetirer('Retirer l\'élève ' + (i + 1), () => { S.eleves.splice(i, 1); S.absences.splice(i, 1); if (!S.absences.length) S.absences = [{ mois: [] }]; afficherEleves(); $('ajout-eleve').focus(); })));
  }));
  $('ajout-eleve').hidden = S.eleves.length >= LIMITES.eleves;
}

/* ---- Étape 3 : personnes ---- */
async function demander(chemin) {
  const r = await fetch(API_GEO + chemin, { credentials: 'omit', signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('communes');
  return r.json();
}
// Communes du département, chargées une fois
async function chargerVoisines() {
  if (voisines) return;
  try { voisines = await demander(`departements/${service.departement}/communes?${CHAMPS_COMMUNE}`); } catch (e) { voisines = null; }
}
// Point de départ des distances : commune de l'établissement, sinon milieu du département
function repere() {
  const c = voisines.find((x) => x.code === etab.insee)?.centre?.coordinates;
  if (c) return c;
  const p = voisines.map((x) => x.centre?.coordinates).filter(Boolean);
  return [0, 1].map((k) => p.reduce((s, x) => s + x[k], 0) / p.length);
}
function distance([a, b], c) {
  if (!c) return Infinity;
  const [x, y] = c.coordinates;
  return Math.hypot((x - a) * Math.cos(b * Math.PI / 180), y - b);
}
// D'abord les communes du département, puis le nom exact et les plus proches ailleurs
async function chercherCommune(saisie) {
  const q = enCapitales(saisie), cle = (c) => enCapitales(c.nom).replace(/-/g, ' '), mots = q.replace(/-/g, ' ');
  if (q.length < 2) return [];
  const rang = (c) => (cle(c) === mots ? 0 : cle(c).startsWith(mots) ? 1 : 2);
  await chargerVoisines();
  const locales = (voisines || []).filter((c) => (' ' + cle(c)).includes(' ' + mots)).sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, 'fr')).slice(0, 6);
  let autres = [];
  try {
    // Seul le nom de la commune est envoyé à l'API de l'État
    autres = await demander(`communes?${CHAMPS_COMMUNE}&boost=population&limit=${voisines ? 200 : 12}&nom=${encodeURIComponent(q)}`);
    if (voisines) {
      const ici = repere();
      autres = autres.filter((c) => c.codeDepartement !== service.departement).sort((a, b) => rang(a) - rang(b) || distance(ici, a.centre) - distance(ici, b.centre));
    }
  } catch (e) { /* les communes du département restent proposées */ }
  return [...locales, ...autres.slice(0, 12 - locales.length)].map((c) => ({ ...c, titre: `${c.nom} (${c.codeDepartement})` }));
}
function blocPersonne(x, i) {
  const p = `personnes.${i}.`, rl = x.cat === 'RL', ferme = rl && x.etranger === true, accueil = x.role === ACCUEIL, codes = idDe(p + 'codes');
  const verifierCp = () => {
    const connus = x.codes || [];
    message(idDe(p + 'cp'), x.insee && connus.length && x.cp && !connus.includes(x.cp) ? 'Ce code postal ne correspond pas à la commune. Vérifiez-le.' : '', 'warning');
  };
  const cp = champ(p + 'cp', 'Code postal', { clavier: 'numeric', max: 10, ferme, suite: verifierCp });
  const commune = champ(p + 'commune', 'Commune', { forme: enCapitales, classe: 'combo', ferme, suite: () => { x.insee = ''; x.codes = []; } });
  const liste = h('datalist', { id: codes }, ...(x.codes || []).map((c) => h('option', { value: c })));
  cp.append(liste);
  cp.querySelector('input').setAttribute('list', codes);
  const entree = commune.querySelector('input');
  suggestions(entree, 'Communes', chercherCommune, (c) => {
    Object.assign(x, { commune: enCapitales(c.nom), insee: c.code, codes: c.codesPostaux });
    entree.value = x.commune;
    liste.replaceChildren(...c.codesPostaux.map((v) => h('option', { value: v })));
    if (!c.codesPostaux.includes(x.cp)) { x.cp = c.codesPostaux.length === 1 ? c.codesPostaux[0] : ''; cp.querySelector('input').value = x.cp; }
    verifierCp();
    if (!x.cp) cp.querySelector('input').focus();
  });
  const rang = S.personnes.slice(0, i + 1).filter((y) => y.cat === x.cat).length, premier = S.personnes.find((y) => y.cat === 'RL');
  const titre = (rl ? 'Responsable légal ' : 'Personne en charge ') + rang;
  // Réaffiche les blocs quand un choix ouvre ou ferme d'autres champs
  const refaire = (nom) => { afficherPersonnes(); $(idDe(p + nom)).focus(); };
  return h('fieldset', { class: 'bloc' }, h('legend', {}, titre), h('div', { class: 'champs' },
    champ(p + 'role', rl ? 'Rôle' : 'Type', { choix: ROLES[x.cat], suite: (v) => { if ((v === ACCUEIL) !== accueil) refaire('role'); } }),
    champ(p + 'lien', 'Lien de parenté', { choix: service.liens, facultatif: !rl, ferme: accueil, suite: () => refaire('lien') }),
    x.lien === AUTRE && !accueil && champ(p + 'lienAutre', 'Lien de parenté - Autre', { max: 60, aide: 'Par exemple : cousine, ami de la famille' }),
    champ(p + 'titre', 'Titre', { choix: ['Madame', 'Monsieur'] }),
    champ(p + 'nom', 'Nom', { forme: enCapitales }), champ(p + 'prenom', 'Prénom', { forme: enPrenom }),
    rl && coche(p + 'etranger', 'Vit à l\'étranger', () => refaire('etranger'), false),
    ferme && h('p', { class: 'mention large' }, 'Adresse et téléphone non demandés. Aucun courrier postal n\'est envoyé à ce responsable : son e-mail est obligatoire.'),
    rl && x !== premier && !ferme && !premier.etranger && h('div', { class: 'actions large' }, h('button', { type: 'button', class: 'fr-btn fr-btn--tertiary fr-btn--sm', onclick: () => { for (const k of ['adresse', 'cp', 'commune', 'insee', 'codes']) x[k] = premier[k]; afficherPersonnes(); $(idDe(p + 'adresse')).focus(); } }, 'Reprendre l\'adresse du responsable légal 1')),
    champ(p + 'adresse', 'Adresse', { classe: 'large', max: 300, ferme }), commune, cp,
    champ(p + 'tel', 'Téléphone', { type: 'tel', facultatif: true, max: 30, forme: enTel, ferme, aide: '10 chiffres' }), champ(p + 'mail', 'E-mail', { type: 'email', facultatif: !ferme, max: 254, aide: 'Par exemple nom@exemple.fr' }),
    coche(p + 'vit', 'L\'élève vit à cette adresse', null, ferme),
    x !== premier && boutonRetirer('Retirer : ' + titre.toLowerCase(), () => { S.personnes.splice(i, 1); afficherPersonnes(); $('ajout-' + x.cat).focus(); })));
}
function afficherPersonnes() {
  // Responsables légaux d'abord
  S.personnes.sort((a, b) => (a.cat === b.cat ? 0 : a.cat === 'RL' ? -1 : 1));
  $('personnes').replaceChildren(...S.personnes.map(blocPersonne));
  for (const c of ['RL', 'PC']) $('ajout-' + c).hidden = S.personnes.filter((x) => x.cat === c).length >= LIMITES[c];
}
function ajouterPersonne(cat) {
  const pris = S.personnes.map((x) => x.role), x = { cat, role: cat === 'RL' ? ROLES.RL.find((r) => !pris.includes(r)) : '' };
  S.personnes.push(x);
  afficherPersonnes();
  $(idDe(`personnes.${S.personnes.indexOf(x)}.role`)).focus();
}

/* ---- Étape 4 : absences ---- */
function grille(i, titre) {
  const a = (S.absences[i] ??= { mois: [] }), an = anneeScolaire(service.jour), fin = rangMois(service.jour);
  const total = h('p', { class: 'total', role: 'status' });
  const calculer = () => {
    const v = (a.mois || []).filter((x) => Number.isInteger(x) && x > 0), s = v.reduce((x, y) => x + y, 0);
    total.replaceChildren(h('strong', {}, 'Total : ' + s + (s > 1 ? ' demi-journées' : ' demi-journée')), s && Math.max(...v) < service.seuil ? `. Aucun mois n'atteint ${service.seuil} demi-journées : le signalement pourrait être refusé.` : '');
  };
  const nombre = h('div', { class: 'champs' });
  const suite = () => nombre.replaceChildren(...(a.justifiees ? [champ(`absences.${i}.nb`, 'Nombre de demi-journées justifiées', { nombre: true, clavier: 'numeric', max: 3 })] : []));
  calculer();
  suite();
  return h('fieldset', { class: 'bloc' }, h('legend', {}, titre),
    h('div', { class: 'mois' }, ...NOMS_MOIS.map((m, k) => champ(`absences.${i}.mois.${k}`, `${m} ${an + (k > 3 ? 1 : 0)}`, { nombre: true, clavier: 'numeric', max: 2, facultatif: true, muet: true, ferme: k > fin, suite: calculer }))),
    total, coche(`absences.${i}.justifiees`, 'Absences justifiées fréquentes (facultatif)', suite), nombre);
}
function afficherAbsences() {
  const plusieurs = S.eleves.length > 1, nom = (x) => `${enPrenom(x.prenom)} ${enCapitales(x.nom)}`;
  if (!plusieurs) S.memes = true;
  $('mode').replaceChildren(...(plusieurs ? [h('fieldset', { class: 'fr-fieldset' }, h('legend', { class: 'fr-fieldset__legend fr-fieldset__legend--regular' }, 'Absences de la fratrie'),
    ...[[true, 'Identiques pour tous les enfants'], [false, 'Différentes selon l\'enfant']].map(([v, t], k) => {
      const e = h('input', { type: 'radio', id: 'memes-' + k, name: 'memes' });
      e.checked = S.memes === v;
      e.addEventListener('change', () => { S.memes = v; if (!v) S.eleves.forEach((_, i) => { if (!S.absences[i]) S.absences[i] = { ...S.absences[0], mois: [...(S.absences[0].mois || [])] }; }); afficherAbsences(); $('memes-' + k).focus(); });
      return h('div', { class: 'fr-fieldset__element fr-fieldset__element--inline' }, h('div', { class: 'fr-radio-group' }, e, h('label', { class: 'fr-label', for: 'memes-' + k }, t)));
    }))] : []));
  $('absences').replaceChildren(...(S.memes ? [grille(0, plusieurs ? 'Tous les enfants' : nom(S.eleves[0]))] : S.eleves.map((x, i) => grille(i, nom(x)))));
  $('infos-zone').replaceChildren(champ('infos', 'Informations complémentaires', { long: 5, facultatif: true, max: LIMITES.infos, aide: 'Contexte, actions engagées, échanges avec la famille. ' + LIMITES.infos + ' caractères au maximum.' }));
}

/* ---- Étape 5 : récapitulatif et signature ---- */
function afficherRecap() {
  const { propre } = controler();
  const bloc = (titre, n, lignes) => h('section', {}, h('div', { class: 'recap-titre' }, h('h3', { class: 'fr-h6' }, titre), h('button', { type: 'button', class: 'fr-btn fr-btn--tertiary fr-btn--sm', 'aria-label': 'Modifier : ' + titre, onclick: () => aller(n) }, 'Modifier')),
    h('dl', { class: 'recap' }, ...lignes.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))));
  const abs = (a) => {
    const m = a.mois.map((v, k) => (v ? `${NOMS_MOIS[k]} ${v}` : '')).filter(Boolean).join(', '), s = a.mois.reduce((x, y) => x + (y || 0), 0);
    return [s ? `${s} non justifiées (${m})` : 'Aucune absence non justifiée', a.justifiees && `${a.nb} justifiées`].filter(Boolean).join('\n');
  };
  $('recap').replaceChildren(
    bloc('Établissement', 1, [['Nom', `${etab.nom}, ${etab.commune}`], ['UAI', etab.uai]]),
    bloc(propre.eleves.length > 1 ? 'Élèves' : 'Élève', 2, propre.eleves.map((x) => [`${x.nom} ${x.prenom}`, `${x.genre === 'Féminin' ? 'Née' : 'Né'} le ${dateFr(x.naissance)}\nClasse : ${NOMS_CLASSES[x.classe] || x.classe}\nINE : ${x.ine || 'non renseigné'}`])),
    bloc('Responsables légaux et personnes en charge', 3, propre.personnes.map((x) => [[x.role, x.lien].filter(Boolean).join(', '), [`${x.titre} ${x.nom} ${x.prenom}`, ...(x.etranger ? ['Vit à l\'étranger'] : [x.adresse, `${x.cp} ${x.commune}`]), x.tel, x.mail, x.vit && 'L\'élève vit à cette adresse'].filter(Boolean).join('\n')])),
    bloc('Demi-journées d\'absence', 4, [...propre.eleves.slice(0, S.memes ? 1 : undefined).map((x, i) => [S.memes && propre.eleves.length > 1 ? 'Tous les enfants' : `${x.nom} ${x.prenom}`, abs(propre.absences[i])]), ...(propre.infos ? [['Informations complémentaires', propre.infos]] : [])]));
  const pret = () => { $('continuer').disabled = !(S.confirme && ligne(S.signataire)); };
  $('signature').replaceChildren(h('section', {}, h('h3', { class: 'fr-h6' }, 'Confirmation'),
    coche('confirme', `Je confirme le signalement d'absentéisme de niveau 1 pour ${propre.eleves.map((x) => `${x.prenom} ${x.nom}`).join(', ')}`, pret),
    champ('signataire', 'Nom et prénom du signataire', { suite: pret }),
    h('p', {}, `À ${etab.commune}, le ${dateFr(service.jour)}`),
    h('p', { class: 'mention' }, 'Cochez la case et indiquez votre nom pour pouvoir envoyer le signalement.')));
  pret();
}

/* ---- Navigation ---- */
const AFFICHER = { 2: afficherEleves, 3: afficherPersonnes, 4: afficherAbsences, 5: afficherRecap };
function aller(n, historique = true) {
  etape = n;
  ETAPES.forEach((_, i) => { $('etape-' + (i + 1)).hidden = i + 1 !== n; });
  $('continuer').disabled = false;
  if (AFFICHER[n]) AFFICHER[n]();
  $('titre-etape').replaceChildren(h('span', { class: 'fr-stepper__state' }, `Étape ${n} sur ${ETAPES.length}`), n === 2 && S.eleves.length > 1 ? 'Élèves' : ETAPES[n - 1]);
  $('frise').setAttribute('data-fr-current-step', n);
  $('suivante').replaceChildren(...(n < ETAPES.length ? [h('span', { class: 'fr-text--bold' }, 'Étape suivante : '), ETAPES[n]] : []));
  $('consigne').textContent = n === 2 || n === 3 ? 'Tous les champs sont obligatoires, sauf mention contraire.' : '';
  $('repris').textContent = rappelBrouillon || (reprise && RAPPELS[n]) || '';
  $('repris').hidden = n === 1 || !$('repris').textContent;
  $('navigation').hidden = n === 1;
  $('continuer').textContent = n === ETAPES.length ? 'Envoyer le signalement' : 'Continuer';
  $('etat').textContent = '';
  if (historique) history.pushState({ etape: n }, '');
  $('titre-etape').focus();
  window.scrollTo(0, 0);
}
const occupe = () => $('continuer').getAttribute('aria-disabled') === 'true';
function occuper(oui, texte) {
  for (const b of ['continuer', 'brouillon']) if (oui) $(b).setAttribute('aria-disabled', 'true'); else $(b).removeAttribute('aria-disabled');
  $('precedent').disabled = oui;
  if (oui) { $('etat').className = 'etat'; $('etat').textContent = texte; }
}
async function envoyer(url, corps) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), credentials: 'omit', signal: AbortSignal.timeout(60000) });
  const recu = r.ok ? await r.json() : {};
  if (recu.ok !== true) throw new Error(String(r.status));
  return recu;
}
function vider() {
  S = nouveau();
  jetonBrouillon = rappelBrouillon = clePage = '';
}
// Message final ; la saisie n'est gardée que pour un brouillon
function terminer(titre, texte, garder = false) {
  modifie = false;
  $('succes-titre').textContent = titre;
  $('succes-texte').textContent = texte;
  $('formulaire').hidden = true;
  $('succes').hidden = false;
  $('poursuivre').hidden = !garder;
  $('succes').focus();
  if (!garder) vider();
  history.replaceState({ etape: 1 }, '', location.pathname + location.search);
}
async function suivre(ev) {
  ev.preventDefault();
  if (etape === 1 || occupe()) return;
  if (!etapeValide(etape)) return;
  if (etape < ETAPES.length) { aller(etape + 1); return; }
  const premiere = [2, 3, 4].find((n) => controler().erreurs.some((e) => PREFIXES[n].includes(e.champ.split('.')[0])));
  if (premiere) { aller(premiere); etapeValide(premiere); return; }
  occuper(true, 'Envoi en cours…');
  try {
    await envoyer(CONFIG.signalementEnvoyer, { ...envoi(), brouillon: jetonBrouillon, page: clePage, site: $('site').value });
    terminer('Signalement transmis', `Vous allez recevoir sur la boîte e-mail de votre établissement un récépissé ${S.eleves.length > 1 ? 'par élève, ' : ''}portant le numéro du dossier. Le dossier en PDF, à archiver, vous sera envoyé une fois le signalement validé par la DSDEN.`);
  } catch (e) {
    $('etat').className = 'etat erreur';
    $('etat').textContent = { 400: 'Le signalement a été refusé. Vérifiez chaque étape, puis réessayez.', 429: 'Trop de signalements reçus aujourd\'hui. Réessayez demain ou contactez la DSDEN.' }[e.message] || 'L\'envoi n\'a pas pu être confirmé. Votre saisie est conservée : réessayez dans quelques minutes, sans fermer cette page.';
  } finally {
    occuper(false);
  }
}

/* ---- Brouillon : enregistré sans contrôle, repris par le lien reçu par e-mail ---- */
async function enregistrerBrouillon() {
  if (etape === 1 || occupe()) return;
  occuper(true, 'Enregistrement du brouillon…');
  try {
    const { eleves, personnes, absences, memes, infos } = S;
    if (!jetonBrouillon) clePage ||= crypto.randomUUID();
    const r = await envoyer(CONFIG.brouillon, { action: 'enregistrer', uai: etab.uai, brouillon: jetonBrouillon, page: clePage, saisie: { eleves, personnes, absences, memes, infos, etape }, site: $('site').value });
    terminer('Brouillon enregistré', (r.nouveau ? 'Un e-mail contenant le lien « Finaliser le signalement » vient d\'être envoyé sur la boîte de votre établissement.' : 'Le lien « Finaliser le signalement » déjà reçu par votre établissement reste valable.')
      + ` Le signalement n'est pas encore transmis à la DSDEN. Sans action de votre part, ce brouillon sera supprimé le ${dateFr(r.fin)}.`, true);
  } catch (e) {
    $('etat').className = 'etat erreur';
    $('etat').textContent = { 409: 'Le brouillon ne peut pas être enregistré : aucun e-mail ne peut être envoyé à cet établissement. Terminez le signalement ou contactez la DSDEN.', 429: 'Trop de brouillons enregistrés aujourd\'hui. Terminez le signalement ou réessayez demain.' }[e.message] || 'Le brouillon n\'a pas pu être enregistré. Votre saisie est conservée : réessayez dans quelques minutes, sans fermer cette page.';
  } finally {
    occuper(false);
  }
}
// Renvoie l'étape à afficher, ou 1 si le lien n'est plus valable
async function lireBrouillon() {
  let r;
  try { r = await envoyer(CONFIG.brouillon, { action: 'ouvrir', brouillon: jetonBrouillon }); } catch (e) {
    if (e.message !== '404' && e.message !== '400') throw e;
    jetonBrouillon = '';
    $('expire-texte').textContent = 'Ce brouillon n\'est plus disponible : le signalement a déjà été envoyé, ou le brouillon a été supprimé. Pour un nouveau signalement, recherchez votre établissement ci-dessous.';
    $('expire').hidden = false;
    return 1;
  }
  const { etape: n, ...saisie } = r.contenu, vide = nouveau();
  S = { ...vide, ...Object.fromEntries(Object.entries(saisie).filter(([, v]) => !Array.isArray(v) || v.length)) };
  // Les mois d'une année scolaire passée ne sont pas repris
  if (anneeScolaire(r.cree) !== anneeScolaire(service.jour)) S.absences = vide.absences;
  rappelBrouillon = `Brouillon du ${dateFr(r.cree)} repris. Sans action de votre part, il sera supprimé le ${dateFr(r.fin)}.`;
  const e = service.etablissements.find((x) => x.uai === r.uai);
  if (!e) return 1;
  choisirEtab(e, false);
  return n;
}

/* ---- Reprise de l'ancien PDF, lu dans le navigateur ---- */
function reprendre(c) {
  const lu = (n) => ligne(c[n]);
  if (!Object.keys(c).length) throw new Error('Cette fiche a été scannée, imprimée ou convertie. Choisissez le PDF rempli à l\'écran, ou saisissez le signalement en ligne.');
  if (!['ecole', 'eleve_nom', 'eleve_date_naissance', 'resp_legal_1_nom', 'demi_jour_abs_09_2', 'date_envoi_dossier_proc'].every((n) => n in c)) throw new Error('Ce PDF n\'est pas la fiche de signalement du 1er degré.');
  const uai = (/(\d{7}[A-Z])$/.exec(lu('ecole').toUpperCase()) || [])[1], e = service.etablissements.find((x) => x.uai === uai);
  const s = nouveau(), n = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(lu('eleve_date_naissance'));
  const iso = n ? `${n[3].length === 2 ? '20' + n[3] : n[3]}-${n[2].padStart(2, '0')}-${n[1].padStart(2, '0')}` : '';
  s.eleves[0] = { nom: enCapitales(c.eleve_nom), prenom: enPrenom(c.eleve_prenom), naissance: dateIso(iso) ? iso : '', genre: { F: 'Féminin', G: 'Masculin' }[lu('eleve_sexe').toUpperCase()] || '', classe: lu('eleve_classe').toUpperCase(), ine: enIne(c['Zone de texte 1']) };
  const fin = rangMois(service.jour);
  s.absences[0].mois = ['09', '10', '11', '12', '01', '02', '03', '04', '05', '06', '09_2'].map((m, k) => (k <= fin && /^\d{1,2}$/.test(lu('demi_jour_abs_' + m)) ? Number(lu('demi_jour_abs_' + m)) : null));
  const rl = [1, 2].filter((i) => lu(`resp_legal_${i}_nom`)).map((i) => {
    // Nom et prénom sont dans un seul champ : les mots en capitales forment le nom
    const mots = lu(`resp_legal_${i}_nom`).split(' '), maj = (m) => /\p{Lu}{2}|^\p{Lu}'\p{Lu}/u.test(m) && m === m.toUpperCase(), noms = mots.filter(maj), autres = mots.filter((m) => !maj(m)), separe = noms.length && autres.length;
    const lieu = String(c[`resp_legal_${i}_adresse`] ?? '').split(/[\r\n]+/).map(ligne).filter(Boolean).join(', '), m = /^(.*?)[\s,-]*\b(\d{5})\b[\s,-]*([^\d]*)$/.exec(lieu);
    return { cat: 'RL', role: ROLES.RL[i - 1], nom: enCapitales(separe ? noms.join(' ') : mots.join(' ')), prenom: separe ? enPrenom(autres.join(' ')) : '', adresse: m ? m[1] : lieu, cp: m ? m[2] : '', commune: m ? enCapitales(m[3]) : '', tel: enTel(lu(`resp_legal_${i}_tel`)), mail: lu(`resp_legal_${i}_email`) };
  });
  if (rl.length) s.personnes = rl;
  S = s;
  modifie = true;
  reprise = true;
  if (e) choisirEtab(e);
  else { message('etab', 'Fiche lue, mais son école n\'est pas reconnue. Recherchez-la ici.', 'info'); $('etab').focus(); }
}
async function choisirPdf() {
  const f = $('pdf').files[0];
  message('pdf', '');
  if (!f) return;
  try {
    if (f.size > MAX) throw new Error('Ce fichier dépasse 10 Mo.');
    const contenu = new Uint8Array(await f.arrayBuffer());
    let c;
    try { c = lireChamps(contenu); } catch (e) { throw new Error(/protégé/.test(e.message) ? 'Ce PDF est protégé. Enregistrez la fiche sans mot de passe.' : 'Ce fichier est illisible. Choisissez la fiche PDF remplie et enregistrée.'); }
    reprendre(c);
  } catch (e) {
    message('pdf', e.name === 'NotReadableError' ? 'Ce fichier ne peut pas être ouvert. Choisissez-le à nouveau.' : e.message);
  }
}

/* ---- Démarrage ---- */
function enPanne() {
  $('chargement').hidden = true;
  $('panne').hidden = false;
  $('panne').focus();
}
async function ouvrir() {
  const parametres = new URLSearchParams(location.search), jeton = parametres.get('etab') || '';
  try {
    const r = await fetch(CONFIG.signalementOuvrir, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etab: jeton }), credentials: 'omit', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('service');
    service = await r.json();
    if (!service.etablissements?.length || !service.liens?.length) throw new Error('service');
  } catch (e) {
    enPanne();
    return;
  }
  service.etablissements.forEach((e) => { e.cle = pourChercher(`${e.nom} ${e.commune} ${e.uai}`); });
  S = nouveau();
  suggestions($('etab'), 'Établissements', chercherEtab, choisirEtab);
  $('ancien').hidden = service.jour >= FIN_ANCIEN_PDF;
  // Arrivée depuis la page de dépôt : la fiche passe avant la recherche
  if (parametres.has('fiche') && !$('ancien').hidden) { $('ancien').open = true; $('recherche').prepend($('ancien')); }
  $('expire').hidden = !jeton || !!service.uai;
  const e = service.etablissements.find((x) => x.uai === service.uai);
  if (e) choisirEtab(e, false);
  let depart = 1;
  jetonBrouillon = (/^#brouillon=([0-9a-f-]{36})$/i.exec(location.hash) || [])[1] || '';
  if (jetonBrouillon) try { depart = await lireBrouillon(); } catch (err) { enPanne(); return; }
  $('chargement').hidden = true;
  $('formulaire').hidden = false;
  history.replaceState({ etape: 1 }, '');
  aller(depart, depart > 1);
}

$('confirmer').addEventListener('click', () => aller(2));
$('changer').addEventListener('click', () => { etab = null; $('choisi').hidden = true; $('recherche').hidden = false; $('etab').value = ''; $('etab').focus(); });
$('ajout-eleve').addEventListener('click', () => { S.eleves.push({}); modifie = true; afficherEleves(); $(idDe(`eleves.${S.eleves.length - 1}.nom`)).focus(); });
for (const c of ['RL', 'PC']) $('ajout-' + c).addEventListener('click', () => ajouterPersonne(c));
$('pdf').addEventListener('change', choisirPdf);
$('formulaire').addEventListener('submit', suivre);
$('brouillon').addEventListener('click', enregistrerBrouillon);
$('precedent').addEventListener('click', () => aller(etape - 1));
$('poursuivre').addEventListener('click', () => { $('succes').hidden = true; $('formulaire').hidden = false; aller(etape); });
$('autre').addEventListener('click', () => { vider(); $('succes').hidden = true; $('formulaire').hidden = false; if (reprise) $('changer').click(); reprise = false; $('pdf').value = ''; aller(1); });
window.addEventListener('popstate', (ev) => { const n = ev.state?.etape; if (n && etab && !$('formulaire').hidden) aller(Math.min(n, etape), false); });
window.addEventListener('beforeunload', (ev) => { if (modifie) ev.preventDefault(); });
ouvrir();
