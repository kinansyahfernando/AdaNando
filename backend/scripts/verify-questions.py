#!/usr/bin/env python3
"""Hitung ulang kunci jawaban soal PK / PM / PU buatan program dengan membaca TEKS soalnya.
Pemakaian:  python3 scripts/verify-questions.py   (dari folder backend)
Perhitungan sengaja ditulis terpisah dari generate-questions.js agar menjadi pemeriksaan independen."""
import json, re, sys
from fractions import Fraction
from math import gcd
from pathlib import Path

qs = json.loads((Path(__file__).parent.parent / 'data' / 'extra-questions.json').read_text(encoding='utf-8'))
num = lambda s: int(s.replace('.', ''))
def frac(f): f = Fraction(f); return f"{f.numerator}/{f.denominator}"

def solve(q):
    t = q['text']; c = q['code']
    if c.startswith('pk'):
        if m := re.match(r'Berapakah (\d+)% dari (\d+)\?', t): return str(int(m[1]) * int(m[2]) // 100)
        if m := re.match(r'Hasil dari (\d+)/(\d+) \+ (\d+)/(\d+)', t): return frac(Fraction(int(m[1]), int(m[2])) + Fraction(int(m[3]), int(m[4])))
        if m := re.match(r'Rata-rata dari lima nilai ([\d, ]+) adalah', t):
            v = [int(x) for x in m[1].split(',')]; return str(sum(v) // 5) if sum(v) % 5 == 0 else 'TIDAK-BULAT'
        if m := re.match(r'Perbandingan uang Rina dan Sari adalah (\d+) : (\d+)\. Jika jumlah uang mereka Rp([\d.]+)', t):
            a, b, s = int(m[1]), int(m[2]), num(m[3]); return f"{s // (a + b) * (b - a):,}".replace(',', '.')
        if m := re.match(r'Sebuah mobil melaju dengan kecepatan (\d+) km/jam selama (\d+) jam', t): return str(int(m[1]) * int(m[2]))
        if m := re.match(r'Jika (\d+)x \+ (\d+) = (\d+), maka', t): return str((int(m[3]) - int(m[2])) // int(m[1]))
        if m := re.match(r'Suku berikutnya dari barisan ([\d, ]+), … adalah', t):
            v = [int(x) for x in m[1].split(',')]; d = v[1] - v[0]
            if all(v[i + 1] - v[i] == d for i in range(len(v) - 1)): return str(v[-1] + d)
            r = v[1] // v[0]
            if all(v[i + 1] == v[i] * r for i in range(len(v) - 1)): return str(v[-1] * r)
        if m := re.match(r'Keliling sebuah persegi panjang (\d+) cm dan panjangnya (\d+) cm', t):
            p, l = int(m[1]), int(m[2]); return str(l * (p // 2 - l))
    if c.startswith('pm'):
        if m := re.match(r'Umur seorang ayah (\d+) kali umur anaknya\. Jumlah umur mereka (\d+) tahun', t): return str(int(m[2]) // (int(m[1]) + 1))
        if m := re.match(r'Harga sebuah tas Rp([\d.]+) mendapat diskon (\d+)%', t): p = num(m[1]); return f"{p - p * int(m[2]) // 100:,}".replace(',', '.')
        if m := re.match(r'Pekerja A .* dalam (\d+) hari, sedangkan pekerja B dalam (\d+) hari', t): a, b = int(m[1]), int(m[2]); return str(a * b // (a + b))
        if m := re.match(r'.*seharga Rp([\d.]+) dan menjualnya Rp([\d.]+)\. Persentase', t): p, q = num(m[1]), num(m[2]); return str((q - p) * 100 // p)
        if m := re.match(r'Jumlah dua bilangan adalah (\d+) dan selisihnya (\d+)', t): return str((int(m[1]) + int(m[2])) // 2)
        if m := re.match(r'Sebuah kantong berisi (\d+) kelereng merah dan (\d+) kelereng biru', t): return frac(Fraction(int(m[1]), int(m[1]) + int(m[2])))
        if m := re.match(r'Jumlah (\d+) suku pertama deret aritmetika dengan suku pertama (\d+) dan beda (\d+)', t):
            n, a, d = map(int, m.groups()); return f"{n * (2 * a + (n - 1) * d) // 2:,}".replace(',', '.')
    if c.startswith('pu'):
        if ' lebih tinggi daripada ' in t:
            pairs = re.findall(r'(\w+) lebih tinggi daripada (\w+)\.', t)
            higher = {a for a, _ in pairs}; lower = {b for _, b in pairs}
            tallest = (higher - lower).pop(); shortest = (lower - higher).pop()
            return tallest if 'paling tinggi' in t else shortest
        if m := re.match(r'Semua (.+?) adalah (.+?)\. Semua (.+?) adalah (.+?)\. Kesimpulan', t):
            return f"Semua {m[1]} adalah {m[4]}."
        if m := re.match(r'Semua (.+?) adalah (.+?)\. Tidak ada (.+?) yang termasuk (.+?)\. Kesimpulan', t):
            return f"Tidak ada {m[1]} yang termasuk {m[4]}."
    if c.startswith('lbi') and q.get('passage'):
        ps = q['passage']
        if m := re.match(r'Perpustakaan .+? dikunjungi ([\d.]+) orang .* bertambah (\d+) buku sehingga kini berjumlah (\d+) buku\. Pengelola berencana menambah (\d+) meja', ps):
            if 'sebelum bertambah' in t: return str(int(m[3]) - int(m[2]))
            if 'meja baca baru' in t: return m[4]
        if m := re.match(r'Kantin Sekolah .+? menjual (\d+) porsi .* Rp([\d.]+) per porsi\. Pada hari Jumat penjualan turun menjadi (\d+) porsi', ps):
            x, h, y = int(m[1]), num(m[2]), int(m[3])
            if 'penghasilan' in t: return f"{x * h:,}".replace(',', '.')
            if 'penurunan' in t: return str(x - y)
        if m := re.match(r'Pak (.+?) memanen ([\d.]+) kilogram jagung dari ladang seluas (\d+) hektare\. .* Rp([\d.]+) per kilogram', ps):
            kg, luas, h = num(m[2]), int(m[3]), num(m[4])
            if 'per hektare' in t: return str(kg // luas)
            if 'pendapatan' in t: return f"{kg * h:,}".replace(',', '.')
    return None

bad = skipped = ok = 0
for q in qs:
    if q['subtestId'] not in ('pk', 'pm', 'pu', 'lbi'): continue
    want = solve(q)
    if want is None:
        if q['subtestId'] != 'lbi': skipped += 1; print('  (tidak dikenali)', q['code'], q['text'][:70])
        continue  # LBI tulisan tangan tidak bisa dihitung otomatis
    got = q['options'][q['correctIndex']]
    if got != want:
        bad += 1; print(f"  ✗ {q['code']}: kunci={got!r}, hitung ulang={want!r} :: {q['text'][:80]}")
    else: ok += 1
    if len(set(q['options'])) != len(q['options']): bad += 1; print('  ✗ opsi kembar', q['code'])
print(f"\nDiperiksa independen: {ok} cocok, {bad} salah, {skipped} tidak dikenali (PK/PM/PU + bacaan berangka LBI buatan program; soal tulisan tangan perlu dibaca manusia)")
sys.exit(1 if bad else 0)
