# Ganti LBI menjadi Literasi Ilmu Pengetahuan (LIP)

1. **Backup database** `db_utbk` (HeidiSQL: klik kanan database > Export database as SQL, centang data).
2. Matikan backend. Pastikan tidak ada siswa yang sedang ujian.
3. Ekstrak zip ini ke folder `AdaNando`, pilih **Replace** untuk semua file.
4. Di HeidiSQL: File > Load SQL file > `backend/sql/ganti_lbi_ke_lip.sql` > Run (F9).
   Perhatian: semua soal dan riwayat nilai LBI terhapus permanen.
   Hasil di akhir harus menampilkan `lip = 438` dan tidak ada `lbi`.
5. Nyalakan backend: `cd backend` lalu `npm run dev`.
6. Flutter: stop lalu `flutter run` lagi (bukan hot reload). Untuk web/APK, build ulang.

Kalau database di komputer lain atau di cloud bukan bernama `db_utbk`, ubah baris `USE` di file SQL.
