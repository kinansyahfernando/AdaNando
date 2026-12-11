// src/config/env.js
// Semua pengaturan dibaca dari .env di satu tempat, lengkap dengan nilai bawaan yang aman.
require('dotenv').config();

const bool = (v, def) => (v == null || v === '' ? def : ['1', 'true', 'yes', 'ya'].includes(String(v).toLowerCase()));
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

const env = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',

  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpires: process.env.JWT_EXPIRES || '12h',

  // Pendaftaran mandiri siswa (nama + email + password). Set ALLOW_REGISTER=false untuk mematikannya.
  allowRegister: bool(process.env.ALLOW_REGISTER, true),

  // Alamat aplikasi siswa (halaman login/daftar). Admin yang keluar dari panel diarahkan ke sini.
  // Kosong = pakai "/" bila WEB_DIR disajikan server ini, selain itu tetap di layar login panel.
  appUrl: process.env.APP_URL || '',

  // Satu akun siswa hanya boleh aktif di satu perangkat (cegah berbagi akun / joki).
  singleSession: bool(process.env.SINGLE_SESSION, true),

  // Daftar origin tambahan yang boleh memanggil API (pisahkan koma). Same-origin selalu boleh.
  corsOrigins: list(process.env.CORS_ORIGINS),

  // Isi 1 bila di belakang reverse proxy (Nginx / Caddy / Cloudflare) agar IP asli terbaca.
  trustProxy: process.env.TRUST_PROXY || '',

  // Folder hasil build Flutter Web (flutter build web) yang ingin disajikan di "/"
  webDir: process.env.WEB_DIR || '',

  // Batas percobaan login salah sebelum akun dikunci sementara
  maxFailedLogins: Number(process.env.MAX_FAILED_LOGINS) || 5,
  lockMinutes: Number(process.env.LOCK_MINUTES) || 10,
};

env.validate = () => {
  const problems = [];
  if (!env.jwtSecret) problems.push('JWT_SECRET belum diisi di .env');
  else if (isProd && env.jwtSecret.length < 32) problems.push('JWT_SECRET minimal 32 karakter di mode production');
  return problems;
};

module.exports = env;
