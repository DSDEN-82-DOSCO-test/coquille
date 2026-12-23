// Widget Grist : traitement des signalements de niveau 1 (contrôle, refus, avertissement, date d'envoi).
// Il écrit la décision et l'action demandée dans Signalements ; n8n fait le courrier et les e-mails.
'use strict';

const $ = (id) => document.getElementById(id);
const ATTENTE = 1500, ESSAIS = 40;
const MOIS = { Sept: 'septembre', Oct: 'octobre', Nov: 'novembre', Dec: 'décembre', Janv: 'janvier', Fevr: 'février', Mars: 'mars', Avr: 'avril', Mai: 'mai', Juin: 'juin', Juil: 'juillet' };

let fiches = [], motifs = [], ouverte = 0, occupe = false, aRelire = false, acces = null, serie = 0;

const pluriel = (n, un, des) => `${n} ${n > 1 ? des : un}`;
const jour = (s) => (s ? new Date(s * 1000).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
const liste = (v) => (Array.isArray(v) ? v.slice(1) : []);
const nom = (f) => [f.dossier.Nom, f.dossier.Prenom].filter(Boolean).join(' ') || 'Dossier ' + f.dossier.NumDos;
// Date du jour à Paris, au format AAAA-MM-JJ puis en secondes UTC comme dans Grist
const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const secondes = (iso) => Date.parse(iso + 'T00:00:00Z') / 1000;

// Seizième anniversaire s'il tombe pendant l'année scolaire du dossier (1er septembre au 31 août)
function seizeAns(d) {
  const an = 2000 + Number((/^RS(\d\d)$/.exec(d.Annee) || [])[1]);
  if (!d.Date_naissance || !an) return '';
  const n = new Date(d.Date_naissance * 1000), fete = Date.UTC(n.getUTCFullYear() + 16, n.getUTCMonth(), n.getUTCDate()) / 1000;
  if (fete < Date.UTC(an, 8, 1) / 1000 || fete >= Date.UTC(an + 1, 8, 1) / 1000) return '';
  return `${fete > secondes(aujourdhui()) ? 'Aura 16 ans le' : 'A eu 16 ans le'} ${jour(fete)}, pendant cette année scolaire : fin de l'instruction obligatoire.`;
}

function el(balise, props = {}, ...enfants) {
  const { attrs = {}, ...p } = props, e = Object.assign(document.createElement(balise), p);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...enfants.filter(Boolean));
  return e;
}

function bouton(libelle, detail, action, secondaire) {
  const b = el('button', { type: 'button', className: 'fr-btn fr-btn--sm' + (secondaire ? ' fr-btn--secondary' : ''), disabled: occupe }, libelle);
  if (detail) b.append(el('span', { className: 'fr-sr-only', textContent: ' ' + detail }));
  b.addEventListener('click', action);
  return b;
}

// Champ du DSFR avec son étiquette et son message d'erreur
function champ(libelle, aide, saisie) {
  const id = 'c' + ++serie, erreur = el('p', { className: 'fr-error-text', id: id + '-e', hidden: true });
  saisie.id = id;
  saisie.classList.add(saisie.tagName === 'SELECT' ? 'fr-select' : 'fr-input');
  const groupe = el('div', { className: saisie.tagName === 'SELECT' ? 'fr-select-group' : 'fr-input-group' },
    el('label', { className: 'fr-label', htmlFor: id }, libelle + ' ', aide && el('span', { className: 'fr-hint-text', textContent: aide })), saisie, erreur);
  groupe.signaler = (message) => {
    erreur.textContent = message || '';
    erreur.hidden = !message;
    if (!message) { saisie.removeAttribute('aria-invalid'); saisie.removeAttribute('aria-describedby'); return; }
    saisie.setAttribute('aria-invalid', 'true');
    saisie.setAttribute('aria-describedby', erreur.id);
    saisie.focus();
  };
  return groupe;
}

