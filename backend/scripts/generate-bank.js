// Membuat bank soal besar (data/bank-questions.json): sampai 1.000 soal per subtes (PU, PPU, PBM, PK, LBI, LBE, PM).
// Kunci jawaban dihitung program / dari daftar baku, bukan ditebak. Jalankan:  node scripts/generate-bank.js
const fs = require('fs');
const path = require('path');
const { pk, pm, pu } = require('./bank/quant');
const { ppu, pbm } = require('./bank/verbal1');
const { lbi, lbe } = require('./bank/verbal2');

const TARGET = Number(process.env.BANK_TARGET) || 1000;
const GEN = { pu, ppu, pbm, pk, lbi, lbe, pm };
const out = [];
const report = {};
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
// Aturan perbandingan SAMA dengan deteksi soal ganda di panel admin (src/modules/questions): wacana + soal + teks jawaban benar
const nt = (x) => String(x == null ? '' : x).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const dupKey = (passage, text, options, ci) => { const t = nt(text), a = nt((options || [])[ci]); return t.length < 3 || !a ? null : `${nt(passage)}\u0001${t}\u0001${a}`; };
// soal lama yang masih aktif + soal pengganti: soal batch baru yang sama dengan salah satunya dilewati
const retired = new Set(require('../data/retired-codes.json'));
const existing = new Set();
for (const f of ['sample-questions.json', 'extra-questions.json', 'fixed-questions.json']) {
  for (const q of require(`../data/${f}`)) { if (retired.has(q.code)) continue; const k = dupKey(q.passage, q.text, q.options, q.correctIndex); if (k) existing.add(k); }
}
let skippedOld = 0;

function valid(q) {
  if (!q || !q.text || !q.explanation) return false;
  if (q.options.length !== 5 || new Set(q.options.map(norm)).size !== 5) return false;
  if (q.options.some((o) => !String(o).trim())) return false;
  if (!(q.correctIndex >= 0 && q.correctIndex < 5)) return false;
  return true;
}

for (const [sub, gens] of Object.entries(GEN)) {
  const seen = new Set();
  const list = [];
  let attempts = 0, idle = 0;
  while (list.length < TARGET && attempts < 300000 && idle < 20000) {
    attempts++;
    const g = gens[attempts % gens.length];
    let q = null;
    try { q = g(); } catch (e) { q = null; }
    if (!valid(q)) { idle++; continue; }
    // soal dianggap sama bila teks + bacaan + jawaban benarnya sama (pengecoh berbeda tidak dihitung soal baru)
    const key = dupKey(q.passage, q.text, q.options, q.correctIndex) || `${norm(q.passage)}|${norm(q.text)}|${norm(q.options[q.correctIndex])}`;
    if (existing.has(key)) { skippedOld++; idle++; continue; }
    if (seen.has(key)) { idle++; continue; }
    seen.add(key);
    idle = 0;
    list.push(q);
  }
  // beri kode berurutan (urutan tetap sama setiap dijalankan)
  list.forEach((q, i) => { q.code = `${sub}-c${String(i + 1).padStart(4, '0')}`; out.push(q); });
  report[sub] = list.length;
}

// pemeriksaan akhir
let bad = 0;
for (const q of out) if (!valid(q)) bad++;
const codes = new Set(out.map((q) => q.code));
if (codes.size !== out.length) throw new Error('kode soal kembar');
if (bad) throw new Error(`${bad} soal tidak valid`);

const file = path.join(__dirname, '..', 'data', 'bank-questions.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`(${skippedOld} kandidat dilewati karena sudah ada di soal lama)`);
console.log('Bank soal dibuat:', JSON.stringify(report), '| total', out.length, '| ukuran', Math.round(fs.statSync(file).size / 1024) + ' KB');
