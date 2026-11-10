// src/config/schemaCheck.js
// Memeriksa saat server menyala: apakah database sudah dimigrasi ke skema v3?
// Bila belum, server memberi petunjuk jelas (bukan error 500 misterius saat siswa memakai aplikasi).
const { pool } = require('./database');

// tabel -> kolom penanda skema v3
const REQUIRED = {
  users: ['is_active', 'session_id', 'must_change_password', 'nis', 'logout_at'],
  subtests: ['is_utbk'],
  questions: ['usage_type', 'passage', 'correct_index', 'image_url', 'option_images'],
  exams: ['sections', 'result_mode'],
  exam_attempts: ['plan', 'answers'],
  classes: ['created_at'],
  practice_results: ['subtest_id'],
  announcements: ['title', 'expires_at'],
  export_files: ['file_id', 'kind'],
};

async function checkSchema() {
  const dbName = process.env.DB_NAME || 'db_utbk';
  const problems = [];
  try {
    const [rows] = await pool.query(
      'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?', [dbName]
    );
    const have = new Map();
    rows.forEach((r) => {
      if (!have.has(r.t)) have.set(r.t, new Set());
      have.get(r.t).add(r.c);
    });
    for (const [table, cols] of Object.entries(REQUIRED)) {
      if (!have.has(table)) { problems.push(`tabel "${table}" belum ada`); continue; }
      const missing = cols.filter((c) => !have.get(table).has(c));
      if (missing.length) problems.push(`tabel "${table}" masih versi lama (kolom ${missing.join(', ')} belum ada)`);
    }
  } catch (err) {
    console.error('⚠️ Tidak bisa memeriksa skema database:', err.message);
    return true;
  }

  if (problems.length) {
    console.error('\n❌ DATABASE BELUM DIMIGRASI KE VERSI 3. Fitur ujian/latihan akan error sampai ini dibereskan:');
    problems.forEach((p) => console.error('   - ' + p));
    console.error('   ➜ Jalankan di folder backend:  npm run migrate:demo   (lalu server restart otomatis)\n');
    return false;
  }
  console.log('✅ Skema database v3 lengkap');
  return true;
}

module.exports = { checkSchema };
