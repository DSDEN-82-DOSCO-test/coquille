// Widget Grist : propositions de fratrie, fratries, ajout et retrait d'un enfant.
// Il écrit seulement la décision dans Dossiers ; n8n l'applique et note le résultat.
'use strict';

const $ = (id) => document.getElementById(id);
const ATTENTE = 1500, ESSAIS = 27;
const seulementPropositions = new URLSearchParams(location.search).get('vue') === 'propositions';

let dossiers = new Map(), fratries = [], choisis = new Map(), occupe = false, aRelire = false;

const norme = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nom = (f) => [f.nom, f.prenom].filter(Boolean).join(' ') || 'Dossier ' + f.num;
const texte = (f) => norme([f.nom, f.prenom, f.etab, f.num, f.classe].join(' '));
const pluriel = (n, un, des) => `${n} ${n > 1 ? des : un}`;

function el(balise, props = {}, ...enfants) {
  const e = Object.assign(document.createElement(balise), props);
  e.append(...enfants.filter(Boolean));
  return e;
}

function bouton(libelle, detail, action, secondaire) {
  const b = el('button', { type: 'button', className: 'fr-btn fr-btn--sm' + (secondaire ? ' fr-btn--secondary' : ''), disabled: occupe }, libelle);
  if (detail) b.append(el('span', { className: 'fr-sr-only', textContent: ' ' + detail }));
  b.addEventListener('click', action);
  return b;
}

function dire(message, classe, focus) {
  $('etat').textContent = message;
  $('etat').className = 'etat ' + (classe || '');
  if (focus) $('etat').focus();
}

// Accord selon le genre de l'élève
const ne = (f) => ({ Féminin: 'née le ', Masculin: 'né le ' })[f.genre || (dossiers.get(f.id) || {}).Genre] || 'né(e) le ';

function lireFiches(v) {
  try { const l = JSON.parse(v || '[]'); return Array.isArray(l) ? l.filter((f) => f && Number.isInteger(f.id)) : []; } catch (e) { return []; }
}

function descriptif(f, etape) {
  return el('span', { className: 'enfant' },
    el('strong', { textContent: nom(f) }), ' ' + [f.naissance && ne(f) + f.naissance, f.classe].filter(Boolean).join(', '),
    el('span', { className: 'mention', textContent: [f.etab, f.degre, 'dossier ' + f.num].filter(Boolean).join(' · ') }),
    etape ? el('span', { className: 'mention', textContent: `Niveau ${f.niveau} : ${f.etape}` }) : null);
}

async function lire() {
  const lignes = async (t) => {
    const c = await grist.docApi.fetchTable(t), noms = Object.keys(c);
    return c.id.map((_, i) => Object.fromEntries(noms.map((k) => [k, c[k][i]])));
  };
  const [d, f] = await Promise.all([lignes('Dossiers'), lignes('Fratries')]);
  if (d.length && !('Fiche' in d[0])) throw new Error('colonnes');
  dossiers = new Map(d.filter((x) => x.Etat_dossier === 'Actif').map((x) => [x.id, { ...x, fiche: lireFiches('[' + (x.Fiche || '') + ']')[0] }]).filter(([, x]) => x.fiche));
  fratries = f.filter((x) => x.Etat === 'Actif').map((x) => ({ ...x, enfants: lireFiches(x.Fiches) }));
}

/* Affichage */

