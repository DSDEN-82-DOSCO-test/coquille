// Widget Grist : copie le lien de la ligne sélectionnée (colonne associée « Lien »)
'use strict';

const bouton = document.getElementById('copier');
const etat = document.getElementById('etat');
let lien = '';

grist.ready({ requiredAccess: 'read table', columns: [{ name: 'Lien', title: 'Lien à copier', type: 'Text' }] });
grist.onRecord((r, mappings) => {
  const v = grist.mapColumnNames(r, mappings);
  lien = v && /^https:\/\/\S+$/.test(String(v.Lien || '')) ? String(v.Lien) : '';
  bouton.disabled = !lien;
  etat.textContent = lien ? '' : 'Aucun lien valide sur cette ligne.';
  etat.className = 'mention';
});
bouton.addEventListener('click', async () => {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(lien);
    } else {
      // Repli pour les navigateurs sans API presse-papiers dans un iframe
      const zone = document.createElement('textarea');
      zone.value = lien;
      document.body.appendChild(zone);
      zone.select();
      const ok = document.execCommand('copy');
      zone.remove();
      if (!ok) throw new Error();
    }
    etat.textContent = 'Lien copié.';
    etat.className = 'ok';
  } catch (e) {
    etat.textContent = 'Copie impossible : sélectionnez la cellule Lien puis Ctrl+C.';
    etat.className = 'erreur';
  }
});
