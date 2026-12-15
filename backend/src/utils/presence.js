// src/utils/presence.js
// Siswa dianggap "online" bila aplikasinya mengirim sinyal (POST /auth/ping) dalam jangka ini.
// Aplikasi mengirim sinyal tiap 30 detik selama terbuka, jadi 90 detik = toleransi 3x.
const ONLINE_WINDOW_MS = 90 * 1000;

module.exports = { ONLINE_WINDOW_MS };
