// src/modules/exports/exports.routes.js  ->  /api/v1/admin/exports   (KHUSUS ADMIN)
// Arsip berkas Excel berisi bank soal + kunci jawaban + hasil. Berkas disimpan di folder
// backend/storage/exports (DI LUAR folder publik) dan hanya bisa diunduh lewat API ini oleh admin.
// Setiap pembuatan dan unduhan tercatat di Log Aktivitas.
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const { pool } = require('../../config/database');
const { HttpError, wrap, toInt, str, parseJson } = require('../../utils/http');
const { audit } = require('../../utils/audit');
const { requireRole } = require('../../middlewares/auth');
const { parseExam } = require('../exams/exams.shared');

const router = express.Router();
router.use(requireRole('admin'));

const STORAGE = path.join(__dirname, '..', '..', '..', 'storage', 'exports');
const L = ['A', 'B', 'C', 'D', 'E', 'F'];

const header = (ws) => {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  row.alignment = { vertical: 'middle', wrapText: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
};

const optionImages = (q, n) => { const a = parseJson(q.option_images, []); return Array.from({ length: n }, (_, i) => a[i] || ''); };

function questionRows(rows, subNames) {
  return rows.map((q, idx) => {
    const opts = parseJson(q.options, []);
    const imgs = optionImages(q, opts.length);
    const obj = {
      no: idx + 1, id: q.id, kode: q.code || '', mapel: subNames.get(q.subtest_id) || q.subtest_id, pemakaian: q.usage_type,
      soal: q.text, wacana: q.passage || '', gambar: q.image_url || '',
      kunci: L[q.correct_index], kunciTeks: opts[q.correct_index] || (imgs[q.correct_index] ? '(gambar)' : ''), pembahasan: q.explanation || '',
    };
    L.slice(0, 5).forEach((x, i) => { obj[`o${i}`] = opts[i] || ''; obj[`g${i}`] = imgs[i] || ''; });
    return obj;
  });
}

const QUESTION_COLUMNS = [
  { header: 'No', key: 'no', width: 6 }, { header: 'ID', key: 'id', width: 8 }, { header: 'Kode', key: 'kode', width: 10 }, { header: 'Mapel', key: 'mapel', width: 26 },
  { header: 'Pemakaian', key: 'pemakaian', width: 11 }, { header: 'Soal', key: 'soal', width: 60 }, { header: 'Wacana', key: 'wacana', width: 40 }, { header: 'Gambar soal', key: 'gambar', width: 22 },
  ...L.slice(0, 5).flatMap((x, i) => [{ header: `Pilihan ${x}`, key: `o${i}`, width: 24 }, { header: `Gambar ${x}`, key: `g${i}`, width: 16 }]),
  { header: 'KUNCI', key: 'kunci', width: 8 }, { header: 'Jawaban benar (teks)', key: 'kunciTeks', width: 28 }, { header: 'Pembahasan', key: 'pembahasan', width: 50 },
];

function addQuestionSheet(wb, name, rows, subNames) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.columns = QUESTION_COLUMNS;
  questionRows(rows, subNames).forEach((r) => ws.addRow(r));
  header(ws);
  ws.eachRow((row, n) => { if (n > 1) row.alignment = { vertical: 'top', wrapText: true }; });
  ws.getColumn('kunci').font = { bold: true, color: { argb: 'FFDC2626' } };
  return ws;
}

function addKeySheet(wb, sections) {
  const ws = wb.addWorksheet('Kunci Jawaban');
  ws.columns = [{ header: 'Bagian / Mapel', key: 'sec', width: 30 }, { header: 'No', key: 'no', width: 6 }, { header: 'ID soal', key: 'id', width: 9 }, { header: 'Kunci', key: 'k', width: 8 }];
  sections.forEach(({ title, rows }) => rows.forEach((q, i) => ws.addRow({ sec: title, no: i + 1, id: q.id, k: L[q.correct_index] })));
  header(ws);
  ws.getColumn('k').font = { bold: true };
  return ws;
}

