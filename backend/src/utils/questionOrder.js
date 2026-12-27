// Urutan resmi Bank Soal: per mapel mengikuti susunan UTBK, lalu mapel buatan sendiri, lalu urutan dimasukkan.
// Nomor soal dihitung dari urutan ini, jadi soal PU baru otomatis menggeser nomor mapel sesudahnya.
const { pool } = require('../config/database');

const SUBJECTS = "'pu','ppu','pbm','pk','lip','lbe','pm'";
const subjectOrder = (col) => `FIELD(${col},${SUBJECTS}) = 0, FIELD(${col},${SUBJECTS}), ${col}`;
const questionOrder = (p = '') => `${subjectOrder(p + 'subtest_id')}, ${p}id`;

/** id soal aktif -> nomor urut (1, 2, 3, ...). */
async function questionNumbers() {
  const [rows] = await pool.query(`SELECT id FROM questions WHERE is_active = 1 ORDER BY ${questionOrder()}`);
  return new Map(rows.map((r, i) => [r.id, i + 1]));
}

module.exports = { subjectOrder, questionOrder, questionNumbers };
