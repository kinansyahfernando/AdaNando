// src/modules/auth/auth.service.js
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { ONLINE_WINDOW_MS } = require('../../utils/presence');
const env = require('../../config/env');
const { pool } = require('../../config/database');
const { HttpError, str } = require('../../utils/http');
const { audit } = require('../../utils/audit');

// Hash tiruan: dipakai agar waktu respons sama baik akun ada maupun tidak (cegah user enumeration)
const DUMMY_HASH = bcrypt.hashSync('tidak-ada-akun', 10);

const checkPasswordPolicy = (password) => {
  const p = String(password || '');
  if (p.length < 8) throw new HttpError('Password minimal 8 karakter.');
  if (p.length > 72) throw new HttpError('Password maksimal 72 karakter.');
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) throw new HttpError('Password harus memuat huruf dan angka.');
};

// Aturan password pendaftaran mandiri (sama dengan daftar centang di aplikasi):
// 8-72 karakter, ada huruf besar, huruf kecil, dan angka.
const checkRegisterPolicy = (password) => {
  const p = String(password || '');
  if (p.length < 8) throw new HttpError('Password minimal 8 karakter.');
  if (p.length > 72) throw new HttpError('Password maksimal 72 karakter.');
  if (!/[A-Z]/.test(p)) throw new HttpError('Password harus memuat huruf besar.');
  if (!/[a-z]/.test(p)) throw new HttpError('Password harus memuat huruf kecil.');
  if (!/\d/.test(p)) throw new HttpError('Password harus memuat angka.');
};

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, mustChangePassword: !!u.must_change_password,
});

// ts = waktu penerbitan (ms). Dipakai untuk mencabut semua token lama saat pengguna keluar / ganti password.
const issueToken = (user, sid, ts = Date.now()) =>
  jwt.sign({ id: user.id, role: user.role, sid, ts }, env.jwtSecret, { expiresIn: env.jwtExpires });

const login = async (req, identifier, password) => {
  const id = str(identifier, 150).toLowerCase();
  if (!id || !password) throw new HttpError('Email dan password wajib diisi.');
  if (!env.jwtSecret) throw new HttpError('Server belum dikonfigurasi (JWT_SECRET kosong).', 500);

  const [rows] = await pool.query(
    'SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1',
    [id]
  );
  const user = rows[0];
  const now = Date.now();

  if (user && user.locked_until && Number(user.locked_until) > now) {
    const minutes = Math.ceil((Number(user.locked_until) - now) / 60000);
    throw new HttpError(`Akun dikunci sementara karena terlalu banyak salah password. Coba lagi dalam ${minutes} menit.`, 423);
  }

  const ok = await bcrypt.compare(String(password), user ? user.password : DUMMY_HASH);
  if (!user || !ok) {
    if (user) {
      const fails = (user.failed_logins || 0) + 1;
      if (fails >= env.maxFailedLogins) {
        await pool.query('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?',
          [now + env.lockMinutes * 60000, user.id]);
        await audit(req, 'login_locked', user.email, `Dikunci ${env.lockMinutes} menit`, user.id);
      } else {
        await pool.query('UPDATE users SET failed_logins = ? WHERE id = ?', [fails, user.id]);
      }
    }
    await audit(req, 'login_failed', id, null, user ? user.id : null);
    throw new HttpError('Email atau password salah.', 401);
  }

  if (!user.is_active) throw new HttpError('Akun dinonaktifkan. Hubungi admin sekolah.', 403);

  const sid = crypto.randomBytes(16).toString('hex');
  await pool.query(
    'UPDATE users SET failed_logins = 0, locked_until = NULL, session_id = ?, last_login_at = ? WHERE id = ?',
    [sid, now, user.id]
  );
  await audit(req, 'login', user.email, null, user.id);

  return {
    message: 'Login berhasil',
    token: issueToken(user, sid),
    user: publicUser(user),
  };
};

