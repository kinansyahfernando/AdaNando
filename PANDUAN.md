# AdaNando v3 — Panduan Pemasangan & Pemakaian untuk Sekolah

Sistem ujian online + Try Out UTBK. Satu server melayani tiga hal sekaligus:

| Alamat | Untuk siapa | Isi |
|---|---|---|
| `https://ujian.sekolahmu.sch.id/` | **Siswa** | Aplikasi ujian (web/PWA) — jalan di laptop, Chromebook, Android, **iPhone** |
| `https://ujian.sekolahmu.sch.id/admin` | **Guru & Admin** | Panel: siswa, bank soal, ujian, pantau langsung, hasil |
| `…/api/v1` | Aplikasi | API (nilai & kunci jawaban hanya ada di sini) |

Android juga bisa memakai APK (`flutter build apk`), tapi **versi web/PWA adalah jalur utama** karena satu-satunya
yang bisa dipakai di iPhone, laptop Windows, dan Chromebook tanpa instal apa pun.

---

## 1. Apa yang sudah dibenahi (ringkas)

**Anti-curang (inti perubahan)**
- **Nilai dihitung server.** Dulu aplikasi mengirim "benar 30, salah 0" dan server percaya. Sekarang aplikasi hanya mengirim jawaban mentah.
- **Kunci jawaban tidak ada di aplikasi.** Dulu seluruh bank soal + kunci ikut terpasang di APK/web. Sekarang soal dikirim server **per bagian** dan **tanpa kunci**.
- **Acak per perangkat:** di Try Out Mandiri, soal DIPILIH ACAK dari bank soal (berbeda tiap peserta, tidak pernah berulang dalam satu bagian), urutan soal diacak, dan urutan pilihan A–E diacak. Urutan subtes tetap sama. Bank soal bawaan kini 201 butir; makin besar bank, makin beragam soal tiap peserta (tambah lewat panel / impor CSV).
- **Waktu dari jam server**, bagian yang waktunya habis otomatis dinilai walau HP siswa mati.
- **Jawaban tersimpan otomatis** ke server (HP mati/ browser tertutup → lanjut dari titik terakhir).
- **Nol toleransi (bawaan):** pindah tab/aplikasi, jendela kehilangan fokus, atau keluar layar penuh **langsung mengakhiri & mengumpulkan ujian**; tidak ada peringatan dan jumlah kesempatan tidak ditampilkan ke siswa. Copy-paste, klik kanan, PrintScreen, F12 dicatat. Guru bisa menaikkan batas per ujian di panel (angka 1 = langsung diakhiri, 0 = hanya dicatat).
- **Kunci aplikasi:** Android memakai *screen pinning* (Home/Recent tidak bisa dipakai keluar); web/Chrome memakai layar penuh + penguncian tombol Esc. iPhone/Safari tidak bisa dikunci oleh browser, sehingga pelanggaran tetap diakhiri langsung.
- **Layar ditutup (blur) saat jendela kehilangan fokus** (menyulitkan alat screenshot/Snipping Tool), **tanda air nama + NIS** di atas soal (foto layar bisa dilacak), layar HP tidak mati selama ujian, Android memblokir screenshot (FLAG_SECURE).
- **Satu akun = satu perangkat aktif.** Login di perangkat lain mengeluarkan yang lama (cegah joki/berbagi akun).
- **Token ujian + jadwal buka/tutup + target kelas.** Siswa kelas lain tidak melihat ujiannya. Ujian ditutup tepat waktu.
- **Pembahasan terkunci** sampai ujian ditutup (mode bawaan), supaya siswa yang selesai duluan tidak membocorkan jawaban.
- **Soal "khusus ujian"** tidak pernah muncul di mode Latihan, jadi kuncinya tidak bisa "dipanen" lewat latihan.
- Kunci akun setelah 5× salah password, batas laju (rate limit) yang dihitung per akun/token — bukan per IP — supaya satu Wi-Fi sekolah dengan ratusan siswa tidak saling memblokir, header keamanan (helmet), CORS terbatas, password bcrypt, wajib ganti password awal, log aktivitas (audit).