function carteProposition(d) {
  const proposes = lireFiches(d.Fratrie_fiches), enCours = !!d.Fratrie_decision;
  const li = el('li'), groupe = el('div', { role: 'group' });
  groupe.setAttribute('aria-label', 'Frères et sœurs proposés pour ' + nom(d.fiche));
  const cases = proposes.map((f) => {
    const id = `p-${d.id}-${f.id}`, c = el('input', { type: 'checkbox', id, checked: true, value: String(f.id), disabled: occupe || enCours });
    groupe.append(el('div', { className: 'fr-checkbox-group fr-checkbox-group--sm' }, c, el('label', { className: 'fr-label', htmlFor: id }, descriptif(f, true))));
    return c;
  });
  const decider = (decision) => {
    const ids = cases.filter((c) => c.checked).map((c) => Number(c.value));
    if (!ids.length) return dire('Cochez au moins un enfant proposé.', 'erreur', true);
    return appliquer(d.id, decision, ids);
  };
  li.append(el('h3', { className: 'fr-text--md' }, descriptif(d.fiche, true)), el('p', { className: 'mention', textContent: 'À associer avec :' }), groupe);
  if (d.Fratrie_communs) li.append(el('p', { className: 'mention communs', textContent: 'En commun : ' + d.Fratrie_communs.split('\n').join(' ; ') }));
  if (enCours) li.append(el('p', { className: 'mention', textContent: 'Décision en cours d\'application.' }));
  else li.append(el('div', { className: 'actions' },
    bouton('Associer', 'à ' + nom(d.fiche), () => decider('Réunir')),
    bouton('Ne pas associer', 'à ' + nom(d.fiche), () => decider('Écarter'), true)));
  return li;
}

function carteFratrie(f) {
  const li = el('li'), liste = el('ul', { className: 'lignes' });
  for (const e of f.enfants) {
    const ligne = el('li', {}, descriptif(e, true));
    // Le retrait passe par le dossier : seulement ceux du degré du gestionnaire
    if (dossiers.has(e.id)) ligne.append(bouton('Retirer', nom(e) + ' de la fratrie', () => confirmerRetrait(ligne, e, f), true));
    liste.append(ligne);
  }
  li.append(el('h3', { className: 'fr-text--md', textContent: `${f.Numero}, ${pluriel(f.enfants.length, 'enfant', 'enfants')}` }), liste);
  if (f.Responsables) li.append(el('p', { className: 'mention communs', textContent: 'Responsables légaux : ' + String(f.Responsables).split('\n').join(' ; ') }));
  li.append(el('div', { className: 'actions' }, bouton('Ajouter un enfant', 'à la fratrie ' + f.Numero, () => {
    choisis = new Map([[f.enfants[0].id, f.enfants[0]]]);
    afficherChoix();
    $('cherche').focus();
  }, true)));
  return li;
}

function confirmerRetrait(ligne, e, f) {
  if (ligne.querySelector('.confirmation')) return;
  const b = el('div', { className: 'confirmation' });
  const annuler = bouton('Annuler', '', () => { b.remove(); ligne.querySelector('button').focus(); }, true);
  b.append(el('span', { textContent: `Retirer ${nom(e)} de la fratrie\u00a0?${f.enfants.length === 2 ? ' La fratrie sera dissoute.' : ''}` }), bouton('Confirmer le retrait', '', () => appliquer(e.id, 'Retirer', [])), annuler);
  ligne.append(b);
  annuler.focus();
}

function afficherFratries() {
  const q = norme($('filtre').value.trim());
  const l = fratries.filter((f) => !q || norme(f.Numero).includes(q) || f.enfants.some((e) => texte(e).includes(q)));
  $('fratries').replaceChildren(...l.map(carteFratrie));
  $('nb-fratries').textContent = l.length ? pluriel(l.length, 'fratrie', 'fratries') : (fratries.length ? 'Aucune fratrie trouvée.' : 'Aucune fratrie pour le moment.');
}

function afficherChoix() {
  for (const id of choisis.keys()) if (dossiers.has(id)) choisis.set(id, dossiers.get(id).fiche);
  $('choisis').replaceChildren(...[...choisis.values()].map((f) => el('li', {}, descriptif(f), bouton('Enlever', nom(f) + ' de la sélection', () => { choisis.delete(f.id); afficherChoix(); $('t-choix').focus(); }, true))));
  $('choisis-vide').hidden = choisis.size > 0;
  $('reunir-choix').disabled = $('vider').disabled = occupe;
  const q = norme($('cherche').value.trim());
  const l = q.length < 2 ? [] : [...dossiers.values()].map((d) => d.fiche).filter((f) => !choisis.has(f.id) && texte(f).includes(q));
  $('trouves').replaceChildren(...l.slice(0, 10).map((f) => el('li', {}, descriptif(f), bouton('Choisir', nom(f), () => { choisis.set(f.id, f); $('cherche').value = ''; afficherChoix(); $('cherche').focus(); }, true))));
  $('nb-trouves').textContent = q.length < 2 ? '' : pluriel(l.length, 'dossier trouvé', 'dossiers trouvés') + (l.length > 10 ? ', les 10 premiers sont affichés' : '');
}

