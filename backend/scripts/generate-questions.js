// Membuat bank soal tambahan (data/extra-questions.json) untuk Try Out.
//  - PK, PM, PU : dibangkitkan dengan templat + angka acak (kunci dihitung program, pasti benar)
//  - PPU, PBM, LBI, LBE : ditulis manual
// Jalankan ulang bila ingin mengubah:  node scripts/generate-questions.js
const fs = require('fs');
const path = require('path');

// ---------- generator acak yang hasilnya selalu sama (deterministik) ----------
let seed = 20260101;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const out = [];
const counters = {};
const add = (subtestId, text, options, correctIndex, explanation, passage = null) => {
  if (new Set(options).size !== options.length) throw new Error('opsi kembar: ' + text);
  counters[subtestId] = (counters[subtestId] || 0) + 1;
  out.push({ code: `${subtestId}-x${String(counters[subtestId]).padStart(3, '0')}`, subtestId, passage, text, options, correctIndex, explanation });
};

/** 5 pilihan angka: satu benar + 4 pengecoh berbeda, urutan diacak. */
const numQuestion = (subtestId, text, correct, explanation, { unit = '', min = 1, passage = null } = {}) => {
  const set = new Set([correct]);
  let guard = 0;
  while (set.size < 5 && guard++ < 200) {
    const delta = pick([-3, -2, -1, 1, 2, 3, 4, 5]) * Math.max(1, Math.round(Math.abs(correct) * 0.1) || 1);
    const v = correct + delta;
    if (v >= min && v !== correct) set.add(v);
  }
  const opts = shuffle([...set]);
  add(subtestId, text, opts.map((v) => `${fmt(v)}${unit}`), opts.indexOf(correct), explanation, passage);
};


/** 5 pilihan pecahan (satu benar). Pengecoh diambil dari kumpulan pecahan yang berbeda. */
const fracOptions = (n, d) => {
  const g = gcd(n, d); const ans = `${n / g}/${d / g}`;
  const pool = new Set();
  for (let den = 2; den <= 12; den++) for (let num = 1; num < den; num++) { const gg = gcd(num, den); pool.add(`${num / gg}/${den / gg}`); }
  pool.delete(ans);
  const opts = shuffle([ans, ...shuffle([...pool]).slice(0, 4)]);
  return { opts, ans };
};

// ================= PK : Pengetahuan Kuantitatif (60) =================
for (let i = 0; i < 8; i++) { // persen
  const base = pick([40, 60, 80, 120, 150, 200, 250, 300, 400, 500]);
  const pct = pick([10, 15, 20, 25, 30, 40, 45, 60, 75]);
  if ((base * pct) % 100) { i--; continue; }
  numQuestion('pk', `Berapakah ${pct}% dari ${base}?`, (base * pct) / 100, `${pct}% × ${base} = ${pct}/100 × ${base} = ${(base * pct) / 100}.`);
}
for (let i = 0; i < 8; i++) { // pecahan
  const b = pick([2, 3, 4, 5, 6]); const d = pick([2, 3, 4, 5, 6]); const a = int(1, b - 1); const c = int(1, d - 1);
  const num = a * d + c * b; const den = b * d; const g = gcd(num, den);
  const { opts, ans } = fracOptions(num, den);
  add('pk', `Hasil dari ${a}/${b} + ${c}/${d} adalah …`, opts, opts.indexOf(ans), `${a}/${b} + ${c}/${d} = ${a * d}/${den} + ${c * b}/${den} = ${num}/${den} = ${ans}.`);
}
for (let i = 0; i < 8; i++) { // rata-rata
  const m = int(60, 90); const dev = [int(-8, -2), int(-6, 6), int(2, 9)]; dev.push(int(-5, 5)); dev.push(-(dev[0] + dev[1] + dev[2] + dev[3]));
  const nums = dev.map((x) => m + x);
  numQuestion('pk', `Rata-rata dari lima nilai ${nums.join(', ')} adalah …`, m, `Jumlah = ${nums.reduce((a, b) => a + b, 0)}; dibagi 5 = ${m}.`);
}
for (let i = 0; i < 8; i++) { // perbandingan
  const m = int(2, 5); const n = int(m + 1, 8); const k = int(3, 12); const total = (m + n) * k;
  numQuestion('pk', `Perbandingan uang Rina dan Sari adalah ${m} : ${n}. Jika jumlah uang mereka Rp${fmt(total * 1000)}, selisih uang mereka adalah Rp …`, (n - m) * k * 1000,
    `Satu bagian = ${fmt(total * 1000)} ÷ ${m + n} = ${fmt(k * 1000)}. Selisih = (${n} − ${m}) × ${fmt(k * 1000)} = ${fmt((n - m) * k * 1000)}.`);
}
for (let i = 0; i < 7; i++) { // kecepatan
  const v = pick([40, 45, 50, 60, 72, 80]); const t = int(2, 6);
  numQuestion('pk', `Sebuah mobil melaju dengan kecepatan ${v} km/jam selama ${t} jam. Jarak yang ditempuh adalah … km.`, v * t, `Jarak = kecepatan × waktu = ${v} × ${t} = ${v * t} km.`);
}
for (let i = 0; i < 7; i++) { // persamaan linear
  const x = int(2, 15); const a = int(2, 9); const b = int(1, 20);
  numQuestion('pk', `Jika ${a}x + ${b} = ${a * x + b}, maka nilai x adalah …`, x, `${a}x = ${a * x + b} − ${b} = ${a * x}, sehingga x = ${x}.`);
}
for (let i = 0; i < 7; i++) { // barisan
  if (i % 2 === 0) { const a = int(2, 9); const d = int(2, 7); const s = [0, 1, 2, 3, 4].map((k) => a + k * d);
    numQuestion('pk', `Suku berikutnya dari barisan ${s.join(', ')}, … adalah …`, a + 5 * d, `Beda tiap suku = ${d}, sehingga suku berikutnya ${s[4]} + ${d} = ${a + 5 * d}.`); }
  else { const a = int(1, 4); const r = pick([2, 3]); const s = [0, 1, 2, 3].map((k) => a * r ** k);
    numQuestion('pk', `Suku berikutnya dari barisan ${s.join(', ')}, … adalah …`, a * r ** 4, `Rasio = ${r}, sehingga suku berikutnya ${s[3]} × ${r} = ${a * r ** 4}.`); }
}
for (let i = 0; i < 7; i++) { // persegi panjang
  const l = int(6, 20); const w = int(3, l - 1);
  numQuestion('pk', `Keliling sebuah persegi panjang ${2 * (l + w)} cm dan panjangnya ${l} cm. Luas persegi panjang tersebut adalah … cm².`, l * w, `Lebar = ${l + w} − ${l} = ${w} cm. Luas = ${l} × ${w} = ${l * w} cm².`);
}