async function subjectNames() {
  const [subs] = await pool.query('SELECT id, name FROM subtests');
  return new Map(subs.map((s) => [s.id, s.name]));
}

async function buildBank({ subtestId, usage }) {
  const where = ['is_active = 1']; const args = [];
  if (subtestId) { where.push('subtest_id = ?'); args.push(subtestId); }
  if (['ujian', 'latihan', 'semua'].includes(usage)) { where.push('usage_type = ?'); args.push(usage); }
  const [rows] = await pool.query(`SELECT * FROM questions WHERE ${where.join(' AND ')} ORDER BY subtest_id, id`, args);
  const names = await subjectNames();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AdaNando'; wb.created = new Date();
  const sum = wb.addWorksheet('Ringkasan');
  sum.addRow(['BANK SOAL + KUNCI JAWABAN — RAHASIA (khusus admin)']).font = { bold: true, size: 13 };
  sum.addRow([`Dibuat: ${new Date().toLocaleString('id-ID')}`]);
  sum.addRow([`Total soal: ${rows.length}`]); sum.addRow([]);
  sum.addRow(['Mapel', 'Jumlah soal']).font = { bold: true };
  const per = new Map(); rows.forEach((q) => per.set(q.subtest_id, (per.get(q.subtest_id) || 0) + 1));
  [...per.entries()].forEach(([id, n]) => sum.addRow([names.get(id) || id, n]));
  sum.getColumn(1).width = 40;
  addQuestionSheet(wb, 'Bank Soal', rows, names);
  const groups = [...per.keys()].map((id) => ({ title: names.get(id) || id, rows: rows.filter((q) => q.subtest_id === id) }));
  addKeySheet(wb, groups);
  return { wb, count: rows.length };
}

async function buildExam(examId) {
  const [er] = await pool.query('SELECT * FROM exams WHERE id = ?', [toInt(examId, 0)]);
  if (!er.length) throw new HttpError('Ujian tidak ditemukan.', 404);
  const exam = parseExam(er[0]);
  const names = await subjectNames();
  const wb = new ExcelJS.Workbook(); wb.creator = 'AdaNando'; wb.created = new Date();
  const info = wb.addWorksheet('Ringkasan');
  info.addRow([`NASKAH + KUNCI + HASIL — ${exam.title} (RAHASIA, khusus admin)`]).font = { bold: true, size: 13 };
  info.addRow([`Dibuat: ${new Date().toLocaleString('id-ID')}`]);
  info.addRow([`Pengacakan soal: ${exam.shuffleQuestions ? 'ya' : 'tidak'} · pilihan: ${exam.shuffleOptions ? 'ya' : 'tidak'} · batas pelanggaran: ${exam.maxViolations}`]);
  info.getColumn(1).width = 100;
  const keySections = []; let total = 0;
  for (let i = 0; i < exam.sections.length; i++) {
    const sec = exam.sections[i];
    let rows;
    if (sec.questionIds && sec.questionIds.length) [rows] = await pool.query('SELECT * FROM questions WHERE id IN (?) ORDER BY FIELD(id, ?)', [sec.questionIds, sec.questionIds]);
    else [rows] = await pool.query("SELECT * FROM questions WHERE subtest_id = ? AND is_active = 1 AND usage_type IN ('ujian','semua') ORDER BY id", [sec.subtestId]);
    const mode = sec.questionIds && sec.questionIds.length ? 'soal tetap' : `kumpulan soal (${sec.questions} diambil acak per siswa)`;
    info.addRow([`Bagian ${i + 1}: ${sec.name} — ${Math.round(sec.seconds / 60)} menit — ${mode} — ${rows.length} butir`]);
    addQuestionSheet(wb, `Bagian ${i + 1} ${sec.name}`, rows, names);
    keySections.push({ title: `Bagian ${i + 1} ${sec.name}`, rows });
    total += rows.length;
  }
  addKeySheet(wb, keySections);
  const results = await require('../exams/exams.routes').buildResults(exam);
  const hs = wb.addWorksheet('Hasil Siswa');
  hs.columns = ['Peringkat', 'Nama', 'NIS', 'Kelas', 'Benar', 'Salah', 'Kosong', 'Poin', 'Nilai', 'Pelanggaran', 'Status'].map((h, k) => ({ header: h, key: String(k), width: k === 1 ? 30 : 12 }));
  results.forEach((r) => hs.addRow([r.rank, r.name, r.nis || '', r.className || '', r.correct, r.wrong, r.blank, r.points, r.score, r.violations, r.endReason || r.status]));
  header(hs);
  return { wb, count: total, title: exam.title };
}