function caseACocher(libelle, cochee) {
  const id = 'c' + ++serie, saisie = el('input', { type: 'checkbox', id, checked: !!cochee });
  return { saisie, bloc: el('div', { className: 'fr-checkbox-group fr-checkbox-group--sm' }, saisie, el('label', { className: 'fr-label', htmlFor: id, textContent: libelle })) };
}

const donnees = (paires) => el('dl', {}, ...paires.filter(([, v]) => v).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));

function dire(message, classe, focus) {
  $('etat').textContent = message;
  $('etat').className = 'etat ' + (classe || '');
  if (focus) $('etat').focus();
}

async function lire() {
  const lignes = async (t) => {
    const c = await grist.docApi.fetchTable(t), noms = Object.keys(c);
    return c.id.map((_, i) => Object.fromEntries(noms.map((k) => [k, c[k][i]])));
  };
  const [signalements, dossiers, absences, personnes, valeurs] = await Promise.all(['Signalements', 'Dossiers', 'Absences', 'Personnes', 'Listes_valeurs'].map(lignes));
  const parId = new Map(dossiers.map((d) => [d.id, d]));
  motifs = valeurs.filter((v) => v.Liste === 'Motif de refus' && v.Actif).sort((a, b) => a.Ordre - b.Ordre).map((v) => v.Libelle);
  fiches = signalements.filter((s) => s.Niveau === 1 && parId.get(s.Dossier)?.Etat_dossier === 'Actif').map((s) => ({
    ...s, dossier: parId.get(s.Dossier), absences: absences.find((a) => a.Signalement === s.id) || {},
    personnes: personnes.filter((p) => liste(p.Dossiers).includes(s.Dossier)).sort((a, b) => a.Categorie === b.Categorie ? String(a.Role).localeCompare(b.Role) : a.Categorie === 'Responsable légal' ? -1 : 1),
  })).sort((a, b) => (a.Date_signalement || 0) - (b.Date_signalement || 0));
}

// Lien temporaire vers la dernière pièce jointe, avec les droits de la personne connectée
function lienPiece(colonne, libelle, detail) {
  const id = liste(colonne).pop();
  if (!id || !acces) return null;
  return el('a', { className: 'fr-link', href: `${acces.baseUrl}/attachments/${id}/download?auth=${encodeURIComponent(acces.token)}`, target: '_blank', rel: 'noopener noreferrer' }, libelle, el('span', { className: 'fr-sr-only', textContent: ` ${detail}, nouvelle fenêtre` }));
}

/* Affichage */

const relancable = (f) => ['Refusé', 'Courrier envoyé'].includes(f.Etape) && /non notifié|à relancer/.test(f.Action_bilan || '');
const suite = (f) => (f.Etape === 'Refusé' ? 'Notifier le refus' : 'Notifier l\'envoi');

function carte(f, contenu) {
  const d = f.dossier, id = 'panneau-' + f.id, estOuverte = ouverte === f.id;
  const age = Math.floor((secondes(aujourdhui()) - (f.Date_signalement || 0)) / 86400);
  const b = bouton(estOuverte ? 'Fermer' : 'Ouvrir', nom(f), () => basculer(f.id), true);
  b.id = 'ouvrir-' + f.id;
  b.setAttribute('aria-expanded', estOuverte);
  if (estOuverte) b.setAttribute('aria-controls', id);
  const li = el('li', {}, el('div', { className: 'tete' }, el('div', {},
    el('h3', { className: 'fr-text--md', textContent: nom(f) }),
    el('p', { className: 'mention', textContent: [d.Classe, d.Etablissement, d.Degre, 'dossier ' + d.NumDos].filter(Boolean).join(' · ') }),
    el('p', { className: 'mention', textContent: `Signalé le ${jour(f.Date_signalement)}${age > 0 ? `, il y a ${pluriel(age, 'jour', 'jours')}` : ''} · ${pluriel(f.absences.Total || 0, 'demi-journée non justifiée', 'demi-journées non justifiées')}` }),
    seizeAns(d) && el('p', { className: 'fr-badge fr-badge--warning fr-badge--sm age', textContent: seizeAns(d) })), b));
  if (f.Action_bilan && !f.Recepisse_le || relancable(f) || /non généré|Erreur technique/.test(f.Action_bilan || '')) li.append(el('p', { className: 'mention', textContent: 'Dernière action : ' + f.Action_bilan }));
  if (estOuverte) li.append(el('div', { className: 'panneau', id }, ...contenu(f)));
  return li;
}

