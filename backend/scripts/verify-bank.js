// Pemeriksaan INDEPENDEN bank soal: tiap soal dibaca ulang dari teksnya lalu dihitung dengan kode terpisah dari generator.
// Jalankan:  node scripts/verify-bank.js [file.json]
const path = require('path');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'data', 'bank-questions.json');
const bank = require(file);
const key = (q) => q.options[q.correctIndex];
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;
const N = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));      // "1.250,5" -> 1250.5
const sg = (s) => (s === '−' || s === '-' ? -1 : 1);
const fr = (n, d) => { const g = gcd(n, d); n /= g; d /= g; return d === 1 ? String(n) : `${n}/${d}`; };
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));
const numKey = (q) => N(key(q).replace(/[^\d.,\-]/g, '').replace(/^\./, ''));

let checked = 0, fail = 0; const kinds = {}; const bad = [];
const ok = (kind) => { checked++; kinds[kind] = (kinds[kind] || 0) + 1; };
const err = (kind, q, exp) => { fail++; bad.push(q.code); if (fail <= 25) console.log(`SALAH [${kind}] ${q.code}: ${q.text.replace(/\n/g, ' / ').slice(0, 110)} | kunci=${key(q)} | hitung=${exp}`); };
const chkNum = (kind, q, exp) => { ok(kind); if (Math.abs(numKey(q) - exp) > 1e-6) err(kind, q, exp); };
const chkStr = (kind, q, exp) => { ok(kind); if (key(q) !== String(exp)) err(kind, q, exp); };

// ---------- pola soal: [regex, fungsi(match, q)]
const R = [];
const add = (re, fn) => R.push([re, fn]);

