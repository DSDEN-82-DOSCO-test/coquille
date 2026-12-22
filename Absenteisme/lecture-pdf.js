// Lecture des champs d'un PDF AcroForm, sans bibliothèque externe
// Même lecture que le nœud « Lire la fiche » de n8n/import-pdf.json : modifier les deux ensemble
'use strict';

const octets = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const latin1 = (b) => { let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return o; };

const MAX = 10 * 1024 * 1024, MAX_FLUX = 20 * 1024 * 1024;

// Décompression DEFLATE (RFC 1951) des flux d'objets
function decompresser(b) {
  let p = 2, bits = 0, nb = 0;
  const out = [];
  const lire = (n) => { while (nb < n) { if (p >= b.length) throw new Error('flux'); bits |= b[p++] << nb; nb += 8; } const v = bits & ((1 << n) - 1); bits >>>= n; nb -= n; return v; };
  const table = (l) => { const c = new Array(16).fill(0), o = new Array(16).fill(0), s = []; l.forEach((x) => { c[x]++; }); c[0] = 0; for (let i = 1; i < 16; i++) o[i] = o[i - 1] + c[i - 1]; l.forEach((x, i) => { if (x) s[o[x]++] = i; }); return { c, s }; };
  const symbole = (t) => { let code = 0, first = 0, idx = 0; for (let i = 1; i < 16; i++) { code |= lire(1); const n = t.c[i]; if (code - n < first) return t.s[idx + code - first]; idx += n; first = (first + n) << 1; code <<= 1; } throw new Error('flux'); };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = DB.map((_, i) => (i < 4 ? 0 : (i >> 1) - 1));
  const ORDRE = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  let fin;
  do {
    fin = lire(1);
    const type = lire(2);
    if (type === 0) {
      bits = 0; nb = 0;
      const n = b[p] | (b[p + 1] << 8); p += 4;
      if (p + n > b.length) throw new Error('flux');
      for (let i = 0; i < n; i++) out.push(b[p++]);
      continue;
    }
    let tl, td;
    if (type === 1) {
      tl = table(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
      td = table(new Array(30).fill(5));
    } else if (type === 2) {
      const nl = lire(5) + 257, nd = lire(5) + 1, nc = lire(4) + 4, l = new Array(19).fill(0);
      for (let i = 0; i < nc; i++) l[ORDRE[i]] = lire(3);
      const tc = table(l), t = [];
      while (t.length < nl + nd) {
        const s = symbole(tc);
        if (s < 16) t.push(s);
        else { const v = s === 16 ? t[t.length - 1] : 0; let n = s === 16 ? 3 + lire(2) : s === 17 ? 3 + lire(3) : 11 + lire(7); while (n--) t.push(v); }
      }
      tl = table(t.slice(0, nl)); td = table(t.slice(nl, nl + nd));
    } else throw new Error('flux');
    for (;;) {
      const s = symbole(tl);
      if (s === 256) break;
      if (s < 256) out.push(s);
      else {
        const n = LB[s - 257] + lire(LE[s - 257]), d = symbole(td), dist = DB[d] + lire(DE[d]);
        if (dist > out.length) throw new Error('flux');
        for (let i = 0; i < n; i++) out.push(out[out.length - dist]);
      }
      if (out.length > MAX_FLUX) throw new Error('flux');
    }
  } while (!fin);
  return Uint8Array.from(out);
}

// Analyse d'une valeur PDF : { v, p } avec la position suivante. Noms préfixés « / », références { ref }
function analyser(s, p, prof = 0) {
  if (prof > 60) throw new Error('structure');
  const blanc = () => { for (;;) { while (p < s.length && /[\s\0]/.test(s[p])) p++; if (s[p] !== '%') return; while (p < s.length && !/[\r\n]/.test(s[p])) p++; } };
  blanc();
  if (s.startsWith('<<', p)) {
    const d = new Map(); p += 2;
    for (;;) {
      blanc();
      if (s.startsWith('>>', p)) return { v: d, p: p + 2 };
      if (s[p] !== '/') throw new Error('structure');
      const k = analyser(s, p, prof + 1), x = analyser(s, k.p, prof + 1);
      d.set(k.v.slice(1), x.v); p = x.p;
    }
  }
  if (s[p] === '[') {
    const a = []; p++;
    for (;;) { blanc(); if (s[p] === ']') return { v: a, p: p + 1 }; if (p >= s.length) throw new Error('structure'); const x = analyser(s, p, prof + 1); a.push(x.v); p = x.p; }
  }
  if (s[p] === '(') {
    let o = '', n = 1; p++;
    while (p < s.length) {
      const c = s[p++];
      if (c === '\\') {
        const e = s[p++], oct = /^[0-7]{1,3}/.exec(s.substr(p - 1, 3));
        if (oct) { o += String.fromCharCode(parseInt(oct[0], 8) & 255); p += oct[0].length - 1; }
        else if (e === '\r') { if (s[p] === '\n') p++; } else if (e !== '\n') o += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[e] || e;
      } else if (c === '(') { n++; o += c; } else if (c === ')') { if (!--n) return { v: { t: o }, p }; o += c; } else o += c;
    }
    throw new Error('structure');
  }
  if (s[p] === '<') {
    const f = s.indexOf('>', p); let h = s.slice(p + 1, f).replace(/\s/g, ''); if (h.length % 2) h += '0';
    return { v: { t: h.replace(/../g, (x) => String.fromCharCode(parseInt(x, 16) || 0)) }, p: f + 1 };
  }
  const m = /^(\d+)\s+(\d+)\s+R\b/.exec(s.substr(p, 30));
  if (m) return { v: { ref: Number(m[1]) }, p: p + m[0].length };
  const n = /^\/?[^\s\0()<>[\]{}\/%]*/.exec(s.substr(p, 300))[0];
  if (!n) throw new Error('structure');
  return { v: n[0] === '/' ? n.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : n, p: p + n.length };
}

function texte(s) {
  if (s.startsWith('\xfe\xff')) { let o = ''; for (let i = 2; i + 1 < s.length; i += 2) o += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1)); return o; }
  if (s.startsWith('\xff\xfe')) return new TextDecoder('utf-16le').decode(octets(s.slice(2)));
  if (s.startsWith('\xef\xbb\xbf')) return new TextDecoder().decode(octets(s.slice(3)));
  const S = { '\x90': '’', '\x8f': '‘', '\x8d': '“', '\x8e': '”', '\x85': '–', '\x84': '—', '\x9c': 'œ', '\x96': 'Œ', '\xa0': '€' };
  return s.replace(/[\x84\x85\x8d-\x90\x96\x9c\xa0]/g, (c) => S[c] || c);
}