function identite(f) {
  const d = f.dossier, a = f.absences;
  const mois = Object.entries(MOIS).filter(([c]) => a[c]).map(([c, m]) => `${m} : ${a[c]}`).join(', ');
  return [
    donnees([
      ['Date de naissance', d.Date_naissance && `${jour(d.Date_naissance)}${d.Age ? ` (${d.Age} ans)` : ''}${d.Hors_instruction ? '\nHors instruction obligatoire' : ''}`],
      ['Demi-journées non justifiées', mois],
      ['Absences justifiées fréquentes', a.Justifiees_frequentes && (a.Nb_justifiees ? pluriel(a.Nb_justifiees, 'demi-journée', 'demi-journées') : 'Oui')],
      ['Signataire', f.Signataire],
      ['Informations complémentaires', f.Informations],
      ['Doublons probables', d.Doublons_probables],
      ['Fratrie', d.Fratrie_a_traiter && 'Proposition à traiter dans la page « Fratries »'],
    ]),
    el('p', {}, lienPiece(d.Dossier_PDF, 'Dossier PDF', 'de ' + nom(f))),
  ];
}

function panneauTraiter(f) {
  const d = f.dossier, qui = nom(f);
  const ine = el('input', { type: 'text', value: d.INE || '', maxLength: 20, autocomplete: 'off', spellcheck: false });
  const verifie = caseACocher('INE vérifié', d.INE_verifie), champIne = champ('INE', 'Identifiant national de l\'élève', ine);
  const lieux = f.personnes.map((p) => ({ p, c: caseACocher('L\'élève vit à cette adresse', p.Vit_a_cette_adresse) }));
  const personnes = el('ul', { className: 'personnes' }, ...lieux.map(({ p, c }) => el('li', {},
    el('p', {}, el('strong', { textContent: [p.Role || p.Categorie, p.Lien_parente].filter(Boolean).join(', ') }), `\n${p.Bloc_adresse || ''}`,
      p.Vit_a_l_etranger ? '\nVit à l\'étranger : e-mail seulement' : '', p.Telephone ? '\nTél. : ' + p.Telephone : '', p.Email ? '\n' + p.Email : ''),
    p.Categorie === 'Personne en charge' && el('p', { className: 'mention', textContent: 'Confidentiel : jamais communiqué aux responsables légaux.' }),
    p.Vit_a_l_etranger ? null : c.bloc)));

  const enregistrer = () => {
    const valeur = ine.value.replace(/\s+/g, '').toUpperCase();
    if (verifie.saisie.checked && !valeur) return champIne.signaler('Saisissez l\'INE avant de le déclarer vérifié.');
    const actions = [];
    if (valeur !== (d.INE || '') || verifie.saisie.checked !== !!d.INE_verifie) actions.push(['UpdateRecord', 'Dossiers', d.id, { INE: valeur, INE_verifie: verifie.saisie.checked }]);
    for (const { p, c } of lieux) if (c.saisie.checked !== !!p.Vit_a_cette_adresse) actions.push(['UpdateRecord', 'Personnes', p.id, { Vit_a_cette_adresse: c.saisie.checked }]);
    return ecrire(actions, 'Informations enregistrées.');
  };

  const choix = el('select', {}, el('option', { value: '', textContent: 'Sélectionner un motif' }), ...motifs.map((m) => el('option', { value: m, textContent: m })), el('option', { value: 'autre', textContent: 'Autre motif' }));
  const texte = el('textarea', { rows: 2, maxLength: 500 });
  const champChoix = champ('Motif du refus', '', choix), champTexte = champ('Précision', 'Facultative, sauf pour « Autre motif ». Ce texte est envoyé à l\'établissement.', texte);
  const refuser = () => {
    const libre = texte.value.trim();
    champChoix.signaler(''); champTexte.signaler('');
    if (!choix.value) return champChoix.signaler('Choisissez un motif.');
    if (choix.value === 'autre' && !libre) return champTexte.signaler('Précisez le motif.');
    return demander(f, { Decision: 'Refusé', Date_decision: secondes(aujourdhui()), Motif_refus: choix.value === 'autre' ? libre : [choix.value, libre].filter(Boolean).join('. '), Action: 'Notifier le refus' });
  };
  const refus = el('div', { hidden: true }, el('h4', { className: 'fr-text--md', textContent: 'Refuser le signalement' }), champChoix, champTexte,
    el('div', { className: 'actions' }, bouton('Refuser et prévenir l\'établissement', qui, refuser), bouton('Annuler', 'le refus', () => { refus.hidden = true; ouvrirRefus.focus(); }, true)));
  const ouvrirRefus = bouton('Refuser…', qui, () => { refus.hidden = false; choix.focus(); }, true);
  const accepter = () => demander(f, { Decision: 'Accepté', Motif_refus: '', Date_decision: secondes(aujourdhui()), Action: 'Générer le courrier' });

  return [...identite(f),
    el('h4', { className: 'fr-text--md', textContent: 'Responsables légaux et personnes en charge' }), personnes,
    el('h4', { className: 'fr-text--md', textContent: 'Contrôle' }),
    el('div', { className: 'court' }, champIne, verifie.bloc),
    el('div', { className: 'actions' }, bouton('Enregistrer', 'les informations de ' + qui, enregistrer, true)),
    d.Blocages && el('p', { className: 'bloquant', textContent: 'Avant d\'accepter, à compléter puis enregistrer : ' + d.Blocages + '.' }),
    el('div', { className: 'actions' }, !d.Blocages && bouton('Accepter et générer le courrier', 'pour ' + qui, accepter), ouvrirRefus), refus];
}