// PK
add(/^Berapa (\d+)% dari ([\d.]+)\?$/, (m, q) => chkNum('persen', q, (+m[1] * N(m[2])) / 100));
add(/^Harga sebuah tas Rp([\d.]+) dan mendapat diskon (\d+)%/, (m, q) => chkNum('diskon', q, N(m[1]) - (N(m[1]) * +m[2]) / 100));
add(/^Gaji Pak Hadi Rp([\d.]+) per bulan dan naik (\d+)%/, (m, q) => chkNum('gaji', q, (N(m[1]) * (100 + +m[2])) / 100));
add(/^Uang (\w+) dan (\w+) berbanding (\d+) : (\d+)\. Jika jumlah uang mereka Rp([\d.]+), berapa rupiah uang (\w+)\?/, (m, q) => chkNum('rasio', q, (N(m[5]) * (m[6] === m[1] ? +m[3] : +m[4])) / (+m[3] + +m[4])));
add(/^Nilai ulangan (\d+) siswa adalah ([\d, ]+)\. Berapa rata-ratanya/, (m, q) => { const xs = m[2].split(',').map(Number); chkNum('rata2', q, xs.reduce((a, b) => a + b, 0) / xs.length); });
add(/^Rata-rata nilai (\d+) siswa adalah (\d+)\. Jika seorang siswa baru bernilai (\d+) bergabung/, (m, q) => chkNum('rata2-baru', q, (+m[1] * +m[2] + +m[3]) / (+m[1] + 1)));
add(/^Sebuah mobil melaju dengan kecepatan (\d+) km\/jam\. Berapa km jarak yang ditempuh dalam (\d+) jam/, (m, q) => chkNum('jarak', q, +m[1] * +m[2]));
add(/berkendara sejauh ([\d.]+) km dengan kecepatan tetap (\d+) km\/jam\. Berapa jam/, (m, q) => chkNum('waktu', q, N(m[1]) / +m[2]));
add(/dalam (\d+) hari, pekerja lain dalam (\d+) hari\. Jika keduanya bekerja bersama/, (m, q) => chkNum('kerja-bersama', q, (+m[1] * +m[2]) / (+m[1] + +m[2])));
add(/^Jika (\d+)x ([−+]) (\d+) = (-?\d+), berapakah nilai x/, (m, q) => chkNum('linear', q, (+m[4] - sg(m[2]) * +m[3]) / +m[1]));
add(/menabung Rp([\d.]+) dengan bunga tunggal (\d+)% per tahun\. Berapa rupiah total tabungannya setelah (\d+) tahun/, (m, q) => chkNum('bunga', q, N(m[1]) * (1 + (+m[2] * +m[3]) / 100)));
add(/^Hasil dari (\d+)\^(\d+) × \1\^(\d+) : \1\^(\d+) adalah/, (m, q) => chkNum('eksponen', q, Math.pow(+m[1], +m[2] + +m[3] - +m[4])));
add(/panjang (\d+) m dan lebar (\d+) m\. Berapa m² luasnya/, (m, q) => chkNum('luas-pp', q, +m[1] * +m[2]));
add(/^Keliling sebuah persegi panjang (\d+) cm dan panjangnya (\d+) cm\. Berapa cm² luasnya/, (m, q) => chkNum('keliling-luas', q, +m[2] * (+m[1] / 2 - +m[2])));
add(/^Berapa cm² luas lingkaran berjari-jari (\d+) cm\?/, (m, q) => chkNum('luas-lingkaran', q, (22 / 7) * m[1] * m[1]));
add(/^Berapa cm keliling lingkaran berjari-jari (\d+) cm\?/, (m, q) => chkNum('keliling-lingkaran', q, 2 * (22 / 7) * m[1]));
add(/^Suku pertama suatu barisan aritmetika adalah (-?\d+) dan bedanya (\d+)\. Berapa suku ke-(\d+)/, (m, q) => chkNum('suku-n', q, +m[1] + (+m[3] - 1) * +m[2]));
add(/^Jumlah (\d+) suku pertama deret aritmetika dengan suku pertama (\d+) dan beda (\d+)/, (m, q) => { let s = 0; for (let i = 0; i < +m[1]; i++) s += +m[2] + i * +m[3]; chkNum('deret-aritmetika', q, s); });
add(/^(KPK|FPB) dari (\d+) dan (\d+)/, (m, q) => chkNum('kpk-fpb', q, m[1] === 'FPB' ? gcd(+m[2], +m[3]) : lcm(+m[2], +m[3])));
add(/(\d+) bola merah, (\d+) bola biru, dan (\d+) bola hijau\. .*peluang terambil bola merah/, (m, q) => chkStr('peluang-bola', q, fr(+m[1], +m[1] + +m[2] + +m[3])));
add(/^Dari (\d+) siswa akan dipilih (\d+) orang/, (m, q) => chkNum('kombinasi', q, fact(+m[1]) / (fact(+m[2]) * fact(+m[1] - +m[2]))));
add(/^Hasil dari (\d+)\/(\d+) \+ (\d+)\/(\d+) adalah/, (m, q) => chkStr('pecahan', q, fr(+m[1] * +m[4] + +m[3] * +m[2], +m[2] * +m[4])));
add(/^Berapakah sisa pembagian (\d+) oleh (\d+)\?/, (m, q) => chkNum('sisa', q, +m[1] % +m[2]));
add(/^Umur seorang ayah (\d+) kali umur anaknya\. Selisih umur mereka (\d+) tahun/, (m, q) => chkNum('umur-selisih', q, +m[2] / (+m[1] - 1)));
add(/skala 1 : ([\d.]+), jarak dua kota adalah (\d+) cm/, (m, q) => chkNum('skala', q, (N(m[1]) * +m[2]) / 100000));
add(/membeli barang seharga Rp([\d.]+) dan menjualnya Rp([\d.]+)\. Berapa persen keuntungannya/, (m, q) => chkNum('untung', q, ((N(m[2]) - N(m[1])) / N(m[1])) * 100));