// ================= PM : Penalaran Matematika (40) =================
for (let i = 0; i < 6; i++) { // umur
  const k = int(2, 5); const child = int(5, 15); const sum = child * (k + 1);
  numQuestion('pm', `Umur seorang ayah ${k} kali umur anaknya. Jumlah umur mereka ${sum} tahun. Umur anak tersebut adalah … tahun.`, child, `Anak = x, ayah = ${k}x. x + ${k}x = ${sum} → ${k + 1}x = ${sum} → x = ${child}.`);
}
for (let i = 0; i < 6; i++) { // diskon
  const price = pick([80000, 120000, 150000, 200000, 250000, 400000]); const d = pick([10, 20, 25, 30, 40, 50]);
  numQuestion('pm', `Harga sebuah tas Rp${fmt(price)} mendapat diskon ${d}%. Harga yang harus dibayar adalah Rp …`, price - (price * d) / 100, `Diskon = ${d}% × ${fmt(price)} = ${fmt((price * d) / 100)}. Bayar = ${fmt(price)} − ${fmt((price * d) / 100)} = ${fmt(price - (price * d) / 100)}.`);
}
const works = [[6, 3, 2], [12, 4, 3], [10, 15, 6], [20, 5, 4], [30, 15, 10], [12, 6, 4], [8, 8, 4], [15, 10, 6], [20, 30, 12], [24, 8, 6]];
for (let i = 0; i < 6; i++) { // pekerjaan
  const [a, b, t] = works[i];
  numQuestion('pm', `Pekerja A dapat menyelesaikan suatu pekerjaan dalam ${a} hari, sedangkan pekerja B dalam ${b} hari. Jika mereka bekerja bersama, pekerjaan selesai dalam … hari.`, t, `Laju bersama = 1/${a} + 1/${b} = ${a + b}/${a * b} per hari, sehingga waktu = ${a * b}/${a + b} = ${t} hari.`);
}
for (let i = 0; i < 6; i++) { // untung
  const p = pick([200000, 400000, 500000, 800000, 1000000]); const pct = pick([10, 20, 25, 30, 50]); const q = (p * (100 + pct)) / 100;
  numQuestion('pm', `Seorang pedagang membeli barang seharga Rp${fmt(p)} dan menjualnya Rp${fmt(q)}. Persentase keuntungannya adalah … %.`, pct, `Untung = ${fmt(q)} − ${fmt(p)} = ${fmt(q - p)}. Persentase = ${fmt(q - p)}/${fmt(p)} × 100% = ${pct}%.`);
}
for (let i = 0; i < 6; i++) { // dua persamaan
  const x = int(8, 30); const y = int(2, x - 1);
  numQuestion('pm', `Jumlah dua bilangan adalah ${x + y} dan selisihnya ${x - y}. Bilangan yang lebih besar adalah …`, x, `Bilangan besar = (jumlah + selisih)/2 = (${x + y} + ${x - y})/2 = ${x}.`);
}
for (let i = 0; i < 5; i++) { // peluang
  const r = int(2, 6); const b = int(2, 7);
  const { opts, ans } = fracOptions(r, r + b);
  add('pm', `Sebuah kantong berisi ${r} kelereng merah dan ${b} kelereng biru. Satu kelereng diambil secara acak. Peluang terambil kelereng merah adalah …`, opts, opts.indexOf(ans), `Peluang = ${r}/(${r}+${b}) = ${ans}.`);
}
for (let i = 0; i < 5; i++) { // deret aritmetika
  const a = int(2, 8); const d = int(2, 5); const n = int(6, 12); const sum = (n * (2 * a + (n - 1) * d)) / 2;
  numQuestion('pm', `Jumlah ${n} suku pertama deret aritmetika dengan suku pertama ${a} dan beda ${d} adalah …`, sum, `S = n/2 × (2a + (n−1)b) = ${n}/2 × (${2 * a} + ${(n - 1) * d}) = ${sum}.`);
}