// Champs du formulaire : { nom: valeur }. Lève une erreur au message destiné au journal des dépôts.
function lireChamps(buf) {
  if (buf.length > MAX) throw new Error('Fichier trop volumineux (10 Mo au maximum)');
  if (latin1(buf.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new Error('Le fichier n\'est pas un PDF');
  const s = latin1(buf), objets = new Map(), re = /(\d{1,10})\s{1,10}\d{1,5}\s{1,10}obj\b/g;
  let m;
  // Une version enregistrée plus tard dans le fichier remplace la précédente
  while ((m = re.exec(s))) {
    let r;
    try { r = analyser(s, re.lastIndex); } catch (e) { continue; }
    const debut = /^\s*stream\r?\n/.exec(s.substr(r.p, 40));
    objets.set(Number(m[1]), r.v);
    re.lastIndex = r.p;
    if (!debut || !(r.v instanceof Map)) continue;
    const d = r.p + debut[0].length;
    let l = r.v.get('Length');
    if (l && l.ref) l = objets.get(l.ref);
    let f = s.indexOf('endstream', d + (Number(l) || 0));
    if (f < 0 || f - d - Number(l) > 4) f = s.indexOf('endstream', d);
    if (f < 0) break;
    re.lastIndex = f;
    if (r.v.get('Type') !== '/ObjStm') continue;
    try {
      const filtre = [].concat(r.v.get('Filter') || []);
      if (filtre.length > 1 || (filtre[0] && filtre[0] !== '/FlateDecode')) continue;
      const brut = buf.subarray(d, f), c = latin1(filtre[0] ? decompresser(brut) : brut);
      const premier = Number(r.v.get('First')), tete = c.slice(0, premier).trim().split(/\s+/).map(Number);
      for (let i = 0; i + 1 < tete.length; i += 2) { try { objets.set(tete[i], analyser(c, premier + tete[i + 1]).v); } catch (e) { /* objet ignoré */ } }
    } catch (e) { /* flux ignoré */ }
  }
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error('PDF protégé : enregistrer la fiche sans mot de passe');
  const suivre = (v) => { for (let i = 0; i < 10 && v && v.ref; i++) v = objets.get(v.ref); return v; };
  const champs = {};
  for (const o of objets.values()) {
    if (!(o instanceof Map) || !o.has('T')) continue;
    const t = suivre(o.get('T'));
    let ft = o, v;
    for (let i = 0; i < 10 && ft && !ft.has('FT'); i++) ft = suivre(ft.get('Parent'));
    if (!ft || !t || typeof t.t !== 'string') continue;
    v = suivre(o.get('V'));
    if (Array.isArray(v)) v = suivre(v[0]);
    champs[texte(t.t)] = v && typeof v.t === 'string' ? texte(v.t).trim() : typeof v === 'string' && v[0] === '/' ? v.slice(1) : '';
  }
  return champs;
}