function panneauEnvoyer(f) {
  const qui = nom(f), courrier = lienPiece(f.Courrier, 'Courrier d\'avertissement (PDF)', 'pour ' + qui);
  const refaire = bouton(courrier ? 'Refaire le courrier' : 'Générer le courrier', 'pour ' + qui, () => demander(f, { Action: 'Générer le courrier' }), !!courrier);
  const date = el('input', { type: 'date', value: aujourdhui(), max: aujourdhui(), min: f.Date_signalement ? new Date(f.Date_signalement * 1000).toISOString().slice(0, 10) : '' });
  const champDate = champ('Date d\'envoi du courrier signé', '', date);
  const legaux = f.personnes.filter((p) => p.Categorie === 'Responsable légal'), joignables = legaux.filter((p) => p.Email).length;
  const confirmation = el('div', { className: 'confirmation', hidden: true }, el('span', { textContent: `Un e-mail partira à l'établissement et à ${pluriel(joignables, 'responsable légal', 'responsables légaux')} sur ${legaux.length}. Confirmer l'envoi ?` }),
    bouton('Confirmer', 'l\'envoi pour ' + qui, () => demander(f, { Date_envoi: secondes(date.value), Action: 'Notifier l\'envoi' })),
    bouton('Annuler', 'l\'envoi', () => { confirmation.hidden = true; valider.hidden = false; date.disabled = false; valider.focus(); }, true));
  const valider = bouton('Enregistrer la date d\'envoi', 'pour ' + qui, () => {
    champDate.signaler('');
    if (!date.value || date.value > date.max || (date.min && date.value < date.min)) return champDate.signaler(`Saisissez une date comprise entre le ${jour(f.Date_signalement)} et aujourd'hui.`);
    date.disabled = valider.hidden = true;
    confirmation.hidden = false;
    return confirmation.querySelector('button').focus();
  });
  return [...identite(f), courrier && el('p', {}, courrier),
    el('div', { className: 'actions' }, refaire, bouton('Remettre à traiter', qui, () => ecrire([['UpdateRecord', 'Signalements', f.id, { Decision: 'En attente', Date_decision: null }]], 'Signalement remis à traiter.'), true)),
    ...(courrier ? [el('div', { className: 'court' }, champDate), el('div', { className: 'actions' }, valider), confirmation] : [])];
}