// ================= PU : Penalaran Umum (40) =================
const names = ['Ani', 'Budi', 'Cici', 'Dedi', 'Eka', 'Fitri', 'Gita', 'Hadi', 'Indra', 'Joko'];
for (let i = 0; i < 20; i++) { // urutan
  const four = shuffle(names).slice(0, 4); // four[0] tertinggi ... four[3] terpendek
  const rel = shuffle([[four[0], four[1]], [four[1], four[2]], [four[2], four[3]]]);
  const stmts = rel.map(([x, y]) => `${x} lebih tinggi daripada ${y}.`).join(' ');
  const ask = i % 2 === 0 ? 'tertinggi' : 'terpendek';
  const ans = ask === 'tertinggi' ? four[0] : four[3];
  const opts = shuffle([...four, 'Tidak dapat ditentukan']);
  add('pu', `${stmts} Siapakah yang paling ${i % 2 === 0 ? 'tinggi' : 'pendek'} di antara keempatnya?`, opts, opts.indexOf(ans), `Urutan dari tertinggi: ${four.join(' > ')}. Jadi yang ${ask} adalah ${ans}.`);
}
const triples = [['siswa rajin', 'siswa disiplin', 'siswa berprestasi'], ['kucing', 'mamalia', 'hewan berdarah panas'], ['atlet', 'orang yang bugar', 'orang yang sehat'], ['buku bacaan', 'karya tulis', 'benda cetak'],
  ['mobil listrik', 'kendaraan ramah lingkungan', 'kendaraan masa depan'], ['petani', 'pekerja keras', 'orang yang gigih'], ['burung', 'hewan bertulang belakang', 'makhluk hidup'], ['guru', 'pendidik', 'pekerja profesional'],
  ['dokter', 'tenaga medis', 'tenaga kesehatan'], ['pelajar', 'pembelajar', 'pencari ilmu']];
for (let i = 0; i < 20; i++) { // silogisme
  const [A, B, C] = triples[i % triples.length];
  if (i < 10) {
    const opts = [`Semua ${A} adalah ${C}.`, `Semua ${C} adalah ${A}.`, `Sebagian ${C} bukan ${B}.`, `Tidak ada ${A} yang ${C === 'makhluk hidup' ? 'termasuk makhluk hidup' : `termasuk ${C}`}.`, `Sebagian ${A} bukan ${C}.`];
    add('pu', `Semua ${A} adalah ${B}. Semua ${B} adalah ${C}. Kesimpulan yang PASTI benar adalah …`, opts, 0, `Dari A ⊂ B dan B ⊂ C diperoleh A ⊂ C (silogisme). Pilihan lain tidak dapat dipastikan atau bertentangan.`);
  } else {
    const opts = [`Semua ${A} adalah ${C}.`, `Sebagian ${A} adalah ${C}.`, `Semua ${C} adalah ${A}.`, `Sebagian ${C} adalah ${A}.`, `Tidak ada ${A} yang bukan ${B}, tetapi ${A} adalah ${C}.`];
    const text = `Semua ${A} adalah ${B}. Tidak ada ${B} yang termasuk ${C}. Kesimpulan yang PASTI benar adalah …`;
    // jawaban benar: "Tidak ada A yang termasuk C"
    const correct = `Tidak ada ${A} yang termasuk ${C}.`;
    const all = shuffle([correct, opts[0], opts[1], opts[2], opts[3]]);
    add('pu', text, all, all.indexOf(correct), `Semua A termasuk B, dan B tidak ada yang C, maka A pun tidak ada yang C.`);
  }
}
// pengacakan urutan opsi untuk silogisme tipe pertama
for (const q of out.filter((x) => x.subtestId === 'pu' && x.text.startsWith('Semua') && x.correctIndex === 0 && x.explanation.includes('silogisme'))) {
  const correct = q.options[0]; q.options = shuffle(q.options); q.correctIndex = q.options.indexOf(correct);
}