function afficher() {
  const l = [...dossiers.values()].filter((d) => d.Fratrie_a_traiter);
  $('propositions').replaceChildren(...l.map(carteProposition));
  $('aucune').hidden = l.length > 0;
  $('t-propositions').textContent = 'Traiter les propositions de fratrie' + (l.length ? ` (${l.length})` : '');
  if (!seulementPropositions) { afficherFratries(); afficherChoix(); }
  $('contenu').hidden = false;
}

/* Décisions */

async function appliquer(id, decision, ids) {
  if (occupe) return;
  occupe = true;
  afficher();
  dire('Application en cours…', '', true);
  let message = 'La décision est enregistrée. Le résultat s\'affichera dans quelques instants.', classe = '';
  try {
    await grist.docApi.applyUserActions([['UpdateRecord', 'Dossiers', id, { Fratrie_ajout: ['L', ...ids], Fratrie_decision: decision, Fratrie_bilan: '' }]]);
    for (let i = 0; i < ESSAIS; i++) {
      await new Promise((r) => { setTimeout(r, ATTENTE); });
      await lire();
      const d = dossiers.get(id);
      if (!d || d.Fratrie_decision) continue;
      message = (d.Fratrie_bilan || 'Décision appliquée.').replace(/^Écarté : /, 'Non associé : ').replace(/^Réuni avec /, 'Associé à ').replace(/ à réunir$/, ' à associer');
      classe = /^(Associé|Non associé|Retiré)/.test(message) ? 'ok' : 'erreur';
      if (classe === 'ok') choisis.clear();
      break;
    }
  } catch (e) {
    message = 'La décision n\'a pas pu être enregistrée. Vérifiez vos droits, puis réessayez.';
    classe = 'erreur';
  }
  occupe = false;
  afficher();
  dire(message, classe, true);
}

$('reunir-choix').addEventListener('click', () => {
  const ids = [...choisis.keys()], porteur = ids.find((n) => dossiers.has(n));
  if (ids.length < 2) return dire('Choisissez au moins deux dossiers.', 'erreur', true);
  if (!porteur) return dire('Choisissez au moins un dossier de votre degré.', 'erreur', true);
  return appliquer(porteur, 'Réunir', ids.filter((n) => n !== porteur));
});
$('vider').addEventListener('click', () => { choisis.clear(); afficherChoix(); $('t-choix').focus(); });
$('filtre').addEventListener('input', afficherFratries);
$('cherche').addEventListener('input', afficherChoix);

/* Chargement, puis mise à jour quand Dossiers change ; jamais pendant une saisie dans une carte */

async function actualiser(premier) {
  if (occupe) return;
  try {
    await lire();
    afficher();
    if (premier) dire('');
  } catch (e) {
    $('contenu').hidden = true;
    dire(e.message === 'colonnes' ? 'Des colonnes manquent dans la table Dossiers.' : 'Données inaccessibles. Autorisez l\'accès complet au document dans les réglages du widget et vérifiez vos droits.', 'erreur');
  }
}

if (seulementPropositions) {
  $('s-fratries').hidden = $('s-choix').hidden = true;
  $('titre').className = 'fr-sr-only';
}
grist.ready({ requiredAccess: 'full' });
grist.onRecords(() => {
  if ($('contenu').contains(document.activeElement)) { aRelire = true; return; }
  actualiser();
});
document.addEventListener('focusout', () => setTimeout(() => {
  if (aRelire && !$('contenu').contains(document.activeElement)) { aRelire = false; actualiser(); }
}, 0));
actualiser(true);