const register = async (req, name, email, password) => {
  if (!env.allowRegister) {
    throw new HttpError('Pendaftaran mandiri dinonaktifkan. Minta akun ke admin.', 403);
  }
  const cleanName = str(name, 100);
  const cleanEmail = str(email, 150).toLowerCase();
  if (!cleanName || !cleanEmail) throw new HttpError('Nama dan email wajib diisi.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new HttpError('Format email tidak valid.');
  checkRegisterPolicy(password);

  const [existing] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail]);
  if (existing.length > 0) throw new HttpError('Email sudah terdaftar.', 409);

  // Pendaftaran publik SELALU menjadi siswa; role dari klien diabaikan.
  const [result] = await pool.query(
    "INSERT INTO users (name, email, password, role, created_ms) VALUES (?, ?, ?, 'siswa', ?)",
    [cleanName, cleanEmail, await bcrypt.hash(String(password), 10), Date.now()]
  );
  await audit(req, 'register', cleanEmail, null, result.insertId);
  return { message: 'Registrasi berhasil' };
};

const me = async (user) => {
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [user.id]);
  return { user: publicUser(rows[0]) };
};

// Ubah nama tampilan (hanya nama; email dan peran tidak bisa diubah sendiri)
const updateProfile = async (req, user, name) => {
  const clean = str(name, 60).replace(/\s+/g, ' ').trim();
  if (clean.length < 2) throw new HttpError('Nama minimal 2 karakter.');
  await pool.query('UPDATE users SET name = ? WHERE id = ?', [clean, user.id]);
  await audit(req, 'update_profile', user.email, null, user.id);
  return me(user);
};

const changePassword = async (req, user, oldPassword, newPassword) => {
  const [rows] = await pool.query('SELECT password FROM users WHERE id = ?', [user.id]);
  if (!rows[0] || !(await bcrypt.compare(String(oldPassword || ''), rows[0].password))) {
    throw new HttpError('Password lama salah.', 400);
  }
  checkPasswordPolicy(newPassword);
  if (oldPassword === newPassword) throw new HttpError('Password baru harus berbeda dari password lama.');

  const sid = crypto.randomBytes(16).toString('hex'); // sesi lain otomatis keluar
  const now = Date.now();
  await pool.query('UPDATE users SET password = ?, must_change_password = 0, session_id = ?, logout_at = ? WHERE id = ?',
    [await bcrypt.hash(String(newPassword), 10), sid, now, user.id]);
  await audit(req, 'change_password', user.email);
  return { message: 'Password berhasil diganti.', token: issueToken(user, sid, now) };
};

const logout = async (req, user) => {
  // Semua token yang terbit sebelum saat ini (aplikasi, panel, perangkat lain) langsung tidak berlaku
  await pool.query('UPDATE users SET session_id = NULL, logout_at = ?, last_seen_at = NULL WHERE id = ?', [Date.now(), user.id]);
  await audit(req, 'logout', user.email);
  return { message: 'OK' };
};

// Aplikasi siswa mengirim sinyal berkala selama terbuka -> status Online di panel admin
const ping = async (user) => {
  // online_since hanya berubah saat siswa baru muncul lagi (urutan SET penting: baca last_seen_at lama dulu)
  const now = Date.now();
  await pool.query(
    'UPDATE users SET online_since = IF(last_seen_at IS NULL OR last_seen_at < ?, ?, online_since), last_seen_at = ? WHERE id = ?',
    [now - ONLINE_WINDOW_MS, now, now, user.id]
  );
  return { message: 'OK' };
};

// Aplikasi ditutup / masuk latar belakang -> langsung Offline
const offline = async (user) => {
  await pool.query('UPDATE users SET last_seen_at = NULL WHERE id = ?', [user.id]);
  return { message: 'OK' };
};

module.exports = { login, register, me, updateProfile, changePassword, logout, ping, offline, checkPasswordPolicy, checkRegisterPolicy, publicUser };
