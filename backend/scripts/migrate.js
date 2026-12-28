// backend/scripts/migrate.js
// Membuat / memperbarui seluruh tabel AdaNando v3. AMAN dijalankan berulang kali.
//   npm run migrate            -> skema + data awal (mapel, bank soal contoh, Try Out Mandiri, admin)
//   npm run migrate -- --demo  -> tambah juga akun demo (guru & siswa) untuk uji coba
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/database');

const demo = process.argv.includes('--demo');

const runSqlFile = async (file) => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', file), 'utf8');
  const statements = sql.split(';').map((s) => s.replace(/--.*$/gm, '').trim()).filter(Boolean);
  for (const stmt of statements) await pool.query(stmt);
};

const dbName = () => process.env.DB_NAME || 'db_utbk';

const columnInfo = async (table, column) => {
  const [rows] = await pool.query(
    'SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [dbName(), table, column]
  );
  return rows[0] || null;
};

const indexExists = async (table, name) => {
  const [rows] = await pool.query(
    'SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1',
    [dbName(), table, name]
  );
  return rows.length > 0;
};

const addColumn = async (table, column, ddl) => {
  if (await columnInfo(table, column)) return false;
  await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`   + kolom ${table}.${column}`);
  return true;
};

const randomPassword = () => crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, 'x').slice(0, 12);

const MANDIRI_SECTIONS = [
  { subtestId: 'pu',  name: 'Penalaran Umum',                 questions: 30, seconds: 30 * 60 },
  { subtestId: 'ppu', name: 'Pengetahuan dan Pemahaman Umum', questions: 20, seconds: 15 * 60 },
  { subtestId: 'pbm', name: 'Pemahaman Bacaan dan Menulis',   questions: 20, seconds: 25 * 60 },
  { subtestId: 'pk',  name: 'Pengetahuan Kuantitatif',        questions: 20, seconds: 20 * 60 },
  { subtestId: 'lip', name: 'Literasi Ilmu Pengetahuan',      questions: 30, seconds: 2550 },
  { subtestId: 'lbe', name: 'Literasi Bahasa Inggris',        questions: 20, seconds: 20 * 60 },
  { subtestId: 'pm',  name: 'Penalaran Matematika',           questions: 20, seconds: 2550 },
];

const SUBTESTS = [
  ['pu', 'PU', 'Penalaran Umum'], ['ppu', 'PPU', 'Pengetahuan dan Pemahaman Umum'],
  ['pbm', 'PBM', 'Pemahaman Bacaan dan Menulis'], ['pk', 'PK', 'Pengetahuan Kuantitatif'],
  ['lip', 'LIP', 'Literasi Ilmu Pengetahuan'], ['lbe', 'LBE', 'Literasi Bahasa Inggris'],
  ['pm', 'PM', 'Penalaran Matematika'],
];

// Tabel dengan nama sama tapi struktur lama / berbeda (mis. sisa percobaan sebelumnya) tidak boleh
// merusak migrasi: ganti namanya menjadi old_<nama>, lalu buat tabel baru yang benar.
const EXPECTED = {
  subtests: 'is_utbk', questions: 'usage_type', exams: 'sections',
  exam_attempts: 'plan', attempt_sections: 'section_idx',
  violation_logs: 'counted', audit_logs: 'actor_id',
};
const tableExists = async (name) => {
  const [rows] = await pool.query(
    'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [dbName(), name]
  );
  return rows.length > 0;
};
const quarantineOldTables = async () => {
  for (const [table, marker] of Object.entries(EXPECTED)) {
    if (!(await tableExists(table))) continue;
    if (await columnInfo(table, marker)) continue;
    let target = `old_${table}`;
    if (await tableExists(target)) target = `old_${table}_${Date.now()}`;
    await pool.query(`RENAME TABLE \`${table}\` TO \`${target}\``);
    console.log(`   ~ tabel lama "${table}" punya struktur berbeda, diganti nama menjadi "${target}" (datanya aman)`);
  }
};

