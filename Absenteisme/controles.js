// Règles de saisie du signalement, communes à la page et à n8n (nœud « Valider » de formulaire.json) : modifier les deux ensemble
'use strict';

const MOIS_ABS = ['Sept', 'Oct', 'Nov', 'Dec', 'Janv', 'Fevr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil'];
const CLASSES = {
  Ecole: ['TPS', 'PS', 'MS', 'GS', 'CP', 'CE1', 'CE2', 'CM1', 'CM2', 'ULIS', 'UPE2A', 'Autre'],
  'Collège': ['6e', '5e', '4e', '3e', 'ULIS', 'UPE2A', 'Autre'],
  'Lycée': ['2de', '1re', 'Tle', 'CAP 1', 'CAP 2', '6e', '5e', '4e', '3e', 'ULIS', 'UPE2A', 'Autre'],
};
const ROLES = { RL: ['Responsable légal 1', 'Responsable légal 2', 'Tuteur·Tutrice'], PC: ['Famille d\'accueil', 'Autre membre de la famille'] };
const LIMITES = { eleves: 8, RL: 3, PC: 2, infos: 3000 };

const ligne = (v) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[’‘`´]/g, '\'').replace(/ +/g, ' ').trim();
const enCapitales = (v) => ligne(v).replace(/œ/gi, 'OE').replace(/æ/gi, 'AE').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z' -]/g, ' ').replace(/ +/g, ' ').trim().slice(0, 100);
const enPrenom = (v) => ligne(v).normalize('NFC').replace(/[^\p{L}' -]/gu, ' ').replace(/ +/g, ' ').trim().toLowerCase().replace(/(^|[ -])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).slice(0, 100);
const enIne = (v) => ligne(v).replace(/[\s-]/g, '').toUpperCase().slice(0, 20);
// Rang du mois en cours dans l'année scolaire : 0 pour septembre, 10 pour juillet et août
const rangMois = (jour) => Math.min((Number(jour.slice(5, 7)) + 3) % 12, 10);
const anneeScolaire = (jour) => Number(jour.slice(0, 4)) - (Number(jour.slice(5, 7)) < 9 ? 1 : 0);
const dateIso = (v) => { const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00Z') : null; return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };

// contexte : { jour: 'AAAA-MM-JJ', type: type d'établissement, liens: liens de parenté admis }
// Renvoie les erreurs ({ champ, texte }) et les données mises en forme
function valider(envoi, { jour, type, liens }) {
  const erreurs = [], e = envoi && typeof envoi === 'object' ? envoi : {};
  const non = (champ, texte) => erreurs.push({ champ, texte });
  const liste = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x : {})) : []);
  const parmi = (v, choix, champ, texte) => { if (choix.includes(v)) return v; non(champ, texte); return ''; };

  const eleves = liste(e.eleves).slice(0, LIMITES.eleves + 1).map((x, i) => {
    const p = `eleves.${i}.`, r = { nom: enCapitales(x.nom), prenom: enPrenom(x.prenom), ine: enIne(x.ine), naissance: ligne(x.naissance) };
    if (!r.nom) non(p + 'nom', 'Indiquez le nom de l\'élève.');
    if (!r.prenom) non(p + 'prenom', 'Indiquez le prénom de l\'élève.');
    const age = dateIso(r.naissance) ? Number(jour.slice(0, 4)) - Number(r.naissance.slice(0, 4)) : -1;
    if (age < 2 || age > 25) non(p + 'naissance', 'Indiquez la date de naissance, par exemple 05/03/2018.');
    r.genre = parmi(x.genre, ['Féminin', 'Masculin'], p + 'genre', 'Choisissez le genre.');
    r.classe = parmi(x.classe, CLASSES[type] || [], p + 'classe', 'Choisissez la classe.');
    if (r.ine && !/^(\d{9}[A-Z]{2}|\d{10}[A-Z])$/.test(r.ine)) non(p + 'ine', 'L\'INE compte 11 caractères : 9 chiffres et 2 lettres, ou 10 chiffres et 1 lettre. Laissez vide s\'il est inconnu.');
    return r;
  });
  if (!eleves.length || eleves.length > LIMITES.eleves) non('eleves', 'Indiquez de 1 à ' + LIMITES.eleves + ' élèves.');
  const identites = eleves.map((x) => [x.nom, x.prenom, x.naissance].join('|'));
  identites.forEach((x, i) => { if (eleves[i].nom && identites.indexOf(x) < i) non(`eleves.${i}.nom`, 'Cet élève est déjà indiqué plus haut.'); });

  const personnes = liste(e.personnes).slice(0, LIMITES.RL + LIMITES.PC + 1).map((x, i) => {
    const p = `personnes.${i}.`, cat = x.cat === 'PC' ? 'PC' : 'RL';
    const r = { cat, nom: enCapitales(x.nom), prenom: enPrenom(x.prenom), adresse: ligne(x.adresse).slice(0, 300), cp: ligne(x.cp).toUpperCase().slice(0, 10), commune: enCapitales(x.commune), insee: /^\d[\dAB]\d{3}$/.test(x.insee) ? x.insee : '', tel: ligne(x.tel).slice(0, 30), mail: ligne(x.mail).slice(0, 254), vit: x.vit === true };
    r.role = parmi(x.role, ROLES[cat], p + 'role', cat === 'RL' ? 'Choisissez le rôle.' : 'Choisissez le type.');
    r.lien = cat === 'PC' && !x.lien ? '' : parmi(x.lien, liens, p + 'lien', 'Choisissez le lien de parenté.');
    r.titre = parmi(x.titre, ['Madame', 'Monsieur'], p + 'titre', 'Choisissez le titre.');
    if (!r.nom) non(p + 'nom', 'Indiquez le nom.');
    if (!r.prenom) non(p + 'prenom', 'Indiquez le prénom.');
    if (!r.adresse) non(p + 'adresse', 'Indiquez l\'adresse.');
    if (!r.commune) non(p + 'commune', 'Indiquez la commune.');
    if (!(r.insee ? /^\d{5}$/ : /^[A-Z0-9 -]{3,10}$/).test(r.cp)) non(p + 'cp', 'Indiquez le code postal, par exemple 82000.');
    if (r.tel && !/^\+?[\d .()-]{6,30}$/.test(r.tel)) non(p + 'tel', 'Indiquez un numéro valide, par exemple 05 63 00 00 00, ou laissez vide.');
    if (r.mail && !/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/.test(r.mail)) non(p + 'mail', 'Indiquez une adresse valide, par exemple nom@exemple.fr, ou laissez vide.');
    return r;
  });
  for (const c of ['RL', 'PC']) if (personnes.filter((x) => x.cat === c).length > LIMITES[c]) non('personnes', 'Trop de personnes indiquées.');
  if (!personnes.some((x) => x.cat === 'RL')) non('personnes', 'Indiquez au moins un responsable légal.');
  personnes.forEach((x, i) => { if (/\d$/.test(x.role) && personnes.findIndex((y) => y.role === x.role) < i) non(`personnes.${i}.role`, 'Ce rôle est déjà attribué.'); });
  if (!personnes.some((x) => x.vit)) non('personnes', 'Cochez « L\'élève vit à cette adresse » pour une personne au moins. S\'il ne vit chez aucun responsable légal, ajoutez la personne en charge de l\'élève.');

  const dernier = rangMois(jour), grilles = Array.isArray(e.absences) ? e.absences : [];
  const absences = eleves.map((_, i) => {
    const g = grilles[i] && typeof grilles[i] === 'object' ? grilles[i] : {}, p = `absences.${i}.`;
    const mois = MOIS_ABS.map((_, m) => {
      const v = Array.isArray(g.mois) ? g.mois[m] : null;
      if (v === null || v === undefined || v === '') return null;
      if (Number.isInteger(v) && v >= 0 && v <= 62 && m <= dernier) return v;
      non(`${p}mois.${m}`, m > dernier ? 'Ce mois n\'a pas commencé.' : 'Indiquez un nombre entier de 0 à 62.');
      return null;
    });
    const justifiees = g.justifiees === true, nb = justifiees && Number.isInteger(g.nb) && g.nb > 0 && g.nb <= 400 ? g.nb : null;
    if (justifiees && !nb) non(p + 'nb', 'Indiquez le nombre de demi-journées justifiées.');
    if (!justifiees && !mois.some((v) => v > 0) && !erreurs.some((x) => x.champ.startsWith(p))) non(p + 'mois.' + dernier, 'Indiquez au moins une demi-journée d\'absence.');
    return { mois, justifiees, nb };
  });

  const infos = (typeof e.infos === 'string' ? e.infos : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
  if (infos.length > LIMITES.infos) non('infos', 'Le texte dépasse ' + LIMITES.infos + ' caractères.');
  const signataire = ligne(e.signataire).slice(0, 100);
  if (!/\p{L}{2}/u.test(signataire)) non('signataire', 'Indiquez vos nom et prénom.');
  if (e.confirme !== true) non('confirme', 'Cochez la case pour confirmer le signalement.');
  return { erreurs, propre: { eleves, personnes, absences, infos, signataire } };
}