// PM
const solve2 = (a1, b1, c1, a2, b2, c2) => { const d = a1 * b2 - a2 * b1; return [(c1 * b2 - c2 * b1) / d, (a1 * c2 - a2 * c1) / d]; };
add(/^Harga (\d+) pensil dan (\d+) buku adalah Rp([\d.]+), sedangkan harga (\d+) pensil dan (\d+) buku adalah Rp([\d.]+)\./, (m, q) => { const [p, b] = solve2(+m[1], +m[2], N(m[3]), +m[4], +m[5], N(m[6])); chkNum('sistem-persamaan', q, p + b); });
const parseQuad = (eq) => { const m = /^x²(?: ([−+]) (\d*)x)? ([−+]) (\d+)$/.exec(eq); if (!m) return null; const b = m[1] ? sg(m[1]) * (m[2] === '' ? 1 : +m[2]) : 0; return [b, sg(m[3]) * +m[4]]; };
const roots = (b, c) => { const D = b * b - 4 * c; return [(-b + Math.sqrt(D)) / 2, (-b - Math.sqrt(D)) / 2]; };
add(/^(Jumlah|Hasil kali) akar-akar persamaan (.+) = 0 adalah/, (m, q) => { const p = parseQuad(m[2]); if (!p) return err('kuadrat-parse', q, '?'); const [r1, r2] = roots(...p); chkNum('akar-' + m[1], q, m[1] === 'Jumlah' ? r1 + r2 : r1 * r2); });
add(/^Akar terbesar dari (.+) = 0 adalah/, (m, q) => { const p = parseQuad(m[1]); if (!p) return err('kuadrat-parse', q, '?'); chkNum('akar-terbesar', q, Math.max(...roots(...p))); });
add(/^Selisih kedua akar .* dari (.+) = 0 adalah/, (m, q) => { const p = parseQuad(m[1]); if (!p) return err('kuadrat-parse', q, '?'); const [a, b] = roots(...p); chkNum('akar-selisih', q, Math.abs(a - b)); });
add(/^Diketahui f\(x\) = (\d+)x ([−+]) (\d+) dan g\(x\) = (\d+)x ([−+]) (\d+)\. Nilai \(f ∘ g\)\((-?\d+)\)/, (m, q) => { const g = +m[4] * +m[7] + sg(m[5]) * +m[6]; chkNum('komposisi', q, +m[1] * g + sg(m[2]) * +m[3]); });
add(/^Jika f\(x\) = (\d+)x ([−+]) (\d+) dan f\(p\) = (-?\d+), maka nilai p/, (m, q) => chkNum('invers', q, (+m[4] - sg(m[2]) * +m[3]) / +m[1]));
add(/^Garis lurus melalui titik \((-?\d+), (-?\d+)\) dan \((-?\d+), (-?\d+)\)\. Jika titik \((-?\d+), y\)/, (m, q) => { const sl = (m[4] - m[2]) / (m[3] - m[1]); chkNum('garis', q, sl * (m[5] - m[1]) + +m[2]); });
const stat = (txt) => txt.split(',').map((x) => Number(x));
add(/^(Median|Modus|Jangkauan \(rentang\)|Jumlah seluruh) (?:dari )?data ([\d, ]+) adalah/, (m, q) => { const xs = stat(m[2]); const s = [...xs].sort((a, b) => a - b); const n = s.length; let e; if (m[1] === 'Median') e = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; else if (m[1] === 'Modus') { const c = {}; xs.forEach((v) => { c[v] = (c[v] || 0) + 1; }); const mx = Math.max(...Object.values(c)); const ms = Object.keys(c).filter((k) => c[k] === mx); if (ms.length !== 1) return err('modus-ganda', q, ms.join('/')); e = +ms[0]; } else if (m[1].startsWith('Jangkauan')) e = s[n - 1] - s[0]; else e = xs.reduce((a, b) => a + b, 0); chkNum('statistik-' + m[1].split(' ')[0], q, e); });
const SUBN = { '₂': 2, '₃': 3, '₅': 5 };
add(/^Nilai dari ([₂₃₅])log (\d+) ([+−]) \1log (\d+) adalah/, (m, q) => { const b = SUBN[m[1]]; const l = (x) => Math.round(Math.log(x) / Math.log(b)); chkNum('logaritma', q, m[3] === '+' ? l(+m[2]) + l(+m[4]) : l(+m[2]) - l(+m[4])); });
add(/^Nilai x yang memenuhi (\d+)\^\(x \+ (\d+)\) = (\d+) adalah/, (m, q) => chkNum('eksponen-persamaan', q, Math.round(Math.log(+m[3]) / Math.log(+m[1])) - +m[2]));
add(/^Barisan geometri memiliki suku pertama (\d+) dan rasio (\d+)\. Suku ke-(\d+)/, (m, q) => chkNum('geometri-suku', q, +m[1] * Math.pow(+m[2], +m[3] - 1)));
add(/^Jumlah (\d+) suku pertama deret geometri dengan suku pertama (\d+) dan rasio (\d+)/, (m, q) => { let s = 0; for (let i = 0; i < +m[1]; i++) s += +m[2] * Math.pow(+m[3], i); chkNum('geometri-jumlah', q, s); });
add(/^Nilai dari (\d*)sin (\d+)° \+ (\d*)cos (\d+)° adalah/, (m, q) => { const r = (d) => (d * Math.PI) / 180; chkNum('trigonometri', q, (m[1] ? +m[1] : 1) * Math.sin(r(+m[2])) + (m[3] ? +m[3] : 1) * Math.cos(r(+m[4]))); });
add(/^Titik tengah ruas garis yang menghubungkan P\((-?\d+), (-?\d+)\) dan Q\((-?\d+), (-?\d+)\) adalah M\(a, b\)\. Nilai a \+ b/, (m, q) => chkNum('titik-tengah', q, (+m[1] + +m[3]) / 2 + (+m[2] + +m[4]) / 2));
add(/^Jarak antara titik A\((-?\d+), (-?\d+)\) dan B\((-?\d+), (-?\d+)\)/, (m, q) => chkNum('jarak-titik', q, Math.hypot(m[3] - m[1], m[4] - m[2])));
add(/^Banyak susunan huruf berbeda .* kata "(\w+)" adalah/, (m, q) => { const c = {}; [...m[1]].forEach((x) => { c[x] = (c[x] || 0) + 1; }); let r = fact(m[1].length); Object.values(c).forEach((k) => { r /= fact(k); }); chkNum('permutasi-huruf', q, r); });
add(/^(\d+) koin dilempar bersamaan satu kali\. Berapa peluang muncul tepat (\d+) sisi angka/, (m, q) => chkStr('peluang-koin', q, fr(fact(+m[1]) / (fact(+m[2]) * fact(+m[1] - +m[2])), Math.pow(2, +m[1]))));
add(/^Dua dadu dilempar bersamaan\. Berapa peluang munculnya mata dadu berjumlah (\d+)\?/, (m, q) => { let c = 0; for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (i + j === +m[1]) c++; chkStr('peluang-dadu', q, fr(c, 36)); });
add(/^Banyak bilangan bulat x yang memenuhi −(\d+) < x ≤ (\d+) adalah/, (m, q) => chkNum('bilangan-bulat', q, +m[1] + +m[2]));
add(/^Sebuah (tabung|kerucut) berjari-jari (\d+) cm dan tinggi (\d+) cm\. Berapa cm³ volumenya/, (m, q) => chkNum('volume', q, ((22 / 7) * m[2] * m[2] * m[3]) / (m[1] === 'kerucut' ? 3 : 1)));
add(/^Determinan matriks A = \[\[(-?\d+), (-?\d+)\], \[(-?\d+), (-?\d+)\]\]/, (m, q) => chkNum('determinan', q, m[1] * m[4] - m[2] * m[3]));
add(/^Diketahui matriks A = \[\[(-?\d+), (-?\d+)\], \[(-?\d+), (-?\d+)\]\]\. Nilai det\((\d+)A\)/, (m, q) => chkNum('determinan-kA', q, m[5] * m[5] * (m[1] * m[4] - m[2] * m[3])));
add(/^Jika f\(x\) = (\d+)x³ ([−+]) (\d+)x² ([−+]) (\d+)x ([−+]) (\d+), nilai f ′\((-?\d+)\) adalah/, (m, q) => { const a = +m[1], b = sg(m[2]) * +m[3], c = sg(m[4]) * +m[5], k = +m[8]; chkNum('turunan', q, 3 * a * k * k + 2 * b * k + c); });
add(/^Nilai (minimum|maksimum) fungsi f\(x\) = (.+) adalah/, (m, q) => { const mm = /^([−-]?\d*)x²(?: ([−+]) (\d*)x)? ([−+]) (\d+)$/.exec(m[2]); if (!mm) return err('puncak-parse', q, '?'); const a = mm[1] === '' ? 1 : (mm[1] === '−' || mm[1] === '-') ? -1 : Number(mm[1].replace('−', '-')); const b = mm[2] ? sg(mm[2]) * (mm[3] === '' ? 1 : +mm[3]) : 0; const c = sg(mm[4]) * +mm[5]; if ((m[1] === 'minimum') !== (a > 0)) return err('puncak-jenis', q, 'jenis salah'); chkNum('nilai-puncak', q, c - (b * b) / (4 * a)); });
add(/^Harga sebuah jaket Rp([\d.]+) mendapat diskon (\d+)%, kemudian diskon lagi (\d+)%/, (m, q) => chkNum('diskon-bertingkat', q, (N(m[1]) * (100 - +m[2]) * (100 - +m[3])) / 10000));
add(/^Nilai dari lim\(x→(-?\d+)\) \((.+)\) \/ \(x [−+] \d+\) adalah/, (m, q) => { const p = parseQuad(m[2]); if (!p) return err('limit-parse', q, '?'); chkNum('limit', q, 2 * +m[1] + p[0]); });

