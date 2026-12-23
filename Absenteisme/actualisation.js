// Signalement de niveau 2 ou 3 : absences actualisées, à partir du lien à usage unique
'use strict';

const $ = (id) => document.getElementById(id);
const MOIS = ['Sept.', 'Oct.', 'Nov.', 'Déc.', 'Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.'];
const jeton = (/^#jeton=([0-9a-f-]{36})$/i.exec(location.hash) || [])[1] || '';
let dossier = null, choisis = [], memes = false, saisies = {}, occupe = false, modifie = false;

function h(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) if (v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  e.append(...enfants.filter(Boolean));
  return e;
}
const nom = (x) => `${x.prenom} ${x.nom}`;
const dateFr = (iso) => iso.split('-').reverse().join('/');

function conclure(type, titre, texte, lien) {
  $('chargement').hidden = $('formulaire').hidden = true;
  $('message').className = 'fr-alert fr-alert--' + type;
  $('message-titre').textContent = titre;
  $('message-texte').textContent = texte;
  $('message').hidden = false;
  $('nouveau-lien').hidden = !lien;
  $('message').focus();
}
function message(id, texte) {
  $('m-' + id).replaceChildren(...(texte ? [h('p', { class: 'fr-message fr-message--error' }, texte)] : []));
  const base = $('g-' + id).className.match(/fr-(input|checkbox)-group/)[0];
  $('g-' + id).classList.toggle(base + '--error', !!texte);
  $(id).setAttribute('aria-invalid', String(!!texte));
}
async function appeler(corps) {
  const r = await fetch(CONFIG.actualisation, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corps, jeton }), credentials: 'omit', signal: AbortSignal.timeout(60000) });
  const recu = r.ok ? await r.json() : {};
  if (recu.ok !== true) throw new Error(String(r.status));
  return recu;
}