function panneauRelancer(f) {
  return [...identite(f), el('div', { className: 'actions' }, bouton('Relancer l\'envoi des e-mails', 'pour ' + nom(f), () => demander(f, { Action: suite(f) })))];
}

function afficher() {
  const blocs = { relancer: [relancable, panneauRelancer, 'E-mails à relancer'], traiter: [(f) => f.Etape === 'À traiter', panneauTraiter, 'Nouveaux signalements'], envoyer: [(f) => f.Etape === 'Courrier à envoyer', panneauEnvoyer, 'Courriers à envoyer'] };
  for (const [id, [filtre, panneau, titre]] of Object.entries(blocs)) {
    const l = fiches.filter(filtre);
    $(id).replaceChildren(...l.map((f) => carte(f, panneau)));
    $('t-' + id).textContent = titre + (l.length ? ` (${l.length})` : '');
    if (id === 'relancer') $('s-relancer').hidden = !l.length;
    else $(id + '-vide').hidden = l.length > 0;
  }
  $('contenu').hidden = false;
}

async function basculer(id) {
  if (occupe) return;
  ouverte = ouverte === id ? 0 : id;
  if (ouverte) {
    try { acces = await grist.docApi.getAccessToken({ readOnly: true }); } catch (e) { acces = null; }
  } else if (aRelire) await actualiser();
  afficher();
  $('ouvrir-' + id)?.focus();
}

/* Écritures */

async function ecrire(actions, message) {
  if (occupe) return;
  if (!actions.length) return dire('Aucune modification à enregistrer.', '', true);
  occupe = true;
  let classe = 'ok';
  try {
    await grist.docApi.applyUserActions(actions);
    await lire();
  } catch (e) {
    message = 'Enregistrement impossible. Vérifiez vos droits, puis réessayez.';
    classe = 'erreur';
  }
  occupe = false;
  afficher();
  dire(message, classe, true);
}

// Enregistre la demande, puis attend le résultat noté par n8n
async function demander(f, champs) {
  if (occupe) return;
  occupe = true;
  afficher();
  dire('Traitement en cours…', '', true);
  let message = 'La demande est enregistrée. Le résultat s\'affichera dans quelques instants.', classe = '';
  try {
    await grist.docApi.applyUserActions([['UpdateRecord', 'Signalements', f.id, { ...champs, Action_bilan: '' }]]);
    for (let i = 0; i < ESSAIS; i++) {
      await new Promise((r) => { setTimeout(r, ATTENTE); });
      await lire();
      const s = fiches.find((x) => x.id === f.id);
      if (!s || s.Action) continue;
      message = `${nom(f)} : ${s.Action_bilan || 'demande traitée.'}`;
      classe = /non généré|non notifié|à relancer|Erreur/.test(message) ? 'erreur' : 'ok';
      acces = await grist.docApi.getAccessToken({ readOnly: true }).catch(() => null);
      break;
    }
  } catch (e) {
    message = 'La demande n\'a pas pu être enregistrée. Vérifiez vos droits, puis réessayez.';
    classe = 'erreur';
  }
  occupe = false;
  afficher();
  dire(message, classe, true);
}

/* Chargement, puis mise à jour quand Signalements change ; jamais quand une fiche est ouverte */

async function actualiser(premier) {
  if (occupe) return;
  aRelire = false;
  try {
    await lire();
    afficher();
    if (premier) dire('');
  } catch (e) {
    $('contenu').hidden = true;
    dire('Données inaccessibles. Autorisez l\'accès complet au document dans les réglages du widget et vérifiez vos droits.', 'erreur');
  }
}

grist.ready({ requiredAccess: 'full' });
grist.onRecords(() => {
  if (ouverte) { aRelire = true; return; }
  actualiser();
});
actualiser(true);
