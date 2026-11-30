// backend/scripts/seed-admin.js
// Pakai:  node scripts/seed-admin.js          -> buat/perbarui 1 akun admin dari .env
//         node scripts/seed-admin.js --only   -> sekaligus ubah admin lain menjadi guru
const bcrypt = require('bcryptjs');
try { require('dotenv').config(); } catch (_) { /* env.js yang memuat .env */ }
const { pool } = require('../src/config/database');

(async () => {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ADMIN_EMAIL di .env tidak valid.');
  if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('ADMIN_PASSWORD harus 8-72 karakter dan memuat huruf + angka.');
  }

  const hash = await bcrypt.hash(password, 10);
  const [rows] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [email]);

  let adminId;
  if (rows[0]) {
    adminId = rows[0].id;
    await pool.query(
      `UPDATE users SET password = ?, role = 'admin', is_active = 1, must_change_password = 0,
         failed_logins = 0, locked_until = NULL, session_id = NULL WHERE id = ?`,
      [hash, adminId]
    );
    console.log('Akun admin diperbarui:', email);
  } else {
    const [r] = await pool.query(
      `INSERT INTO users (name, email, password, role, is_active, must_change_password, created_ms)
       VALUES ('Administrator', ?, ?, 'admin', 1, 0, ?)`,
      [email, hash, Date.now()]
    );
    adminId = r.insertId;
    console.log('Akun admin dibuat:', email);
  }

  const [others] = await pool.query("SELECT id, email FROM users WHERE role = 'admin' AND id <> ?", [adminId]);
  if (others.length) {
    if (process.argv.includes('--only')) {
      await pool.query("UPDATE users SET role = 'guru' WHERE role = 'admin' AND id <> ?", [adminId]);
      console.log('Admin lain diubah jadi guru:', others.map((o) => o.email).join(', '));
    } else {
      console.log('Masih ada admin lain:', others.map((o) => o.email).join(', '),
        '-> jalankan dengan --only supaya hanya 1 admin.');
    }
  }
  console.log('Selesai. Login dengan email + ADMIN_PASSWORD dari .env.');
})()
  .catch((e) => { console.error('Gagal:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());