/* ---- Absences : valeur déclarée en lecture seule, total actualisé dessous ---- */
const cles = () => (memes ? ['tous'] : choisis.map((x) => x.id));
const saisie = (cle) => (saisies[cle] ??= MOIS.map(() => ''));
function grille(cle, titre, declare) {
  const dernier = rangMois(dossier.jour);
  return h('fieldset', { class: 'bloc' }, h('legend', {}, titre), h('div', { class: 'mois' }, ...MOIS.slice(0, dernier + 1).map((m, k) => {
    const id = `c-${cle}-${k}`, e = h('input', { id, class: 'fr-input', type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', 'aria-describedby': (declare ? `d-${id} ` : '') + 'm-' + id });
    e.value = saisie(cle)[k];
    e.addEventListener('input', () => { saisie(cle)[k] = e.value.trim(); modifie = true; message(id, ''); });
    return h('div', { id: 'g-' + id, class: 'fr-input-group' }, h('label', { class: 'fr-label', for: id }, m, declare && h('span', { id: 'd-' + id, class: 'fr-hint-text' }, `Déclaré : ${declare[k]}`)), e, h('div', { id: 'm-' + id, class: 'fr-messages-group', 'aria-live': 'polite' }));
  })));
}
function afficherAbsences() {
  choisis = dossier.enfants.filter((x, i) => !i || $('avec-' + x.id).checked);
  if (choisis.length < 2) memes = false;
  $('mode').replaceChildren(...(choisis.length > 1 ? [h('fieldset', { class: 'fr-fieldset' }, h('legend', { class: 'fr-fieldset__legend fr-fieldset__legend--regular' }, 'Absences de la fratrie'),
    ...[[true, 'Identiques pour tous les enfants'], [false, 'Différentes selon l\'enfant']].map(([v, texte], k) => {
      const e = h('input', { type: 'radio', id: 'memes-' + k, name: 'memes' });
      e.checked = memes === v;
      e.addEventListener('change', () => { memes = v; afficherAbsences(); $('memes-' + k).focus(); });
      return h('div', { class: 'fr-fieldset__element fr-fieldset__element--inline' }, h('div', { class: 'fr-radio-group' }, e, h('label', { class: 'fr-label', for: 'memes-' + k }, texte)));
    }))] : []));
  // Valeurs déclarées différentes : elles ne sont rappelées que dans les grilles par enfant
  const communes = choisis.every((x) => x.declare.join() === choisis[0].declare.join());
  $('absences').replaceChildren(...(memes ? [grille('tous', 'Tous les enfants', communes && choisis[0].declare)] : choisis.map((x) => grille(x.id, nom(x), x.declare))));
  $('confirme-texte').textContent = `Je confirme le signalement d'absentéisme de niveau ${dossier.niveau} pour ${choisis.map(nom).join(', ')}`;
}
function afficher() {
  const [x, ...autres] = dossier.enfants;
  document.title = document.querySelector('h1').textContent = `Signalement d'absentéisme de niveau ${dossier.niveau}`;
  $('eleve').textContent = [nom(x), x.classe].filter(Boolean).join(', ');
  $('etablissement').textContent = dossier.etablissement;
  $('fratrie').replaceChildren(...(autres.length ? [h('fieldset', { class: 'fr-fieldset' }, h('legend', { class: 'fr-fieldset__legend fr-fieldset__legend--regular' }, 'Frères et sœurs suivis au même niveau : à inclure dans ce signalement\u00a0?'),
    ...autres.map((f) => {
      const e = h('input', { type: 'checkbox', id: 'avec-' + f.id });
      e.addEventListener('change', afficherAbsences);
      return h('div', { class: 'fr-fieldset__element' }, h('div', { class: 'fr-checkbox-group' }, e, h('label', { class: 'fr-label', for: 'avec-' + f.id }, [nom(f), f.classe].filter(Boolean).join(', '))));
    }))] : []));
  $('date').textContent = `Le ${dateFr(dossier.jour)}`;
  afficherAbsences();
  $('chargement').hidden = true;
  $('formulaire').hidden = false;
}

/* ---- Contrôle et envoi ---- */
function controler() {
  const erreurs = [], non = (id, texte) => { message(id, texte); erreurs.push(id); };
  for (const id of ['confirme', 'signataire']) message(id, '');
  for (const cle of cles()) {
    const dernier = rangMois(dossier.jour), v = saisie(cle);
    let faux = false;
    for (let k = 0; k <= dernier; k++) {
      message(`c-${cle}-${k}`, '');
      if (v[k] && !(/^\d{1,2}$/.test(v[k]) && Number(v[k]) <= 62)) { non(`c-${cle}-${k}`, 'Nombre de 0 à 62.'); faux = true; }
    }
    if (faux) continue;
    const declares = memes ? choisis : [choisis.find((x) => x.id === cle)];
    if (!declares.every((x) => v.some((n, k) => n && Number(n) !== x.declare[k]))) non(`c-${cle}-${dernier}`, 'Complétez ou corrigez au moins un mois.');
  }
  if (!$('confirme').checked) non('confirme', 'Cochez la case pour confirmer le signalement.');
  if (!/\p{L}{2}/u.test($('signataire').value)) non('signataire', 'Indiquez vos nom et prénom.');
  if (erreurs.length) {
    $(erreurs[0]).focus();
    $('etat').className = 'etat erreur';
    $('etat').textContent = erreurs.length > 1 ? erreurs.length + ' points à corriger.' : 'Un point à corriger.';
  }
  return !erreurs.length;
}
async function envoyer(ev) {
  ev.preventDefault();
  if (occupe || !controler()) return;
  occupe = true;
  $('envoyer').setAttribute('aria-disabled', 'true');
  $('etat').className = 'etat';
  $('etat').textContent = 'Envoi en cours…';
  const enfants = choisis.map((x) => ({ id: x.id, mois: saisie(memes ? 'tous' : x.id).map((v) => (v === '' ? null : Number(v))) }));
  try {
    await appeler({ action: 'envoyer', site: $('site').value, saisie: { enfants, infos: $('infos').value, signataire: ligne($('signataire').value), confirme: true } });
    modifie = false;
    conclure('success', 'Signalement transmis', `Vous allez recevoir sur la boîte e-mail de votre établissement un récépissé${choisis.length > 1 ? ' par élève' : ''}. Le dossier actualisé en PDF, à archiver, vous sera envoyé une fois le signalement validé par la DSDEN.`);
  } catch (e) {
    if (e.message === '404') { modifie = false; perime(); return; }
    $('etat').className = 'etat erreur';
    $('etat').textContent = e.message === '400' ? 'Le signalement a été refusé. Vérifiez votre saisie, puis réessayez.' : 'L\'envoi n\'a pas pu être confirmé. Votre saisie est conservée : réessayez dans quelques minutes, sans fermer cette page.';
  } finally {
    occupe = false;
    $('envoyer').removeAttribute('aria-disabled');
  }
}
const perime = () => conclure('warning', 'Ce lien n\'est plus valable', 'Il a déjà servi, ou il a plus de 24 heures.', true);

async function ouvrir() {
  if (!jeton) { perime(); return; }
  try { dossier = await appeler({ action: 'ouvrir' }); } catch (e) {
    if (['404', '400'].includes(e.message)) perime();
    else conclure('error', 'Service momentanément indisponible', 'Rien n\'a été enregistré. Rechargez la page dans quelques minutes.');
    return;
  }
  afficher();
}
$('formulaire').addEventListener('submit', envoyer);
$('formulaire').addEventListener('input', () => { $('etat').textContent = ''; });
for (const id of ['confirme', 'signataire']) $(id).addEventListener('input', () => { modifie = true; message(id, ''); });
$('infos').addEventListener('input', () => { modifie = true; });
window.addEventListener('beforeunload', (ev) => { if (modifie) ev.preventDefault(); });
ouvrir();
