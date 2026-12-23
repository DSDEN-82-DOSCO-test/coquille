// Demande du lien d'actualisation, à partir du numéro de dossier
'use strict';

const $ = (id) => document.getElementById(id);
const enNumero = (v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
let occupe = false;

function erreur(texte) {
  const p = document.createElement('p');
  p.className = 'fr-message fr-message--error';
  p.textContent = texte;
  $('m-numdos').replaceChildren(...(texte ? [p] : []));
  $('g-numdos').classList.toggle('fr-input-group--error', !!texte);
  $('numdos').setAttribute('aria-invalid', String(!!texte));
  if (texte) $('numdos').focus();
}
function dire(texte, classe = '') {
  $('etat').className = 'etat ' + classe;
  $('etat').textContent = texte;
}

async function envoyer(ev) {
  ev.preventDefault();
  if (occupe) return;
  const numdos = enNumero($('numdos').value);
  $('numdos').value = numdos;
  dire('');
  if (!/^[2-9A-HJ-NP-Z]{5}$/.test(numdos)) { erreur('Le numéro compte 5 caractères, sans 0, 1, I ni O.'); return; }
  erreur('');
  occupe = true;
  $('envoyer').setAttribute('aria-disabled', 'true');
  dire('Envoi en cours…');
  let statut = 0;
  try {
    const r = await fetch(CONFIG.actualisation, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'demander', numdos, site: $('site').value }), credentials: 'omit', signal: AbortSignal.timeout(60000) });
    statut = r.status;
    if (r.ok && (await r.json()).ok !== true) statut = 0;
  } catch (e) { statut = 0; }
  occupe = false;
  $('envoyer').removeAttribute('aria-disabled');
  dire('');
  if (statut === 200) {
    $('formulaire').hidden = true;
    $('succes').hidden = false;
    $('succes').focus();
  } else if (statut === 404 || statut === 400) erreur('Le numéro de dossier indiqué n\'a pas été reconnu.');
  else if (statut === 410) {
    erreur('Ce dossier date d\'une année scolaire passée. Déposez un nouveau signalement de niveau 1.');
    const a = document.createElement('a');
    a.href = 'signalement.html';
    a.className = 'fr-link';
    a.textContent = 'Déposer un nouveau signalement';
    $('m-numdos').append(a);
  } else dire({ 409: 'Aucun e-mail ne peut être envoyé à cet établissement. Contactez la DSDEN.', 429: 'Trop de demandes. Réessayez demain ou contactez la DSDEN.' }[statut] || 'Le service ne répond pas. Réessayez dans quelques minutes.', 'erreur');
}

$('numdos').value = enNumero(new URLSearchParams(location.search).get('numdos') || '').slice(0, 5);
$('numdos').addEventListener('input', () => erreur(''));
$('formulaire').addEventListener('submit', envoyer);
