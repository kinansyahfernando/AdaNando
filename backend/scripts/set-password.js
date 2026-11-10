// Mengatur ulang password satu akun (dan membuka kuncinya) langsung di database.
// Pemakaian:  node scripts/set-password.js email@sekolah.id PasswordBaru123
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/database');

(async () => {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.log('Pemakaian: node scripts/set-password.js <email> <password-baru>');
    process.exit(1);
  }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    console.log('❌ Password minimal 8 karakter dan memuat huruf + angka.');
    process.exit(1);
  }
  try {
    const [r] = await pool.query(
      `UPDATE users SET password = ?, must_change_password = 0, failed_logins = 0,
              locked_until = NULL, is_active = 1, session_id = NULL
        WHERE LOWER(email) = LOWER(?)`,
      [await bcrypt.hash(password, 10), email]
    );
    console.log(r.affectedRows ? `✅ Password ${email} diatur. Silakan login.` : `❌ Akun ${email} tidak ditemukan.`);
  } catch (err) {
    console.error('❌ Gagal:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