(async () => {
  try {
    console.log('➡️  Membuat tabel...');
    await quarantineOldTables();
    await runSqlFile('rooms.sql');
    await runSqlFile('tryout.sql'); // practice_results (riwayat Potensi) + tabel lama
    await runSqlFile('schema.sql');

    console.log('➡️  Menyesuaikan tabel users...');
    const role = await columnInfo('users', 'role');
    if (role && /^enum/i.test(role.COLUMN_TYPE)) {
      await pool.query("ALTER TABLE users MODIFY role VARCHAR(10) NOT NULL DEFAULT 'siswa'");
      console.log('   ~ users.role diubah dari ENUM menjadi VARCHAR (agar role "guru" bisa dipakai)');
    }
    await addColumn('users', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
    await addColumn('users', 'must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumn('users', 'failed_logins', 'INT NOT NULL DEFAULT 0');
    await addColumn('users', 'locked_until', 'BIGINT NULL');
    await addColumn('users', 'session_id', 'VARCHAR(64) NULL');
    await addColumn('users', 'last_login_at', 'BIGINT NULL');
    await addColumn('users', 'created_ms', 'BIGINT NULL');
    await addColumn('users', 'logout_at', 'BIGINT NULL');
    await addColumn('users', 'online_since', 'BIGINT NULL');
    await addColumn('users', 'last_seen_at', 'BIGINT NULL'); // sinyal terakhir aplikasi siswa (status online)

    await addColumn('exam_attempts', 'total_questions', 'INT NULL');
    await addColumn('questions', 'image_url', 'VARCHAR(255) NULL');
    await addColumn('questions', 'option_images', 'TEXT NULL');

    console.log('➡️  Mengisi data awal...');
    for (const [id, code, name] of SUBTESTS) {
      await pool.query(
        'INSERT INTO subtests (id, code, name, is_utbk) VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE code = VALUES(code), name = VALUES(name), is_utbk = 1',
        [id, code, name]
      );
    }

    await require('../src/config/removeLbi').removeLbi(); // hapus sisa LBI, ganti ke LIP (sekali)

    const [[{ n: qCount }]] = await pool.query('SELECT COUNT(*) AS n FROM questions');
    if (qCount === 0) {
      const bank = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-questions.json'), 'utf8'));
      for (const q of bank) {
        await pool.query(
          `INSERT INTO questions (code, subtest_id, passage, text, options, correct_index, explanation, usage_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'semua', ?)`,
          [q.code, q.subtestId, q.passage, q.text, JSON.stringify(q.options), q.correctIndex, q.explanation, Date.now()]
        );
      }
      console.log(`   + ${bank.length} soal contoh dimasukkan ke bank soal`);
    }

    // Bank soal tambahan (idempotent: soal dengan kode yang sama dilewati, soal lama tidak diubah/dihapus)
    for (const fname of ['extra-questions.json', 'fixed-questions.json', 'bank-questions.json', 'lip-questions.json']) {
      const extraFile = path.join(__dirname, '..', 'data', fname);
      if (!fs.existsSync(extraFile)) continue;
      const extra = JSON.parse(fs.readFileSync(extraFile, 'utf8'));
      let added = 0;
      const now = Date.now();
      for (let i = 0; i < extra.length; i += 200) { // dimasukkan per 200 soal supaya cepat, juga ke database cloud
        const rows = extra.slice(i, i + 200).map((q) => [q.code, q.subtestId, q.passage, q.text, JSON.stringify(q.options), q.correctIndex, q.explanation, q.difficulty || 2, 'semua', now]);
        const [r] = await pool.query(
          'INSERT IGNORE INTO questions (code, subtest_id, passage, text, options, correct_index, explanation, difficulty, usage_type, created_at) VALUES ?',
          [rows]
        );
        added += r.affectedRows;
      }
      if (added) console.log(`   + ${added} soal dari ${fname} dimasukkan ke bank soal`);
    }

    // Soal lama yang ditemukan bermasalah (kembar / premis keliru / pilihan ambigu) dinonaktifkan, bukan dihapus,
    // sehingga riwayat ujian siswa tetap utuh. Batch generator versi awal (kode ...-b0001) juga digantikan batch terverifikasi (...-c0001).
    const retiredFile = path.join(__dirname, '..', 'data', 'retired-codes.json');
    if (fs.existsSync(retiredFile)) {
      const codes = JSON.parse(fs.readFileSync(retiredFile, 'utf8'));
      if (codes.length) await pool.query('UPDATE questions SET is_active = 0 WHERE code IN (?) AND is_active = 1', [codes]);
    }
    const [oldBatch] = await pool.query("UPDATE questions SET is_active = 0 WHERE code REGEXP '^[a-z]+-b[0-9]{4}$' AND is_active = 1");
    if (oldBatch.affectedRows) console.log(`   - ${oldBatch.affectedRows} soal batch lama dinonaktifkan (diganti batch terverifikasi)`);

    const [mandiri] = await pool.query("SELECT id FROM exams WHERE kind = 'tryout' LIMIT 1");
    if (mandiri.length === 0) {
      await pool.query(
        `INSERT INTO exams (title, description, kind, sections, status, max_attempts, max_violations, result_mode, created_at)
         VALUES (?, ?, 'tryout', ?, 'published', 0, 1, 'full', ?)`,
        ['Try Out Mandiri UTBK', 'Simulasi UTBK 7 subtes. Soal dan pilihan jawaban diacak berbeda untuk setiap peserta. Bisa diulang kapan saja.',
          JSON.stringify(MANDIRI_SECTIONS), Date.now()]
      );
      console.log('   + Try Out Mandiri UTBK dibuat');
    }

    // Try Out Mandiri: nol toleransi (meninggalkan layar ujian = langsung dikumpulkan)
    await pool.query("UPDATE exams SET max_violations = 1, shuffle_questions = 1, shuffle_options = 1 WHERE kind = 'tryout'");
    await pool.query(
      "UPDATE exams SET description = ? WHERE kind = 'tryout' AND (description LIKE '%160 soal%' OR description IS NULL)",
      ['Simulasi UTBK 7 subtes. Soal dan pilihan jawaban diacak berbeda untuk setiap peserta. Bisa diulang kapan saja.']
    );

    // Admin pertama
    const [admins] = await pool.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    if (admins.length === 0) {
      const email = process.env.ADMIN_EMAIL || 'admin@adanando.com';
      const password = process.env.ADMIN_PASSWORD || randomPassword();
      await pool.query(
        `INSERT INTO users (name, email, password, role, must_change_password, created_ms)
         VALUES (?, ?, ?, 'admin', 1, ?)
         ON DUPLICATE KEY UPDATE role = 'admin', password = VALUES(password), must_change_password = 1`,
        ['Administrator', email, await bcrypt.hash(password, 10), Date.now()]
      );
      console.log('\n   ╔══════════════════════════════════════════════╗');
      console.log('   ║  AKUN ADMIN DIBUAT (catat, hanya tampil sekali) ║');
      console.log(`   ║  Email   : ${email}`);
      console.log(`   ║  Password: ${password}`);
      console.log('   ╚══════════════════════════════════════════════╝\n');
    }

    // Peringatan akun bawaan lama yang berpassword lemah
    const weak = [['admin@adanando.com', 'admin123'], ['siswa@adanando.com', 'siswa123']];
    for (const [email, pass] of weak) {
      const [rows] = await pool.query('SELECT id, password FROM users WHERE email = ?', [email]);
      if (rows[0] && (await bcrypt.compare(pass, rows[0].password))) {
        await pool.query('UPDATE users SET must_change_password = 1 WHERE id = ?', [rows[0].id]);
        console.log(`⚠️  ${email} masih memakai password bawaan "${pass}". Akun ini WAJIB ganti password saat login berikutnya.`);
      }
    }

    if (demo) {
      const accounts = [
        ['Guru Demo', 'guru@adanando.com', 'Guru12345', 'guru'],
        ['Siswa Demo', 'siswa@adanando.com', 'Siswa12345', 'siswa'],
      ];
      for (const [name, email, pass, r] of accounts) {
        await pool.query(
          `INSERT INTO users (name, email, password, role, created_ms) VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE password = VALUES(password), role = VALUES(role),
             must_change_password = 0, failed_logins = 0, locked_until = NULL`,
          [name, email, await bcrypt.hash(pass, 10), r, Date.now()]
        );
        console.log(`   + akun demo ${r}: ${email} / ${pass}`);
      }
    }

    console.log('✅ Migrasi selesai.');
  } catch (err) {
    console.error('❌ Migrasi gagal:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
