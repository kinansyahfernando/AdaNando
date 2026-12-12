// Pustaka bersama generator bank soal. Semua acak memakai seed tetap -> hasil selalu sama (bisa diulang).
let seed = 20261212;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sample = (arr, n) => shuffle(arr).slice(0, n);
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const num = (v) => (Number.isInteger(v) ? fmt(v) : String(Math.round(v * 100) / 100).replace('.', ','));
const frac = (n, d) => { const g = gcd(n, d); n /= g; d /= g; if (d < 0) { n = -n; d = -d; } return d === 1 ? String(n) : `${n}/${d}`; };

/** Satu soal pilihan ganda 5 opsi. correct & wrongs berupa string; wrongs yang kembar / sama dengan kunci dibuang. */
function make(sub, text, correct, wrongs, explanation, { passage = null, difficulty = 2 } = {}) {
  const w = [...new Set(wrongs.map(String))].filter((x) => x !== String(correct) && x.trim() !== '');
  if (w.length < 4) return null;
  const options = shuffle([String(correct), ...shuffle(w).slice(0, 4)]);
  return { subtestId: sub, passage, text, options, correctIndex: options.indexOf(String(correct)), explanation, difficulty };
}

/** Soal dengan jawaban angka; pengecoh dibuat dari kesalahan hitung yang lazim. */
function numQ(sub, text, correct, explanation, { min = null, extra = [], passage = null, difficulty = 2, suffix = '' } = {}) {
  const step = Math.max(1, Math.round(Math.abs(correct) * 0.1));
  const cands = [correct + step, correct - step, correct + 2 * step, correct - 2 * step, correct * 2, correct + 1, correct - 1, correct + 10, correct - 10, correct + 3 * step, ...extra];
  if (Number.isInteger(correct) && correct % 2 === 0) cands.push(correct / 2);
  const ok = [...new Set(cands)].filter((x) => x !== correct && (min === null || x >= min) && Number.isFinite(x));
  return make(sub, text, num(correct) + suffix, ok.map((x) => num(x) + suffix), explanation, { passage, difficulty });
}

module.exports = { rnd, int, pick, shuffle, sample, gcd, lcm, fmt, num, frac, make, numQ };
