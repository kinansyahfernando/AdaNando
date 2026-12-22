// src/config/removeLbi.js
// Pembersihan satu kali: subtes LBI (Literasi Bahasa Indonesia) diganti Literasi Ilmu Pengetahuan (LIP).
// Aman dijalankan berulang: bila tidak ada sisa LBI, tidak melakukan apa pun.
// Menghapus PERMANEN soal LBI dan riwayat nilai LBI.
const fs = require('fs');
const path = require('path');
const { pool } = require('./database');

const MAX_SECTIONS = 12;

async function hasLbi(conn) {
  const [a] = await conn.query("SELECT 1 FROM subtests WHERE id = 'lbi' LIMIT 1");
  if (a.length) return true;
  const [b] = await conn.query("SELECT 1 FROM questions WHERE subtest_id = 'lbi' LIMIT 1");
  if (b.length) return true;
  const [c] = await conn.query("SELECT 1 FROM exams WHERE sections LIKE '%\"lbi\"%' LIMIT 1");
  return c.length > 0;
}

async function removeLbi(log = console.log) {
  const conn = await pool.getConnection();
  try {
    if (!(await hasLbi(conn))) return false;
    log('🧹 Membersihkan sisa LBI dan menggantinya dengan Literasi Ilmu Pengetahuan (LIP)...');
    await conn.beginTransaction();

    await conn.query(
      "INSERT INTO subtests (id, code, name, is_utbk) VALUES ('lip', 'LIP', 'Literasi Ilmu Pengetahuan', 1) " +
      "ON DUPLICATE KEY UPDATE code = 'LIP', name = 'Literasi Ilmu Pengetahuan', is_utbk = 1"
    );

    // Riwayat ujian: kosongkan bagian LBI (nilai subtes lain tidak berubah)
    for (let i = 0; i < MAX_SECTIONS; i++) {
      const cond = `JSON_UNQUOTE(JSON_EXTRACT(e.sections, '$[${i}].subtestId')) = 'lbi'`;
      await conn.query(
        `UPDATE exam_attempts a JOIN exams e ON e.id = a.exam_id
            SET a.total_questions = a.total_questions - COALESCE(JSON_LENGTH(a.plan, '$.sections[${i}].items'), 0)
          WHERE ${cond}`
      );
      await conn.query(
        `UPDATE exam_attempts a JOIN exams e ON e.id = a.exam_id
            SET a.plan = JSON_SET(a.plan, '$.sections[${i}].items', JSON_ARRAY()) WHERE ${cond}`
      );
    }
    await conn.query("DELETE FROM attempt_sections WHERE subtest_id = 'lbi'");
    await conn.query("DELETE FROM practice_results WHERE subtest_id = 'lbi'");
    await conn.query("DELETE p FROM room_players p JOIN rooms r ON r.id = p.room_id WHERE r.subtest_id = 'lbi'");
    await conn.query("DELETE FROM rooms WHERE subtest_id = 'lbi'");

    // Susunan ujian: bagian LBI menjadi LIP
    for (let i = 0; i < MAX_SECTIONS; i++) {
      await conn.query(
        `UPDATE exams SET sections = JSON_REMOVE(JSON_SET(sections, '$[${i}].subtestId', 'lip', '$[${i}].name', 'Literasi Ilmu Pengetahuan'), '$[${i}].questionIds')
          WHERE JSON_UNQUOTE(JSON_EXTRACT(sections, '$[${i}].subtestId')) = 'lbi'`
      );
    }

    const [del] = await conn.query("DELETE FROM questions WHERE subtest_id = 'lbi'");
    await conn.query("DELETE FROM subtests WHERE id = 'lbi'");

    // Pastikan bank soal LIP terisi
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM questions WHERE subtest_id = 'lip'");
    let added = 0;
    if (n === 0) {
      const bank = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'lip-questions.json'), 'utf8'));
      for (const q of bank) {
        const [r] = await conn.query(
          `INSERT IGNORE INTO questions (code, subtest_id, passage, text, options, correct_index, explanation, difficulty, usage_type, created_at)
           VALUES (?, 'lip', ?, ?, ?, ?, ?, ?, 'semua', ?)`,
          [q.code, q.passage || null, q.text, JSON.stringify(q.options), q.correctIndex, q.explanation || null, q.difficulty || 2, Date.now()]
        );
        added += r.affectedRows;
      }
    }
    await conn.commit();
    log(`✅ LBI dihapus (${del.affectedRows} soal)${added ? `, ${added} soal LIP ditambahkan` : ''}.`);
    return true;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* abaikan */ }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { removeLbi };