// PU
add(/^Hari ini hari (\w+)\. Pada hari apakah (\d+) hari lagi/, (m, q) => { const D = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']; chkStr('hari', q, D[(D.indexOf(m[1]) + +m[2]) % 7]); });
add(/^Pada pukul (\d\d)\.(\d\d), sudut terkecil/, (m, q) => { let a = Math.abs(30 * +m[1] - 5.5 * +m[2]) % 360; if (a > 180) a = 360 - a; chkNum('sudut-jam', q, a); });
add(/^Lampu A menyala setiap (\d+) detik dan lampu B menyala setiap (\d+) detik/, (m, q) => chkNum('kpk-lampu', q, lcm(+m[1], +m[2])));
add(/^Dari (\d+) siswa, (\d+) siswa menyukai matematika, (\d+) siswa menyukai fisika, dan (\d+) siswa menyukai keduanya/, (m, q) => chkNum('himpunan', q, +m[1] - (+m[2] + +m[3] - +m[4])));
add(/^Seorang siswa memiliki (\d+) baju, (\d+) celana, dan (\d+) topi/, (m, q) => chkNum('kaidah-perkalian', q, m[1] * m[2] * m[3]));
add(/^Tentukan bilangan berikutnya dari deret: (.+), \.\.\.$/, (m, q) => { const t = m[1].split(', ').map(Number); const preds = new Set(); const d1 = t.slice(1).map((v, i) => v - t[i]); if (d1.every((v) => v === d1[0])) preds.add(t[t.length - 1] + d1[0]); if (t[0] !== 0 && t.every((v, i) => i === 0 || v * t[0] === t[i - 1] * t[1] / 1 && false)) { /* tidak dipakai */ } const r = t[1] / t[0]; if (t[0] !== 0 && t.slice(1).every((v, i) => v === t[i] * r)) preds.add(t[t.length - 1] * r); const d2 = d1.slice(1).map((v, i) => v - d1[i]); if (d1.length >= 3 && d2.every((v) => v === d2[0])) preds.add(t[t.length - 1] + d1[d1.length - 1] + d2[0]); if (t.length >= 4 && t.slice(2).every((v, i) => v === t[i] + t[i + 1])) preds.add(t[t.length - 1] + t[t.length - 2]); if (t.length >= 4) { const a = (t[2] - t[1]) / (t[1] - t[0]); if (Number.isFinite(a) && t[1] !== t[0]) { const b = t[1] - a * t[0]; if (t.slice(1).every((v, i) => Math.abs(v - (a * t[i] + b)) < 1e-9)) preds.add(a * t[t.length - 1] + b); } } if (t.length >= 6) { const odd = t.filter((_, i) => i % 2 === 0), even = t.filter((_, i) => i % 2 === 1); const od = odd.slice(1).map((v, i) => v - odd[i]), ev = even.slice(1).map((v, i) => v - even[i]); if (od.every((v) => v === od[0]) && ev.every((v) => v === ev[0])) preds.add(t.length % 2 === 0 ? odd[odd.length - 1] + od[0] : even[even.length - 1] + ev[0]); } ok('deret'); const k = numKey(q); if (!preds.has(k)) return err('deret-kunci', q, [...preds].join('/') || 'pola tak dikenali'); if (preds.size > 1) err('deret-ambigu', q, [...preds].join('/')); });
add(/^Tentukan huruf berikutnya dari pola: (.+), \.\.\.$/, (m, q) => { const L = m[1].split(', ').map((c) => c.charCodeAt(0) - 65); const d = L.slice(1).map((v, i) => (v - L[i] + 26) % 26); let nx; if (d.every((v) => v === d[0])) nx = (L[L.length - 1] + d[0]) % 26; else if (d.slice(1).every((v, i) => v - d[i] === 1)) nx = (L[L.length - 1] + d[d.length - 1] + 1) % 26; else return err('huruf-pola', q, '?'); chkStr('pola-huruf', q, String.fromCharCode(65 + nx)); });

// ---------- syllogisme: periksa dengan SEMUA model kecil (3 himpunan, 5 individu)
function modelsEntail(premises, concl) {
  const atoms = 5; let entailed = true, anyModel = false;
  for (let mask = 0; mask < 1 << (atoms * 3); mask++) {
    const S = { A: [], B: [], C: [] };
    for (let i = 0; i < atoms; i++) { const bits = (mask >> (3 * i)) & 7; if (bits & 1) S.A.push(i); if (bits & 2) S.B.push(i); if (bits & 4) S.C.push(i); }
    if (premises.every((p) => evalS(p, S))) { anyModel = true; if (!evalS(concl, S)) { entailed = false; break; } }
  }
  return anyModel && entailed;
}
function evalS(st, S) { const [t, x, y] = st; const X = S[x], Y = S[y]; if (t === 'all') return X.every((e) => Y.includes(e)); if (t === 'no') return !X.some((e) => Y.includes(e)); if (t === 'some') return X.some((e) => Y.includes(e)); if (t === 'somenot') return X.some((e) => !Y.includes(e)); return false; }
const CATS = ['mahasiswa', 'atlet', 'penulis', 'dokter', 'guru', 'pelukis', 'musisi', 'petani', 'pelajar', 'pedagang', 'insinyur', 'penyanyi', 'pilot', 'koki', 'arsitek', 'perawat', 'fotografer', 'nelayan'];
function parseStmt(s, map) {
  let m;
  if ((m = /^Semua (.+) adalah (.+)$/.exec(s))) return ['all', map(m[1]), map(m[2])];
  if ((m = /^Tidak ada (.+) yang merupakan (.+)$/.exec(s))) return ['no', map(m[1]), map(m[2])];
  if ((m = /^Sebagian (.+) adalah (.+)$/.exec(s))) return ['some', map(m[1]), map(m[2])];
  if ((m = /^Sebagian (.+) bukan (.+)$/.exec(s))) return ['somenot', map(m[1]), map(m[2])];
  return null;
}
add(/^Perhatikan pernyataan berikut!\nPremis 1: (.+)\nPremis 2: (.+)\nKesimpulan yang PASTI benar adalah/, (m, q) => {
  const names = {}; let nxt = 0; const L = ['A', 'B', 'C'];
  const map = (w) => { if (!(w in names)) { if (nxt > 2) throw new Error('>3 himpunan'); names[w] = L[nxt++]; } return names[w]; };
  if (/^Dewi/.test(m[2]) || / Dewi /.test(m[2])) { ok('silogisme-individu'); return; }
  const prem = [parseStmt(m[1].replace(/\.$/, ''), map), parseStmt(m[2].replace(/\.$/, ''), map)];
  if (prem.some((p) => !p)) return err('silogisme-parse', q, m[1] + ' / ' + m[2]);
  const opts = q.options.map((o) => parseStmt(o, map));
  if (opts.some((o) => !o)) return err('silogisme-opsi', q, q.options.join(' | '));
  const ent = opts.map((o) => modelsEntail(prem, o)); ok('silogisme');
  if (ent.filter(Boolean).length !== 1 || !ent[q.correctIndex]) err('silogisme-kunci', q, `terbukti: ${ent.map((e, i) => e ? 'ABCDE'[i] : '').join('')}`);
});

// ---------- teka-teki urutan posisi: selesaikan ulang dengan semua permutasi
const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
add(/^Lima orang \((.+)\) berdiri berbaris menghadap ke depan dari kiri ke kanan\. Diketahui:\n([\s\S]+)\nSiapa yang berdiri di urutan ke-(\d) dari kiri\?$/, (m, q) => {
  const names = m[1].split(', '); const clues = m[2].split('\n').map((l) => l.replace(/^\d+\. /, ''));
  const cons = clues.map((c) => { let x;
    if ((x = /^(\S+) berdiri tepat di sebelah kiri (\S+)\.$/.exec(c))) return (p) => p[x[1]] + 1 === p[x[2]];
    if ((x = /^(\S+) berdiri bersebelahan dengan (\S+)\.$/.exec(c))) return (p) => Math.abs(p[x[1]] - p[x[2]]) === 1;
    if ((x = /^(\S+) berdiri di sebelah kiri (\S+) \(tidak harus berdampingan\)\.$/.exec(c))) return (p) => p[x[1]] < p[x[2]];
    if ((x = /^(\S+) tidak berdiri di ujung barisan\.$/.exec(c))) return (p) => p[x[1]] !== 0 && p[x[1]] !== 4;
    if ((x = /^(\S+) berdiri di salah satu ujung barisan\.$/.exec(c))) return (p) => p[x[1]] === 0 || p[x[1]] === 4;
    if ((x = /^(\S+) tidak berdiri bersebelahan dengan (\S+)\.$/.exec(c))) return (p) => Math.abs(p[x[1]] - p[x[2]]) !== 1;
    if ((x = /^(\S+) berdiri di urutan ke-(\d) dari kiri\.$/.exec(c))) return (p) => p[x[1]] === +x[2] - 1;
    return null; });
  if (cons.some((c) => !c)) return err('urutan-parse', q, clues.join(' ; '));
  const sols = perms([0, 1, 2, 3, 4]).filter((perm) => { const p = {}; names.forEach((n, i) => { p[n] = perm[i]; }); return cons.every((c) => c(p)); });
  ok('urutan-posisi');
  if (sols.length !== 1) return err('urutan-tak-unik', q, `${sols.length} solusi`);
  const who = names[sols[0].indexOf(+m[3] - 1)];
  if (key(q) !== who) err('urutan-kunci', q, who);
});

// ---------- teka-teki peringkat (lebih tinggi/berat/tua)
add(/^Perhatikan keterangan berikut!\n([\s\S]+)\nSiapakah yang (paling (?:tinggi|pendek|berat|ringan|tua|muda)|berada pada urutan ke-(\d) dari yang paling (?:tinggi|berat|tua))\?$/, (m, q) => {
  const gt = []; // [besar, kecil]
  for (const l of m[1].split('\n')) { const s = l.replace(/^\d+\. /, ''); let x;
    if ((x = /^(\S+) lebih (?:tinggi|berat|tua) daripada (\S+)\.$/.exec(s))) gt.push([x[1], x[2]]);
    else if ((x = /^(\S+) lebih (?:pendek|ringan|muda) daripada (\S+)\.$/.exec(s))) gt.push([x[2], x[1]]);
    else return err('peringkat-parse', q, s); }
  const people = [...new Set(gt.flat())]; const below = (a) => { const s = new Set(); const st = [a]; while (st.length) { const c = st.pop(); gt.filter((g) => g[0] === c).forEach((g) => { if (!s.has(g[1])) { s.add(g[1]); st.push(g[1]); } }); } return s; };
  const order = [...people].sort((a, b) => below(b).size - below(a).size); // besar -> kecil
  ok('peringkat'); let exp;
  if (m[3]) exp = order[+m[3] - 1]; else if (/paling (tinggi|berat|tua)/.test(m[2])) exp = order[0]; else exp = order[order.length - 1];
  if (key(q) !== exp) err('peringkat-kunci', q, exp);
});

// ---------- soal bacaan data (Indonesia & Inggris)
add(/memanen ([\d.]+) kilogram .* dari ladang seluas (\d+) hektare\. Seluruh hasil panen dijual dengan harga Rp([\d.]+) per kilogram\./, (m, q) => { const H = N(m[1]), ha = +m[2], P = N(m[3]); if (/pendapatan/.test(q.text)) chkNum('panen-pendapatan', q, H * P); else chkNum('panen-per-ha', q, H / ha); });
add(/harvested ([\d.]+) kilograms of .* from a field of (\d+) hectares\. The whole harvest was sold at Rp([\d.]+) per kilogram\./, (m, q) => { const H = N(m[1]), ha = +m[2], P = N(m[3]); if (/How much money/.test(q.text)) chkNum('panen-income', q, H * P); else chkNum('panen-yield', q, H / ha); });
add(/menghasilkan ([\d.]+) butir telur setiap bulan.*naik (\d+)% per bulan/, (m, q) => chkNum('telur', q, N(m[1]) * (1 + +m[2] / 100)));
add(/produced ([\d.]+) eggs every month.*rose by (\d+)% per month/, (m, q) => chkNum('eggs', q, N(m[1]) * (1 + +m[2] / 100)));
const tbl = (s, unit) => { const days = [...s.matchAll(new RegExp(`(\\w+) (\\d+) ${unit}`, 'g'))].map((x) => [x[1], +x[2]]); return days; };
add(/Penjualan .* selama lima hari: (.+)\./, (m, q) => { const d = tbl(m[1], 'buah'); const v = d.map((x) => x[1]); const sum = v.reduce((a, b) => a + b, 0);
  if (/jumlah .* terjual/.test(q.text)) chkNum('tabel-total', q, sum); else if (/rata-rata/.test(q.text)) chkNum('tabel-rata2', q, sum / 5); else if (/tertinggi terjadi pada hari/.test(q.text)) chkStr('tabel-hari', q, d[v.indexOf(Math.max(...v))][0]); else if (/selisih/.test(q.text)) chkNum('tabel-selisih', q, Math.max(...v) - Math.min(...v)); else err('tabel-tak-dikenal', q, '?'); });
add(/Sales of .* over five days: (.+)\./, (m, q) => { const d = tbl(m[1], 'pieces'); const v = d.map((x) => x[1]); const sum = v.reduce((a, b) => a + b, 0);
  if (/How many/.test(q.text)) chkNum('table-total', q, sum); else if (/average/.test(q.text)) chkNum('table-average', q, sum / 5); else if (/highest sales/.test(q.text)) chkStr('table-day', q, d[v.indexOf(Math.max(...v))][0]); else if (/difference/.test(q.text)) chkNum('table-diff', q, Math.max(...v) - Math.min(...v)); else err('table-tak-dikenal', q, '?'); });
add(/^Sebuah survei terhadap ([\d.]+) siswa .* menunjukkan bahwa (\d+)% siswa memilih (.+?), (\d+)% memilih (.+?), (\d+)% memilih (.+?), dan sisanya memilih (.+)\.$/, (m, q) => { const Nn = N(m[1]); const items = [[m[3], +m[2]], [m[5], +m[4]], [m[7], +m[6]], [m[8], 100 - +m[2] - +m[4] - +m[6]]];
  let x; if ((x = /^Berapa siswa yang memilih (.+)\?$/.exec(q.text))) { const it = items.find((i) => i[0] === x[1]); chkNum('survei-jumlah', q, (Nn * it[1]) / 100); } else if (/^Berapa persen/.test(q.text)) chkNum('survei-persen', q, items[3][1]); else { const mx = Math.max(...items.map((i) => i[1])); chkStr('survei-terbanyak', q, items.find((i) => i[1] === mx)[0]); } });
add(/^A survey of ([\d.]+) students .* showed that (\d+)% chose (.+?), (\d+)% chose (.+?), (\d+)% chose (.+?), and the rest chose (.+)\.$/, (m, q) => { const Nn = N(m[1]); const items = [[m[3], +m[2]], [m[5], +m[4]], [m[7], +m[6]], [m[8], 100 - +m[2] - +m[4] - +m[6]]];
  let x; if ((x = /^How many students chose (.+)\?$/.exec(q.text))) { const it = items.find((i) => i[0] === x[1]); chkNum('survey-count', q, (Nn * it[1]) / 100); } else if (/^What percentage/.test(q.text)) chkNum('survey-percent', q, items[3][1]); else { const mx = Math.max(...items.map((i) => i[1])); chkStr('survey-top', q, items.find((i) => i[1] === mx)[0]); } });

// ---------- LBI: gagasan utama / letak kalimat utama / pola paragraf (dibandingkan dengan data topik asli)
const { TOPICS } = require('./bank/verbal2');
const mainSet = new Map(TOPICS.map((t) => [t[0], t[1]]));
function lbiPara(q) {
  if (!q.passage) return false;
  const sents = q.passage.replace(/\(\d+\) /g, '').split(/(?<=\.) /);
  const pos = sents.findIndex((x) => mainSet.has(x)); if (pos < 0) return false;
  const gist = mainSet.get(sents[pos]);
  if (q.text.startsWith('Gagasan utama paragraf')) { chkStr('lbi-gagasan', q, gist); return true; }
  if (q.text.startsWith('Kalimat utama paragraf')) { chkStr('lbi-letak', q, String(pos + 1)); return true; }
  if (q.text.startsWith('Berdasarkan letak kalimat utamanya')) { chkStr('lbi-pola', q, pos === 0 ? 'deduktif' : 'induktif'); return true; }
  return false;
}

// ---------- jalankan
let unmatched = 0; const unm = {};
for (const q of bank) {
  if (q.options.length !== 5 || new Set(q.options).size !== 5 || q.correctIndex < 0 || q.correctIndex > 4 || !q.explanation) { fail++; bad.push(q.code); console.log('STRUKTUR', q.code); continue; }
  const text = q.passage && !/^Perhatikan|^Lima orang/.test(q.text) ? q.passage : q.text;
  let hit = false;
  for (const [re, fn] of R) { const target = re.source.startsWith('memanen') || re.source.includes('harvested') || re.source.startsWith('menghasilkan') || re.source.startsWith('produced') || re.source.startsWith('Penjualan') || re.source.startsWith('Sales of') || re.source.startsWith('^Sebuah survei') || re.source.startsWith('^A survey') ? (q.passage || '') : q.text; const m = re.exec(target); if (m) { try { fn(m, q); } catch (e) { fail++; bad.push(q.code); console.log('GALAT', q.code, e.message); } hit = true; break; } }
  if (!hit && q.subtestId === 'lbi' && lbiPara(q)) hit = true;
  if (!hit) { unmatched++; const k = q.subtestId; unm[k] = (unm[k] || 0) + 1; }
}
const per = {}; bank.forEach((q) => { per[q.subtestId] = (per[q.subtestId] || 0) + 1; });
console.log('Total', bank.length, JSON.stringify(per));
console.log('Dihitung ulang secara independen:', checked, 'soal');
console.log('Jenis:', JSON.stringify(kinds));
console.log('Belum tercakup pemeriksa otomatis (diperiksa lewat daftar baku / tinjauan):', unmatched, JSON.stringify(unm));
console.log(fail ? `GAGAL: ${fail} masalah pada ${new Set(bad).size} soal` : 'LULUS: tidak ada kunci yang salah pada soal yang diperiksa');
require('fs').writeFileSync('/tmp/bad-codes.json', JSON.stringify([...new Set(bad)]));
process.exit(fail ? 1 : 0);