// ================= Soal tulisan tangan =================
const hand = (subtestId, items, passage = null) => items.forEach(([text, options, ci, exp]) => add(subtestId, text, options, ci, exp, passage));
hand('ppu', [
  ['Sinonim kata "arif" adalah …', ['Bijaksana', 'Cerdik', 'Pemarah', 'Penakut', 'Ceroboh'], 0, 'Arif berarti bijaksana.'],
  ['Antonim kata "lazim" adalah …', ['Umum', 'Biasa', 'Wajar', 'Janggal', 'Normal'], 3, 'Lazim berarti biasa/umum; lawannya janggal.'],
  ['Hipotesis berarti …', ['Kesimpulan akhir penelitian', 'Dugaan sementara yang perlu dibuktikan', 'Data hasil pengamatan', 'Teori yang sudah terbukti', 'Saran peneliti'], 1, 'Hipotesis adalah dugaan sementara yang kebenarannya perlu diuji.'],
  ['Makna peribahasa "Tak ada gading yang tak retak" adalah …', ['Gading mudah patah', 'Tidak ada manusia yang sempurna', 'Barang berharga harus dijaga', 'Gajah memiliki gading kuat', 'Pekerjaan harus teliti'], 1, 'Peribahasa itu berarti setiap orang pasti punya kekurangan.'],
  ['Kata "kambing hitam" dalam kalimat "Dia dijadikan kambing hitam atas kegagalan proyek" bermakna …', ['Hewan peliharaan', 'Orang yang disalahkan atas kesalahan orang lain', 'Orang yang paling berjasa', 'Orang yang dihormati', 'Orang yang bekerja keras'], 1, 'Kambing hitam: orang yang dipersalahkan atas kesalahan pihak lain.'],
  ['Dokter : rumah sakit = guru : …', ['Murid', 'Buku', 'Sekolah', 'Ijazah', 'Papan tulis'], 2, 'Dokter bekerja di rumah sakit, guru bekerja di sekolah (tempat kerja).'],
  ['Panas : dingin = terang : …', ['Cahaya', 'Gelap', 'Lampu', 'Siang', 'Matahari'], 1, 'Pasangan antonim.'],
  ['Antonim kata "ekspor" adalah …', ['Impor', 'Transaksi', 'Distribusi', 'Produksi', 'Konsumsi'], 0, 'Ekspor: menjual barang ke luar negeri; impor: memasukkan barang dari luar negeri.'],
  ['Sinonim kata "eksplisit" adalah …', ['Tersirat', 'Terang-terangan', 'Samar', 'Rahasia', 'Tersembunyi'], 1, 'Eksplisit berarti dinyatakan dengan jelas / terang-terangan.'],
  ['Kata yang bermakna sama dengan "konsisten" adalah …', ['Berubah-ubah', 'Taat asas', 'Ragu-ragu', 'Sementara', 'Acak'], 1, 'Konsisten: tetap pada pendirian / taat asas.'],
  ['Sinonim kata "efisien" adalah …', ['Berdaya guna', 'Boros', 'Lamban', 'Rumit', 'Mahal'], 0, 'Efisien berarti berdaya guna / tepat guna.'],
  ['Antonim kata "optimis" adalah …', ['Pesimis', 'Yakin', 'Gigih', 'Antusias', 'Tekun'], 0, 'Optimis (penuh harapan) berlawanan dengan pesimis.'],
  ['Mitigasi bencana berarti …', ['Upaya mengurangi risiko dan dampak bencana', 'Penyebab terjadinya bencana', 'Bantuan dana untuk korban', 'Penyelamatan korban setelah bencana', 'Pemetaan batas wilayah'], 0, 'Mitigasi: serangkaian upaya mengurangi risiko bencana.'],
  ['Makna ungkapan "besar kepala" adalah …', ['Sombong', 'Pusing', 'Pintar', 'Marah', 'Malu'], 0, 'Besar kepala berarti sombong.'],
  ['Pilot : pesawat = masinis : …', ['Kereta api', 'Stasiun', 'Penumpang', 'Tiket', 'Rel'], 0, 'Pilot mengemudikan pesawat; masinis mengemudikan kereta api.'],
  ['Antonim kata "transparan" adalah …', ['Tertutup', 'Jernih', 'Terbuka', 'Bening', 'Tembus pandang'], 0, 'Transparan berarti terbuka / jelas; lawannya tertutup.'],
  ['Sinonim kata "valid" adalah …', ['Sah', 'Salah', 'Sementara', 'Palsu', 'Batal'], 0, 'Valid berarti sah / berlaku.'],
  ['Kata "mengakomodasi" bermakna …', ['Menampung dan memenuhi kebutuhan', 'Menolak', 'Mengurangi', 'Menghapus', 'Menunda'], 0, 'Mengakomodasi: menyediakan tempat / memenuhi kebutuhan.'],
]);
hand('pbm', [
  ['Kalimat yang efektif adalah …', ['Para hadirin dimohon untuk berdiri.', 'Hadirin dimohon berdiri.', 'Para hadirin-hadirin dimohon berdiri.', 'Hadirin-hadirin dimohon untuk berdiri.', 'Para hadirin sekalian dimohon berdiri.'], 1, '"Hadirin" sudah bermakna jamak sehingga tidak perlu "para" atau pengulangan.'],
  ['Penulisan kata baku yang tepat adalah …', ['Aktifitas', 'Aktivitas', 'Aktivita', 'Aktipitas', 'Aktifites'], 1, 'Bentuk baku: aktivitas.'],
  ['Penulisan awalan "di-" dan kata depan "di" yang tepat terdapat pada kalimat …', ['Buku itu di taruh di meja.', 'Buku itu ditaruh dimeja.', 'Buku itu ditaruh di meja.', 'Buku itu di taruh dimeja.', 'Buku itu ditaruh di-meja.'], 2, '"ditaruh" (awalan, serangkai) dan "di meja" (kata depan, dipisah).'],
  ['Kalimat dengan tanda baca yang tepat adalah …', ['Ibu membeli apel, jeruk, dan mangga.', 'Ibu membeli apel jeruk, dan mangga.', 'Ibu membeli, apel, jeruk dan mangga.', 'Ibu, membeli apel jeruk dan mangga.', 'Ibu membeli apel, jeruk dan, mangga.'], 0, 'Rincian dipisahkan koma, sebelum "dan" diberi koma pada penulisan baku.'],
  ['Penulisan yang benar adalah …', ['Ia pergi kepasar.', 'Ia pergi ke pasar.', 'Ia pergi ke-pasar.', 'Ia pergike pasar.', 'Ia pergi kepa sar.'], 1, 'Kata depan "ke" ditulis terpisah dari kata yang mengikutinya.'],
  ['Penulisan huruf kapital yang tepat adalah …', ['Dia berasal dari Jawa tengah.', 'Dia berasal dari jawa Tengah.', 'Dia berasal dari Jawa Tengah.', 'dia berasal dari Jawa Tengah.', 'Dia Berasal dari Jawa Tengah.'], 2, 'Nama provinsi ditulis dengan huruf kapital pada setiap unsurnya.'],
  ['Kalimat yang mengandung pleonasme adalah …', ['Para guru berkumpul di aula.', 'Mereka naik ke atas panggung.', 'Siswa mengerjakan soal ujian.', 'Ayah membaca koran.', 'Kami berangkat pagi.'], 1, '"Naik ke atas" berlebihan karena "naik" sudah bermakna ke atas.'],
  ['Bentuk kata yang tepat dari kata dasar "ubah" dengan awalan meN- adalah …', ['Merubah', 'Mengubah', 'Menubah', 'Mengubahkan', 'Memubah'], 1, 'Kata dasar berawalan vokal mendapat meng-: mengubah.'],
  ['Kata penghubung yang tepat: "Dia tidak masuk sekolah … sakit."', ['sehingga', 'karena', 'tetapi', 'meskipun', 'agar'], 1, 'Menyatakan sebab: karena.'],
  ['Singkatan yang tepat untuk "dan lain-lain" adalah …', ['dll.', 'dll', 'd.l.l.', 'dsl.', 'dlll.'], 0, 'Menurut PUEBI: dll.'],
  ['Penulisan kata baku yang tepat adalah …', ['Resiko', 'Risiko', 'Riziko', 'Rizico', 'Resico'], 1, 'Bentuk baku: risiko.'],
  ['Penulisan kata baku yang tepat adalah …', ['Analisa', 'Analisis', 'Analisys', 'Analises', 'Analisiz'], 1, 'Bentuk baku: analisis.'],
  ['Penulisan kata baku yang tepat adalah …', ['Nasehat', 'Nasihat', 'Nasiat', 'Nashihat', 'Nasihad'], 1, 'Bentuk baku: nasihat.'],
  ['Kalimat yang efektif adalah …', ['Dia sangat pintar sekali.', 'Dia sangat pintar.', 'Dia pintar sekali sangat.', 'Dia amat sangat pintar.', 'Dia sangat pintar sekali dalam belajar.'], 1, '"Sangat" dan "sekali" bermakna sama sehingga tidak dipakai bersamaan.'],
  ['Kalimat dengan penggunaan huruf kapital yang tepat adalah …', ['Adik bertanya, "Kapan kita berangkat?"', 'adik bertanya, "kapan kita berangkat?"', 'Adik bertanya, "kapan kita berangkat?"', 'adik bertanya "Kapan kita berangkat?"', 'Adik Bertanya, "Kapan Kita Berangkat?"'], 0, 'Huruf pertama kalimat dan huruf pertama petikan langsung ditulis kapital.'],
  ['Bentuk kata yang tepat dari kata dasar "pukul" dengan awalan meN- adalah …', ['Mempukul', 'Memukul', 'Mengpukul', 'Mepukul', 'Menpukul'], 1, 'Huruf p luluh: memukul.'],
  ['Penulisan gabungan kata yang tepat adalah …', ['tanggungjawab', 'tanggung-jawab', 'tanggung jawab', 'tanggungh jawab', 'tanggung_jawab'], 2, 'Kata majemuk ditulis terpisah: tanggung jawab.'],
  ['Penulisan kata baku yang tepat adalah …', ['Apotik', 'Apotek', 'Apoteek', 'Apothek', 'Apotikk'], 1, 'Bentuk baku: apotek.'],
]);
const lbiPassages = [
  ['Banjir di perkotaan sering disebabkan oleh sampah yang menyumbat saluran air dan berkurangnya daerah resapan. Pembangunan yang masif mengubah lahan hijau menjadi beton sehingga air hujan tidak terserap tanah. Karena itu, pemerintah dan warga perlu bekerja sama menjaga kebersihan saluran serta memperbanyak ruang terbuka hijau.',
    [['Gagasan utama bacaan tersebut adalah …', ['Pembangunan harus dihentikan', 'Penyebab banjir perkotaan dan upaya mengatasinya', 'Sampah adalah masalah utama dunia', 'Pemerintah harus membangun lebih banyak gedung', 'Ruang terbuka hijau mahal'], 1, 'Paragraf membahas penyebab banjir dan solusinya.'],
     ['Simpulan yang tepat dari bacaan adalah …', ['Banjir tidak dapat dicegah', 'Banjir dapat dikurangi dengan menjaga saluran air dan memperbanyak ruang hijau', 'Hujan deras selalu menyebabkan banjir', 'Pembangunan beton mengurangi banjir', 'Warga tidak perlu terlibat'], 1, 'Sesuai kalimat terakhir.']]],
  ['Kebiasaan membaca 20 menit setiap hari terbukti meningkatkan kosakata dan kemampuan memahami teks. Anak yang rutin membaca cenderung lebih mudah menuliskan gagasannya. Namun, kebiasaan ini harus dibangun secara bertahap, misalnya dengan memilih bacaan yang sesuai minat.',
    [['Kalimat yang sesuai dengan isi bacaan adalah …', ['Membaca hanya bermanfaat bagi orang dewasa', 'Membaca rutin membantu menambah kosakata', 'Membaca harus dilakukan satu jam sehari', 'Bacaan harus selalu sulit', 'Menulis tidak berkaitan dengan membaca'], 1, 'Disebutkan membaca meningkatkan kosakata.'],
     ['Makna kata "bertahap" dalam bacaan adalah …', ['Sekaligus', 'Sedikit demi sedikit', 'Dengan terpaksa', 'Secara acak', 'Tanpa rencana'], 1, 'Bertahap: setingkat demi setingkat.']]],
  ['Energi surya merupakan sumber energi terbarukan yang ramah lingkungan. Meski biaya pemasangan panel surya masih tinggi, biaya perawatannya rendah dan sinar matahari tersedia gratis. Dalam jangka panjang, penggunaan energi surya dapat menghemat pengeluaran listrik.',
    [['Pernyataan yang sesuai dengan bacaan adalah …', ['Biaya perawatan panel surya tinggi', 'Pemasangan panel surya murah', 'Biaya perawatan panel surya rendah', 'Energi surya tidak ramah lingkungan', 'Sinar matahari harus dibeli'], 2, 'Disebutkan biaya perawatannya rendah.'],
     ['Pernyataan yang TIDAK sesuai dengan bacaan adalah …', ['Energi surya dapat diperbarui', 'Penggunaan jangka panjang menghemat listrik', 'Biaya pemasangan awal masih tinggi', 'Sinar matahari tersedia gratis', 'Energi surya menimbulkan banyak polusi'], 4, 'Bacaan menyebut energi surya ramah lingkungan.']]],
  ['Gotong royong adalah tradisi masyarakat Indonesia untuk menyelesaikan pekerjaan bersama-sama. Dengan bergotong royong, pekerjaan berat terasa ringan dan hubungan antarwarga menjadi semakin erat. Tradisi ini perlu dilestarikan agar rasa kebersamaan tidak luntur oleh gaya hidup individualistis.',
    [['Tujuan penulis menulis paragraf tersebut adalah …', ['Menghibur pembaca', 'Mengajak melestarikan tradisi gotong royong', 'Mengkritik pemerintah', 'Menjelaskan cara membangun rumah', 'Menceritakan pengalaman pribadi'], 1, 'Kalimat akhir berupa ajakan melestarikan.'],
     ['Manfaat gotong royong menurut bacaan adalah …', ['Menambah penghasilan', 'Mempererat hubungan antarwarga', 'Mengurangi jumlah penduduk', 'Mempercepat teknologi', 'Menghilangkan pekerjaan'], 1, 'Disebutkan hubungan antarwarga semakin erat.']]],
  ['Tidur yang cukup sangat penting bagi pelajar. Saat tidur, otak merapikan informasi yang dipelajari sepanjang hari sehingga ingatan lebih kuat. Kurang tidur membuat konsentrasi menurun dan emosi mudah terganggu. Oleh sebab itu, pelajar disarankan tidur sekitar tujuh sampai sembilan jam setiap malam.',
    [['Ide pokok paragraf tersebut adalah …', ['Pelajar harus belajar sepanjang malam', 'Pentingnya tidur yang cukup bagi pelajar', 'Cara mengatasi emosi', 'Otak tidak bekerja saat tidur', 'Jam belajar yang ideal'], 1, 'Seluruh paragraf membahas pentingnya tidur cukup.'],
     ['Akibat kurang tidur menurut bacaan adalah …', ['Ingatan lebih kuat', 'Konsentrasi menurun', 'Nilai pasti naik', 'Otak lebih rapi', 'Emosi lebih stabil'], 1, 'Disebutkan konsentrasi menurun.']]],
];
lbiPassages.forEach(([p, qs]) => hand('lbi', qs, p));
hand('lbe', [
  ['She ___ to school every day.', ['go', 'goes', 'going', 'gone', 'went'], 1, 'Subjek tunggal orang ketiga memakai verba + s: goes.'],
  ['If I ___ rich, I would travel the world.', ['am', 'was', 'were', 'be', 'being'], 2, 'Pengandaian (second conditional) memakai "were".'],
  ['The word "rapid" is closest in meaning to …', ['slow', 'fast', 'quiet', 'heavy', 'weak'], 1, 'Rapid = fast.'],
  ['The opposite of "ancient" is …', ['old', 'historic', 'modern', 'antique', 'classic'], 2, 'Ancient (kuno) >< modern.'],
  ['They have lived here ___ 2010.', ['for', 'since', 'during', 'from', 'at'], 1, '"Since" dipakai dengan titik waktu tertentu.'],
  ['The book ___ by millions of people.', ['reads', 'is read', 'reading', 'has reading', 'read'], 1, 'Kalimat pasif: is + past participle.'],
  ['"Tom wakes up at 5 a.m. every day to run before school. He believes exercise keeps him healthy and focused." Why does Tom run every morning?', ['To avoid school', 'To stay healthy and focused', 'To meet his friends', 'To win a race', 'To lose weight quickly'], 1, 'Teks menyebut olahraga membuatnya sehat dan fokus.'],
  ['Neither the teacher nor the students ___ present.', ['was', 'were', 'is', 'has been', 'being'], 1, 'Dengan neither…nor, verba mengikuti subjek terdekat (students): were.'],
  ['The meeting was postponed because of the storm. "Postponed" means …', ['cancelled forever', 'delayed', 'started early', 'recorded', 'announced'], 1, 'Postponed = ditunda.'],
  ['He is very good ___ mathematics.', ['in', 'on', 'at', 'for', 'with'], 2, '"Good at" + bidang.'],
  ['I ___ my homework when the teacher came in.', ['do', 'did', 'was doing', 'have done', 'am doing'], 2, 'Kegiatan yang sedang berlangsung di masa lampau: past continuous (was doing).'],
  ['She has ___ finished her work.', ['already', 'yet', 'ago', 'tomorrow', 'since'], 0, '"Already" dipakai dengan present perfect pada kalimat positif.'],
  ['The children are afraid ___ dogs.', ['of', 'at', 'on', 'in', 'with'], 0, '"Afraid of".'],
  ['The word "enormous" is closest in meaning to …', ['huge', 'tiny', 'quiet', 'cheap', 'narrow'], 0, 'Enormous = huge (sangat besar).'],
  ['The students ___ listening to music now.', ['is', 'are', 'was', 'be', 'been'], 1, 'Subjek jamak + "now": are (present continuous).'],
  ['This is the girl ___ won the competition.', ['who', 'whom', 'which', 'whose', 'what'], 0, '"Who" sebagai subjek yang menggantikan orang.'],
  ['If it rains tomorrow, we ___ at home.', ['stayed', 'will stay', 'would stay', 'stay', 'had stayed'], 1, 'First conditional: if + present, will + verb.'],
  ['The opposite of "generous" is …', ['selfish', 'kind', 'rich', 'polite', 'friendly'], 0, 'Generous (dermawan) >< selfish (pelit / egois).'],
]);