**Fitur sekolah yang dulu belum ada**
- Panel web guru/admin: kelola siswa & kelas, **impor siswa dari CSV** (password acak + kartu login siap cetak), bank soal (**impor CSV**), mapel sekolah sendiri (bukan hanya UTBK), buat ujian terjadwal, **pantau ujian langsung** (siapa mengerjakan / terputus / melanggar), tambah waktu, kumpulkan paksa, izinkan ulang, **hasil + peringkat + ekspor Excel/CSV + analisis butir soal**, log aktivitas.
- Sesi login tersimpan (tidak login ulang tiap buka), ganti password, login memakai NIS.

---

## 2. Pasang di komputer sendiri (uji coba / Windows + Laragon)

Syarat: Node.js 20+, MySQL/MariaDB (Laragon sudah termasuk).

```bash
cd backend
npm install
copy .env.example .env        # lalu isi DB_* dan JWT_SECRET (lihat petunjuk di dalam file)
npm run migrate:demo          # membuat tabel + akun demo (guru & siswa)
npm start
```

- Panel guru: <http://127.0.0.1:3000/admin> — login `guru@adanando.com` / `Guru12345` (akun demo).
- Admin pertama dibuat otomatis; **password-nya tampil sekali di layar migrasi**. Bila Anda memakai database lama, akun `admin@adanando.com / admin123` otomatis ditandai **wajib ganti password**.
- Uji otomatis (membuat data uji, jangan di database produksi): `npm test`.

Aplikasi siswa (development): `cd frontend && flutter pub get && flutter run -d chrome`
(isi `frontend/.env` dengan `API_BASE_URL=http://127.0.0.1:3000/api/v1`).

> Database lama otomatis ditingkatkan oleh `npm run migrate` (kolom baru ditambah, data lama aman).

---

## 3. Pasang untuk sekolah (server sungguhan, HTTPS)

**Disarankan:** VPS kecil (2 vCPU / 2 GB RAM; pada uji beban saya, 150 siswa mulai ujian bersamaan + menyimpan jawaban terus-menerus berjalan tanpa error di satu mesin — hasil di server Anda bisa berbeda, uji dulu dengan jumlah siswa sebenarnya) + domain. HTTPS **wajib** agar bisa dipasang di iPhone dan agar kata sandi tidak terbaca di Wi-Fi.

```bash
# di laptop developer: bangun aplikasi web siswa (sekali tiap ada pembaruan)
cd frontend
flutter pub get
flutter build web --release --no-web-resources-cdn   # tanpa CDN Google: jalan juga di jaringan sekolah yang terbatas

# di server
cp .env.docker.example .env      # isi DOMAIN, password DB, JWT_SECRET
docker compose up -d --build
```

