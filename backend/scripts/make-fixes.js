// Membuat data/fixed-questions.json (soal pengganti yang sudah dikoreksi) dan data/retired-codes.json (soal lama yang dinonaktifkan).
const fs = require('fs');
const path = require('path');
const out = [];
const order = (arr, seed) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = (seed * 7 + i * 3) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mk = (code, sub, text, correct, wrongs, expl, seed) => { const options = order([correct, ...wrongs], seed); out.push({ code, subtestId: sub, passage: null, text, options, correctIndex: options.indexOf(correct), explanation: expl, difficulty: 2 }); };

// Pengganti pu-x031..x040: premis yang masuk akal di dunia nyata (sebelumnya "tidak ada hewan bertulang belakang yang makhluk hidup", dst.)
const SY = [['kucing', 'mamalia', 'ikan'], ['elang', 'burung', 'ikan'], ['apel', 'buah', 'batu'], ['segitiga', 'bangun datar', 'bola'], ['besi', 'logam', 'kayu'], ['kelipatan 4', 'bilangan genap', 'bilangan ganjil'], ['hiu', 'ikan', 'mamalia'], ['ayam', 'unggas', 'mamalia'], ['mawar', 'tumbuhan', 'batu'], ['garpu', 'alat makan', 'mobil']];
SY.forEach(([A, B, C], i) => mk(`pu-y0${31 + i}`, 'pu',
  `Perhatikan pernyataan berikut!\nPremis 1: Semua ${A} adalah ${B}.\nPremis 2: Tidak ada ${C} yang merupakan ${B}.\nKesimpulan yang PASTI benar adalah ...`,
  `Tidak ada ${C} yang merupakan ${A}`,
  [`Semua ${C} adalah ${A}`, `Sebagian ${C} adalah ${A}`, `Semua ${A} adalah ${C}`, `Sebagian ${A} adalah ${C}`],
  `Semua ${A} termasuk ${B}, sedangkan ${C} tidak ada yang termasuk ${B}. Karena itu tidak mungkin ada ${C} yang merupakan ${A}.`, i + 1));

// Pengganti pk-x015: kunci "1/1" ditulis sebagai bilangan bulat 1
mk('pk-y015', 'pk', 'Hasil dari 1/3 + 4/6 adalah …', '1', ['7/8', '1/3', '3/10', '7/9'], '1/3 + 4/6 = 2/6 + 4/6 = 6/6 = 1.', 2);
// Pengganti lbe-x002: pilihan "was" dihapus karena dalam percakapan juga dianggap benar
mk('lbe-y002', 'lbe', 'If I ___ rich, I would travel the world.', 'were', ['am', 'had been', 'be', 'being'], 'Pengandaian yang tidak sesuai kenyataan (second conditional) memakai "were" untuk semua subjek: If I were rich, I would travel the world.', 3);

fs.writeFileSync(path.join(__dirname, '..', 'data', 'fixed-questions.json'), JSON.stringify(out, null, 1));
const dups = JSON.parse(fs.readFileSync('/tmp/dups.json', 'utf8'));
const retired = [...dups, ...Array.from({ length: 10 }, (_, i) => `pu-x0${31 + i}`), 'pk-x015', 'lbe-x002'];
fs.writeFileSync(path.join(__dirname, '..', 'data', 'retired-codes.json'), JSON.stringify(retired));
console.log('soal pengganti:', out.length, '| dinonaktifkan:', retired.length);