router.get('/', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT f.*, u.name AS author FROM export_files f LEFT JOIN users u ON u.id = f.created_by ORDER BY f.id DESC LIMIT 200');
  res.json({ items: rows.map((r) => ({ id: r.id, title: r.title, kind: r.kind, filename: r.filename, size: r.size_bytes, author: r.author, createdAt: Number(r.created_at) })) });
}));

router.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const kind = b.kind === 'exam' ? 'exam' : 'bank';
  let built; let title; let base;
  if (kind === 'exam') {
    built = await buildExam(b.examId); title = `Naskah + kunci + hasil: ${built.title}`; base = `ujian-${toInt(b.examId, 0)}`;
  } else {
    built = await buildBank({ subtestId: str(b.subtestId, 20), usage: b.usage });
    title = `Bank soal + kunci${b.subtestId ? ` (${str(b.subtestId, 20)})` : ' (semua mapel)'}`; base = `bank-soal${b.subtestId ? '-' + str(b.subtestId, 20).replace(/[^a-z0-9_-]/gi, '') : ''}`;
  }
  const buf = Buffer.from(await built.wb.xlsx.writeBuffer());
  const fileId = crypto.randomBytes(16).toString('hex'); // nama di disk acak: tidak bisa ditebak
  await fs.promises.mkdir(STORAGE, { recursive: true });
  await fs.promises.writeFile(path.join(STORAGE, `${fileId}.xlsx`), buf, { flag: 'wx' });
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${base}-${stamp}.xlsx`;
  const [r] = await pool.query(
    'INSERT INTO export_files (file_id, title, kind, filename, size_bytes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [fileId, title.slice(0, 200), kind, filename, buf.length, req.user.id, Date.now()]
  );
  await audit(req, 'export_create', String(r.insertId), `${title} (${built.count} soal)`);
  res.status(201).json({ id: r.insertId, title, filename, size: buf.length, questions: built.count });
}));

router.get('/:id/download', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM export_files WHERE id = ?', [toInt(req.params.id, 0)]);
  if (!rows.length || !/^[0-9a-f]{32}$/.test(rows[0].file_id)) throw new HttpError('Berkas tidak ditemukan.', 404);
  const file = path.join(STORAGE, `${rows[0].file_id}.xlsx`);
  if (!fs.existsSync(file)) throw new HttpError('Berkas sudah tidak ada di server.', 404);
  await audit(req, 'export_download', String(rows[0].id), rows[0].title);
  res.setHeader('Cache-Control', 'no-store');
  res.download(file, rows[0].filename);
}));

router.delete('/:id', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM export_files WHERE id = ?', [toInt(req.params.id, 0)]);
  if (!rows.length) throw new HttpError('Berkas tidak ditemukan.', 404);
  try { await fs.promises.unlink(path.join(STORAGE, `${rows[0].file_id}.xlsx`)); } catch (_) { /* sudah hilang */ }
  await pool.query('DELETE FROM export_files WHERE id = ?', [rows[0].id]);
  await audit(req, 'export_delete', String(rows[0].id), rows[0].title);
  res.json({ message: 'Terhapus.' });
}));

module.exports = router;