Caddy mengurus sertifikat HTTPS (Let's Encrypt) otomatis. Arahkan DNS domain ke IP server, buka `https://domain/admin`.
Tanpa Docker: jalankan `backend` dengan `NODE_ENV=production`, isi `WEB_DIR=../frontend/build/web`, dan taruh Nginx/Caddy/Cloudflare Tunnel di depannya.

**Cadangan (backup)** — jalankan harian lewat cron:
`docker compose exec db sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" db_utbk' > backup-$(date +%F).sql`

---

## 4. Cara siswa memakai

| Perangkat | Cara |
|---|---|
| **Laptop / PC Windows, Chromebook, Mac** | Buka alamat di Chrome/Edge → ⋮ → *Instal AdaNando* (opsional). Ujian otomatis minta layar penuh. |
| **iPhone / iPad** | Buka alamat di **Safari** → tombol Bagikan → **Tambah ke Layar Utama**. Muncul seperti aplikasi biasa. |
| **Android** | Buka di Chrome → *Instal aplikasi*, atau pasang APK (`flutter build apk --release`). APK memblokir screenshot. |

Catatan iPhone: ikon & ujian jalan penuh sebagai PWA. Aplikasi iOS asli (App Store/TestFlight) butuh Mac + akun Apple Developer (US$99/tahun) — tidak diperlukan untuk memakai sistem ini.
Siswa tanpa perangkat → sekolah menyediakan laptop lab; cukup buka alamat web yang sama.

---

## 5. Alur hari-H ujian

1. **H-7:** Siswa → *Impor CSV* → unduh/cetak kartu login (NIS + password sementara). Siswa login sekali & ganti password.
2. **H-3:** Bank Soal → tambah/impor soal, set pemakaian **ujian**. Ujian → *Buat Ujian* → pilih kelas, jadwal, durasi, jumlah soal, batas pelanggaran 1 (disarankan: langsung diakhiri). Cek peringatan bank soal. Klik *Terbitkan*.
3. **H-1:** Uji coba dengan 2–3 siswa pada perangkat yang berbeda (laptop, iPhone, Android).
4. **Hari-H:** Buka *Pantau Ujian*. Bagikan **token** (6 karakter, tertera di daftar ujian) di ruangan. Siswa terputus → otomatis lanjut saat tersambung; bila perlu **+Waktu**.
5. **Selesai:** *Tutup* ujian (yang belum selesai dikumpulkan paksa, pembahasan terbuka). *Hasil* → **Unduh CSV (Excel)**; periksa *analisis butir soal* untuk soal yang kuncinya mungkin keliru.

---

## 6. Batasan yang jujur (harap dibaca)

Tidak ada sistem ujian online yang **100% tahan curang**. Yang dilakukan sistem ini: membuat curang **jauh lebih sulit dan tercatat**:

- **Screenshot/foto layar.** Android APK memblokirnya. Di web/iPhone browser **tidak bisa memblokir**; yang ada hanya blur saat fokus hilang, tanda air nama+NIS, dan pelanggaran tercatat. Foto dari HP lain tidak terdeteksi — itu sebabnya soal diacak per siswa dan tanda air dipasang.
- **Bantuan orang lain / HP kedua / AI.** Tidak terdeteksi perangkat lunak. Pengawas ruangan tetap perlu. Gunakan jadwal ketat, soal acak, dan batas waktu.
- **Pelanggaran di iPhone:** iOS menidurkan Safari saat pindah aplikasi; kejadian terlapor begitu siswa kembali (dan tercatat saat itu).
- **Kode klien bisa dibuka orang yang ahli**, tetapi karena kunci & nilai ada di server, hal terburuk yang bisa dilakukannya adalah mematikan deteksi pelanggaran — bukan mengubah nilai atau mengambil kunci.
- Soal yang **ikut diberi status "latihan/semua"** terlihat kuncinya di mode Latihan. Soal ujian sungguhan → status **ujian**.

## 7. Yang belum bisa saya uji di sini (jujur)

Saya menguji **backend & panel web** secara otomatis (69 pengujian + uji tampilan panel). Kode **Flutter** ditulis dengan teliti dan diperiksa kesesuaian sintaksnya,
tetapi **belum saya kompilasi** karena SDK Flutter tidak tersedia di lingkungan saya. Jalankan di komputer Anda:
`flutter pub get && flutter analyze && flutter test` — bila ada pesan error/peringatan, kirimkan ke saya untuk diperbaiki.
Uji juga langsung di iPhone dan Android sebelum hari-H.

---

## 8. Input soal dengan gambar & impor Excel + ZIP

- **Satu soal:** Panel → Bank Soal → **+ Soal**. Bisa mengunggah gambar untuk pertanyaan dan untuk tiap pilihan (A–E); pilihan boleh berisi gambar saja. PNG/JPG/GIF/WEBP, maks. 3 MB per gambar. Gambar tersimpan di `backend/public/uploads/` dan disajikan di `/uploads/...`.
- **Banyak soal:** Bank Soal → **Impor Excel + ZIP**. Unduh templat Excel, tulis NAMA FILE gambar di kolom `gambar_soal` / `gambar_a`…`gambar_e`, masukkan semua gambar ke satu `.zip`, lalu unggah keduanya. Baris yang gagal ditampilkan beserta alasannya; baris lain tetap masuk.
- **Docker:** folder gambar sudah dipasang sebagai volume agar tidak hilang saat container dibangun ulang. Sertakan `public/uploads` dalam cadangan (backup).
- **Aplikasi (Flutter):** `lib/core/services/question_upload_service.dart` berisi service Dio FormData untuk mengirim soal + gambar bila Anda ingin membuat layar input soal di aplikasi.

---

## 9. Peran, arsip Excel khusus admin, dan fitur penyelenggaraan

| Peran | Boleh |
|---|---|
| **Admin** | Semuanya, termasuk **Arsip Excel** (bank soal + kunci + hasil), kelola pengguna staf, log aktivitas. |
| **Guru** | Bank soal & ujian **miliknya sendiri** (soal/ujian guru lain hanya bisa dilihat), siswa, hasil, potensi, pengumuman. |
| **Pengawas** | Hanya **Pantau Ujian**: melihat peserta, tambah waktu, kumpulkan paksa. Tidak bisa melihat soal, kunci, atau hasil. |
| **Siswa** | Aplikasi ujian. |

- **Arsip Excel (khusus admin):** menu *Arsip Excel (Admin)* → buat berkas Excel bank soal + kunci jawaban (semua / per mapel) atau naskah + kunci + hasil per ujian. Berkas disimpan di `backend/storage/exports` (di luar folder web), hanya bisa diunduh admin lewat API, dan setiap pembuatan/unduhan tercatat di Log Aktivitas. Excel tidak dienkripsi; hapus dari arsip bila tidak diperlukan. Sertakan `backend/storage` dalam backup.
- **Beranda** menampilkan daftar langkah awal dengan kemajuan; **Pratinjau** soal dan naskah ujian (dengan kunci) tersedia untuk guru; **soal ganda** dicegah; **peringatan + bunyi** muncul di layar pantau saat peserta melanggar; **rekap per kelas** dan **Berita Acara** siap cetak ada di halaman Hasil.
- **Rumus matematika:** tulis di soal/pilihan/pembahasan dengan tanda dolar, mis. `$\frac{a}{b}$`, `$x^2$`, `$\sqrt{16}$`, atau `$$ ... $$` untuk rumus besar. Pratinjau muncul langsung di form soal; siswa melihat rumus tertata di aplikasi.
- **Pengumuman** dari guru/admin tampil di beranda aplikasi siswa. **Impor siswa** bisa dari Excel (.xlsx) maupun CSV.

---

## 10. Wi-Fi putus, logout, logo, dan fitur interaktif

- **Wi-Fi putus sementara tidak dihukum dan tidak tercatat sebagai pelanggaran.** Setiap jawaban disimpan di perangkat siswa saat itu juga dan di server begitu tersambung (dicoba ulang tiap 8 detik). Mengumpulkan jawaban saat offline diulang otomatis; tidak ada lagi tombol "Keluar" yang bisa mengakhiri ujian secara tidak sengaja. Jam ujian tetap berjalan di server. Bila siswa benar-benar meninggalkan layar ujian saat offline, laporannya dikirim setelah tersambung dan baru dihitung saat itu.
- **Logout:** siswa punya tombol keluar di beranda (pojok kartu atas), menu samping (layar lebar), dan halaman Akun, dengan konfirmasi. Panel punya tombol **Keluar** di pojok kanan atas. Keluar mencabut **semua** sesi akun itu (aplikasi dan panel sekaligus), lalu kembali ke halaman login. Saat ujian berlangsung tidak ada tombol logout.
- **Login tunggal:** admin, guru, dan pengawas login di aplikasi lalu langsung diarahkan ke Panel (tanpa halaman perantara); siswa langsung ke beranda.
- **Logo:** maskot AdaNando dipakai sebagai ikon aplikasi (Android, iOS, web, Windows), ikon tab browser, layar pembuka, halaman login, dan panel. Berkas sumber: `frontend/assets/images/logo.png` (logo penuh) dan `logo_mark.png` (maskot). Gambar asli hanya 340 px, jadi ikon besar terlihat sedikit lembut; ganti dengan PNG minimal 1024 px bila ada, lalu minta dibuatkan ulang.
- **Interaktif:** transisi halaman, kartu muncul berurutan, pilihan jawaban yang bereaksi, kapsul waktu berubah warna (oranye 5 menit terakhir, merah 1 menit terakhir) dan **HP bergetar ringan saat 10 detik terakhir** (Android; iPhone/Safari tidak mendukung getar), skor menghitung naik, confetti untuk hasil ≥ 70%, ukuran huruf soal bisa diatur siswa (kecil sampai sangat besar).
- **Progres belajar di beranda:** rentetan hari belajar, target harian 20 soal, dan 8 lencana (dihitung dari riwayat latihan/ujian).
- **Mode gelap belum ada.** Warna aplikasi tertulis tetap di banyak tempat; mode gelap yang rapi perlu perombakan sistem warna dan sebaiknya dikerjakan setelah aplikasi lolos uji di perangkat. Sebagai gantinya tersedia pengaturan ukuran huruf dan warna terang yang lembut.

---

## 11. Pemeriksaan yang sudah dijalankan (dan yang belum)

**Sudah dijalankan secara nyata**
- **Kompilasi Flutter (analisis statis penuh) terhadap Flutter 3.50 + Dart 3.14**: 0 error di kode aplikasi. Pemeriksaan ini menemukan dan memperbaiki satu error build nyata (impor Cupertino) yang pasti membuat `flutter run` gagal. Paket pihak ketiga dibandingkan dengan sumber aslinya (dio, provider, shared_preferences, url_launcher, wakelock_plus, flutter_math_fork, flutter_dotenv); salah pakai API terbukti terdeteksi oleh uji kontrol.
- **Tes logika Flutter dijalankan sungguhan** (11 tes: model soal, respons server, rentetan/target/lencana).
- **Backend: 126 tes otomatis** (`npm test`), termasuk Try Out Mandiri penuh 160 soal, anti-curang, peran, arsip Excel, logout.
- **Simulasi ujian dengan Wi-Fi buruk** (`npm run sim`): 30 sampai 100 siswa serentak, ±30% permintaan hilang dan ±15% balasan hilang. Hasil: nilai tiap siswa tepat sama dengan jawaban yang dimaksudkan, 0 pelanggaran, 0 percobaan ganda; siswa yang offline sampai waktu habis dinilai dari jawaban tersimpan.
- **Kunci soal buatan program diperiksa ulang secara independen** (`python3 scripts/verify-questions.py`): 158 dari 158 cocok. Soal tulisan tangan (PPU, PBM, LBI, LBE) sudah saya baca ulang tetapi tetap sebaiknya ditinjau guru mapel.
- **Try Out Mandiri kini penuh 160 soal** (bank soal 243 butir).

**Belum bisa dibuktikan tanpa perangkat asli** (uji sendiri sebelum hari-H): kunci aplikasi Android (*screen pinning*), getar 10 detik terakhir, layar penuh + blur di laptop, tampilan di iPhone/Safari, dan tampilan visual animasi/confetti. Manifest Android kini memuat izin INTERNET (tanpa itu APK rilis tidak bisa login) dan mengizinkan HTTP agar server di jaringan lokal bisa dipakai; untuk server publik gunakan HTTPS.

---

## 12. Ekspor & impor bank soal

- **Ekspor (khusus admin):** Bank Soal → **⬇ Ekspor**. Pilih soal (sesuai filter atau semua) dan format: **Excel + ZIP gambar** (lengkap, disarankan), Excel saja, atau CSV. Berkas berisi kunci jawaban dan pembahasan, jadi rahasia; setiap ekspor tercatat di Log Aktivitas. Guru, pengawas, dan siswa ditolak oleh server.
- **Impor:** *Impor Excel + ZIP* atau *Impor CSV*. Berkas hasil ekspor memakai kolom yang sama dengan impor, jadi bisa **diimpor ulang** (di server ini atau server lain): unggah `soal.xlsx` dan ZIP gambarnya.
- Kolom: `mapel, soal, gambar_soal, a, gambar_a … f, gambar_f, kunci, pembahasan, wacana, pemakaian, tingkat` (kolom `kode` dan `id` diabaikan). `mapel` boleh ID, singkatan, atau nama mapel. `tingkat`: 1 mudah, 2 sedang, 3 sulit. Berkas dari menu *Arsip Excel* juga bisa diimpor.
- Soal yang sama dengan yang sudah ada **dilewati otomatis**, jadi mengimpor berkas yang sama dua kali tidak menggandakan soal. Pilihan kosong di tengah ditolak (kunci tidak ikut bergeser). Setelah impor muncul laporan baris yang gagal beserta alasannya, dan bisa diunduh sebagai CSV.
- **Cepat:** soal dimasukkan massal dalam satu transaksi (1.200 soal Excel sekitar 0,3 detik di mesin uji). CSV besar dikirim bertahap 400 baris, tanpa batas 500 soal seperti sebelumnya.
