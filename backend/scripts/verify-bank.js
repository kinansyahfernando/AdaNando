// Pemeriksaan independen bank soal: struktur + hitung ulang jawaban beberapa jenis soal dari teksnya.
const bank = require('../data/bank-questions.json');
const ans = (q) => q.options[q.correctIndex];
const n = (s) => Number(String(s).replace(/\./g, '').replace(',', '.').replace(/[^\d.\-]/g, ''));
let checked = 0, fail = 0; const kinds = {};
const chk = (kind, q, expected) => { checked++; kinds[kind] = (kinds[kind] || 0) + 1; if (Math.abs(n(ans(q)) - expected) > 1e-9) { fail++; if (fail < 10) console.log('SALAH', kind, q.text.slice(0, 90), 'kunci', ans(q), 'hitung', expected); } };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
for (const q of bank) {
  // struktur
  if (q.options.length !== 5 || new Set(q.options).size !== 5 || q.correctIndex < 0 || q.correctIndex > 4) { fail++; console.log('STRUKTUR', q.code); continue; }
  let m;
  if ((m = /^Berapa (\d+)% dari ([\d.]+)\?$/.exec(q.text))) chk('persen', q, (+m[1] * n(m[2])) / 100);
  else if ((m = /^Harga sebuah tas Rp([\d.]+) dan mendapat diskon (\d+)%/.exec(q.text))) chk('diskon', q, n(m[1]) - (n(m[1]) * +m[2]) / 100);
  else if ((m = /^Sebuah mobil melaju dengan kecepatan (\d+) km\/jam\. Berapa km jarak yang ditempuh dalam (\d+) jam/.exec(q.text))) chk('jarak', q, +m[1] * +m[2]);
  else if ((m = /^(KPK|FPB) dari (\d+) dan (\d+)/.exec(q.text))) { const a = +m[2], b = +m[3], g = gcd(a, b); chk('kpk/fpb', q, m[1] === 'FPB' ? g : (a * b) / g); }
  else if ((m = /^Berapakah sisa pembagian (\d+) oleh (\d+)\?/.exec(q.text))) chk('sisa', q, +m[1] % +m[2]);
  else if ((m = /^Suku pertama suatu barisan aritmetika adalah (-?\d+) dan bedanya (\d+)\. Berapa suku ke-(\d+)/.exec(q.text))) chk('suku-n', q, +m[1] + (+m[3] - 1) * +m[2]);
  else if ((m = /^Determinan matriks A = \[\[(-?\d+), (-?\d+)\], \[(-?\d+), (-?\d+)\]\]/.exec(q.text))) chk('det', q, m[1] * m[4] - m[2] * m[3]);
  else if ((m = /^Jarak antara titik A\((-?\d+), (-?\d+)\) dan B\((-?\d+), (-?\d+)\)/.exec(q.text))) chk('jarak-titik', q, Math.hypot(m[3] - m[1], m[4] - m[2]));
  else if ((m = /^Jumlah (\d+) suku pertama deret aritmetika dengan suku pertama (\d+) dan beda (\d+)/.exec(q.text))) { let s = 0; for (let i = 0; i < +m[1]; i++) s += +m[2] + i * +m[3]; chk('deret', q, s); }
  else if ((m = /^Hari ini hari (\w+)\. Pada hari apakah (\d+) hari lagi/.exec(q.text))) { const D = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']; checked++; kinds.hari = (kinds.hari || 0) + 1; if (ans(q) !== D[(D.indexOf(m[1]) + +m[2]) % 7]) { fail++; console.log('SALAH hari', q.text); } }
  else if ((m = /^Berapa peluang munculnya mata dadu berjumlah (\d+)/.exec(q.text)) || (m = /Dua dadu dilempar bersamaan\. Berapa peluang munculnya mata dadu berjumlah (\d+)\?/.exec(q.text))) { let c = 0; for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (i + j === +m[1]) c++; const g = gcd(c, 36); const exp = c / g === 0 ? '0' : `${c / g}/${36 / g}`; checked++; kinds.dadu = (kinds.dadu || 0) + 1; if (ans(q) !== (36 / g === 1 ? String(c / g) : exp)) { fail++; console.log('SALAH dadu', q.text, ans(q), exp); } }
}
const per = {}; bank.forEach((q) => { per[q.subtestId] = (per[q.subtestId] || 0) + 1; });
console.log('Total', bank.length, JSON.stringify(per));
console.log('Dihitung ulang secara independen:', checked, 'soal', JSON.stringify(kinds));
console.log(fail ? `GAGAL: ${fail} masalah` : 'LULUS: tidak ada kunci yang salah pada soal yang diperiksa');
process.exit(fail ? 1 : 0);