// ================= LBI tambahan: bacaan berangka (dibangkitkan, kunci dihitung program) =================
const kota = ['Harapan', 'Cendekia', 'Nusantara', 'Pelita', 'Mandiri', 'Bangsa', 'Lestari', 'Karya', 'Utama'];
for (let i = 0; i < 3; i++) { // perpustakaan
  const nama = kota[i]; const total = int(40, 90) * 10; const tambah = int(3, 12) * 10; const kunjung = int(12, 40) * 100; const meja = int(4, 12);
  const passage = `Perpustakaan ${nama} dikunjungi ${fmt(kunjung)} orang sepanjang tahun lalu. Dalam setahun itu koleksinya bertambah ${tambah} buku sehingga kini berjumlah ${total} buku. Pengelola berencana menambah ${meja} meja baca baru agar pengunjung lebih nyaman.`;
  numQuestion('lbi', 'Berapa jumlah koleksi buku perpustakaan sebelum bertambah menurut bacaan?', total - tambah, `Koleksi kini ${total}, bertambah ${tambah}, jadi sebelumnya ${total - tambah} buku.`, { passage });
  numQuestion('lbi', 'Berapa meja baca baru yang direncanakan pengelola?', meja, `Disebutkan pengelola berencana menambah ${meja} meja baca.`, { passage });
}
for (let i = 0; i < 3; i++) { // kantin
  const nama = kota[3 + i]; const x = int(8, 20) * 10; const harga = int(6, 15) * 1000; const y = x - int(2, 6) * 10;
  const passage = `Kantin Sekolah ${nama} menjual ${x} porsi makanan setiap hari biasa dengan harga Rp${fmt(harga)} per porsi. Pada hari Jumat penjualan turun menjadi ${y} porsi karena banyak siswa mengikuti kegiatan di luar sekolah.`;
  numQuestion('lbi', 'Berapa penghasilan kantin pada hari biasa menurut bacaan (Rp)?', x * harga, `${x} porsi × Rp${fmt(harga)} = Rp${fmt(x * harga)}.`, { passage });
  numQuestion('lbi', 'Berapa porsi penurunan penjualan pada hari Jumat dibanding hari biasa?', x - y, `${x} − ${y} = ${x - y} porsi.`, { passage });
}
for (let i = 0; i < 3; i++) { // panen
  const nama = ['Budi', 'Slamet', 'Wayan'][i]; const luas = int(2, 6); const perHa = int(4, 9) * 100; const kg = luas * perHa; const harga = int(4, 8) * 1000;
  const passage = `Pak ${nama} memanen ${fmt(kg)} kilogram jagung dari ladang seluas ${luas} hektare. Seluruh hasil panen dijual dengan harga Rp${fmt(harga)} per kilogram.`;
  numQuestion('lbi', 'Berapa hasil panen jagung per hektare menurut bacaan (kg)?', perHa, `${fmt(kg)} kg ÷ ${luas} hektare = ${perHa} kg per hektare.`, { passage });
  numQuestion('lbi', `Berapa pendapatan Pak ${nama} dari penjualan seluruh jagung (Rp)?`, kg * harga, `${fmt(kg)} kg × Rp${fmt(harga)} = Rp${fmt(kg * harga)}.`, { passage });
}

const file = path.join(__dirname, '..', 'data', 'extra-questions.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2));
const bySubtest = {};
out.forEach((q) => { bySubtest[q.subtestId] = (bySubtest[q.subtestId] || 0) + 1; });
console.log('Tersimpan', out.length, 'soal ->', file, bySubtest);
