// src/modules/questions/questions.routes.js  ->  /api/v1/admin/questions  (bank soal, dengan gambar)
//
//  POST /                  soal (JSON; gambar berupa URL hasil unggah sebelumnya)
//  POST /multipart         soal + gambar dalam SATU permintaan (multipart/form-data)  <- dipakai Flutter & panel
//  PUT  /:id/multipart     ubah soal + ganti / hapus gambar
//  POST /import            impor massal (JSON)
//  POST /import-excel      impor massal: Excel (.xlsx) + ZIP gambar (opsional)
//  GET  /template.xlsx     templat Excel untuk impor
const express = require('express');
const path = require('path');
const multer = require('multer');
const ExcelJS = require('exceljs');
const AdmZip = require('adm-zip');
const { pool, withTransaction } = require('../../config/database');
const { HttpError, wrap, toInt, clampInt, str, parseJson } = require('../../utils/http');
const { audit } = require('../../utils/audit');
const { requireRole } = require('../../middlewares/auth');
const { saveImage, removeImage, isOwnUrl, sniffImage, MAX_IMAGE_BYTES } = require('../../utils/uploads');

const router = express.Router();
router.use(requireRole('admin', 'guru'));

const USAGES = ['latihan', 'ujian', 'semua'];
const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** option_images (JSON di DB) -> array sepanjang jumlah pilihan: URL atau null. */
const imagesOf = (q, n) => {
  const arr = parseJson(q.option_images, []);
  return Array.from({ length: n }, (_, i) => (isOwnUrl(arr[i]) ? arr[i] : null));
};

const out = (q) => {
  const options = parseJson(q.options, []);
  return {
    id: q.id, code: q.code, subtestId: q.subtest_id, passage: q.passage, text: q.text,
    imageUrl: q.image_url || null, options, optionImages: imagesOf(q, options.length),
    correctIndex: q.correct_index, explanation: q.explanation,
    difficulty: q.difficulty, usage: q.usage_type, isActive: !!q.is_active, createdBy: q.created_by,
  };
};

/** Validasi + rapikan. Gambar sudah berupa URL milik server (hasil saveImage). */
async function validate(body, { imageUrl = null, optionImages = [] } = {}) {
  const b = body || {};
  const text = str(b.text, 5000);
  if (!text) throw new HttpError('Teks soal wajib diisi.');
  if (!Array.isArray(b.options)) throw new HttpError('Pilihan jawaban wajib diisi.');
  const options = b.options.map((o) => str(o, 600));
  if (options.length < 2 || options.length > 6) throw new HttpError('Jumlah pilihan harus 2 sampai 6.');

  const images = options.map((_, i) => (isOwnUrl(optionImages[i]) ? optionImages[i] : null));
  options.forEach((o, i) => {
    if (!o && !images[i]) throw new HttpError(`Pilihan ${LABELS[i]} kosong: isi teks atau unggah gambar.`);
  });
  const texts = options.filter(Boolean);
  if (new Set(texts).size !== texts.length) throw new HttpError('Ada pilihan jawaban yang kembar.');

  const correctIndex = toInt(b.correctIndex, -1);
  if (correctIndex < 0 || correctIndex >= options.length) throw new HttpError('Kunci jawaban tidak valid.');
  const subtestId = str(b.subtestId, 20);
  const [s] = await pool.query('SELECT id FROM subtests WHERE id = ?', [subtestId]);
  if (!s.length) throw new HttpError('Mapel / subtes tidak ditemukan.');

  return {
    subtestId, text, options, correctIndex,
    usage: USAGES.includes(b.usage) ? b.usage : 'semua',
    passage: str(b.passage, 8000) || null,
    explanation: str(b.explanation, 5000) || null,
    difficulty: clampInt(b.difficulty, 1, 3, 2),
    imageUrl: isOwnUrl(imageUrl) ? imageUrl : null,
    optionImages: images,
  };
}

const hasAnyImage = (v) => v.optionImages.some(Boolean);

/** Guru hanya boleh mengubah / menghapus soal buatannya sendiri; admin boleh semuanya. */
const assertOwner = (req, row) => {
  if (req.user.role === 'admin') return;
  if (row.created_by == null || row.created_by !== req.user.id) {
    throw new HttpError('Soal ini dibuat guru lain / bawaan sistem. Hanya pembuatnya atau admin yang boleh mengubah.', 403);
  }
};

/** Soal dengan teks yang sama persis di mapel yang sama (cegah soal ganda tak sengaja). */
async function assertNotDuplicate(v, { allow = false, ignoreId = 0 } = {}) {
  if (allow) return;
  const [d] = await pool.query('SELECT id FROM questions WHERE subtest_id = ? AND is_active = 1 AND text = ? AND id <> ? LIMIT 1', [v.subtestId, v.text, ignoreId]);
  if (d.length) throw new HttpError(`Soal yang sama sudah ada (#${d[0].id}).`, 409, { code: 'DUPLICATE', duplicateId: d[0].id });
}

async function insertQuestion(conn, v, userId) {
  const [r] = await conn.query(
    `INSERT INTO questions (subtest_id, passage, text, image_url, options, option_images, correct_index, explanation, difficulty, usage_type, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [v.subtestId, v.passage, v.text, v.imageUrl, JSON.stringify(v.options), hasAnyImage(v) ? JSON.stringify(v.optionImages) : null,
      v.correctIndex, v.explanation, v.difficulty, v.usage, userId, Date.now()]
  );
  return r.insertId;
}

// ------------------------------------------------------------------ unggahan (multipart)

const memory = multer.memoryStorage();
const imageFields = multer({ storage: memory, limits: { fileSize: MAX_IMAGE_BYTES, files: 7, fields: 40 } }).fields([
  { name: 'questionImage', maxCount: 1 },
  ...LABELS.map((_, i) => ({ name: `optionImage${i}`, maxCount: 1 })),
]);
const importFields = multer({ storage: memory, limits: { fileSize: 60 * 1024 * 1024, files: 2 } }).fields([
  { name: 'excel', maxCount: 1 }, { name: 'images', maxCount: 1 },
]);

const parseData = (req) => {
  try {
    const data = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body.data;
    if (!data || typeof data !== 'object') throw new Error('kosong');
    return data;
  } catch (_) {
    throw new HttpError('Bagian "data" (JSON soal) tidak valid.');
  }
};

/** Simpan semua file gambar yang dikirim. Daftar URL baru dicatat di `saved` untuk dibersihkan bila gagal. */
async function storeUploads(req, saved) {
  const files = req.files || {};
  const result = { question: null, options: {} };
  const one = async (f) => { const url = await saveImage(f.buffer); saved.push(url); return url; };
  if (files.questionImage && files.questionImage[0]) result.question = await one(files.questionImage[0]);
  for (let i = 0; i < LABELS.length; i++) {
    const f = files[`optionImage${i}`];
    if (f && f[0]) result.options[i] = await one(f[0]);
  }
  return result;
}

router.post('/multipart', imageFields, wrap(async (req, res) => {
  const saved = [];
  try {
    const data = parseData(req);
    const up = await storeUploads(req, saved);
    const n = Array.isArray(data.options) ? data.options.length : 0;
    const optionImages = Array.from({ length: n }, (_, i) => up.options[i] || null);
    const v = await validate(data, { imageUrl: up.question, optionImages });
    await assertNotDuplicate(v, { allow: data.allowDuplicate === true });
    const id = await withTransaction((conn) => insertQuestion(conn, v, req.user.id));
    await audit(req, 'question_create', String(id), `${v.subtestId}${saved.length ? `, ${saved.length} gambar` : ''}`);
    res.status(201).json({ id, imageUrl: v.imageUrl, optionImages: v.optionImages });
  } catch (err) {
    await Promise.all(saved.map(removeImage)); // gagal -> tidak ada file yatim
    throw err;
  }
}));

router.put('/:id/multipart', imageFields, wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const saved = [];
  const toDelete = [];
  try {
    const [rows] = await pool.query('SELECT * FROM questions WHERE id = ? AND is_active = 1', [id]);
    if (!rows.length) throw new HttpError('Soal tidak ditemukan.', 404);
    const old = rows[0];
    assertOwner(req, old);
    const oldImages = imagesOf(old, parseJson(old.options, []).length);

    const data = parseData(req);
    const up = await storeUploads(req, saved);
    const removeOpt = new Set(Array.isArray(data.removeOptionImages) ? data.removeOptionImages.map(Number) : []);
    const n = Array.isArray(data.options) ? data.options.length : 0;

    let imageUrl = old.image_url || null;
    if (up.question) { if (imageUrl) toDelete.push(imageUrl); imageUrl = up.question; }
    else if (data.removeQuestionImage && imageUrl) { toDelete.push(imageUrl); imageUrl = null; }

    const optionImages = Array.from({ length: n }, (_, i) => {
      const prev = oldImages[i] || null;
      if (up.options[i]) { if (prev) toDelete.push(prev); return up.options[i]; }
      if (removeOpt.has(i)) { if (prev) toDelete.push(prev); return null; }
      return prev;
    });
    // gambar milik pilihan yang dibuang (jumlah pilihan berkurang)
    oldImages.slice(n).forEach((u) => { if (u) toDelete.push(u); });

    const v = await validate(data, { imageUrl, optionImages });
    await withTransaction((conn) => conn.query(
      `UPDATE questions SET subtest_id = ?, passage = ?, text = ?, image_url = ?, options = ?, option_images = ?, correct_index = ?,
              explanation = ?, difficulty = ?, usage_type = ?, updated_at = ? WHERE id = ?`,
      [v.subtestId, v.passage, v.text, v.imageUrl, JSON.stringify(v.options), hasAnyImage(v) ? JSON.stringify(v.optionImages) : null,
        v.correctIndex, v.explanation, v.difficulty, v.usage, Date.now(), id]
    ));
    await Promise.all(toDelete.map(removeImage)); // file lama dihapus setelah database berhasil
    await audit(req, 'question_update', String(id));
    res.json({ message: 'Tersimpan.', imageUrl: v.imageUrl, optionImages: v.optionImages });
  } catch (err) {
    await Promise.all(saved.map(removeImage));
    throw err;
  }
}));

// ------------------------------------------------------------------ impor Excel + ZIP gambar

const HEADER_ALIASES = {
  mapel: ['mapel', 'subtes', 'subtest'], soal: ['soal', 'pertanyaan'], kunci: ['kunci', 'jawaban'],
  pembahasan: ['pembahasan', 'penjelasan'], wacana: ['wacana', 'bacaan'], pemakaian: ['pemakaian', 'status'],
  gambar_soal: ['gambar_soal', 'gambar soal', 'gambar'],
  ...Object.fromEntries(LABELS.flatMap((L) => [[L.toLowerCase(), [L.toLowerCase()]], [`gambar_${L.toLowerCase()}`, [`gambar_${L.toLowerCase()}`, `gambar ${L.toLowerCase()}`]]])),
};

function indexHeaders(row) {
  const map = {};
  row.eachCell({ includeEmpty: false }, (cell, col) => {
    const name = String(cell.text || '').trim().toLowerCase();
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) if (aliases.includes(name) && !map[key]) map[key] = col;
  });
  return map;
}

/** Baca ZIP ke peta  nama-file-huruf-kecil -> entry. TIDAK diekstrak ke disk: tidak ada risiko zip-slip. */
function openZip(buffer) {
  let zip;
  try { zip = new AdmZip(buffer); } catch (_) { throw new HttpError('Berkas ZIP rusak / bukan ZIP.'); }
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (entries.length > 3000) throw new HttpError('ZIP berisi terlalu banyak berkas (maks. 3000).');
  const total = entries.reduce((n, e) => n + e.header.size, 0);
  if (total > 300 * 1024 * 1024) throw new HttpError('Isi ZIP terlalu besar setelah diekstrak (maks. 300 MB).');
  const map = new Map();
  for (const e of entries) {
    const base = path.basename(e.entryName.replace(/\\/g, '/')).toLowerCase();
    if (!base || base.startsWith('.') || e.entryName.startsWith('__MACOSX')) continue;
    if (!/\.(png|jpe?g|gif|webp)$/.test(base)) continue;
    if (!map.has(base)) map.set(base, e);
  }
  return map;
}

router.post('/import-excel', importFields, wrap(async (req, res) => {
  const excelFile = req.files && req.files.excel && req.files.excel[0];
  if (!excelFile) throw new HttpError('Berkas Excel (.xlsx) wajib diunggah (field "excel").');
  if (excelFile.size > 5 * 1024 * 1024) throw new HttpError('Berkas Excel terlalu besar (maks. 5 MB).');
  if (excelFile.buffer.slice(0, 2).toString('latin1') !== 'PK') throw new HttpError('Berkas harus berformat .xlsx (bukan .xls / CSV).');

  const zipFile = req.files.images && req.files.images[0];
  const zipMap = zipFile ? openZip(zipFile.buffer) : new Map();

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(excelFile.buffer); } catch (_) { throw new HttpError('Berkas Excel tidak bisa dibaca.'); }
  const ws = wb.worksheets[0];
  if (!ws) throw new HttpError('Excel tidak memiliki lembar kerja.');
  const col = indexHeaders(ws.getRow(1));
  if (!col.soal || !col.mapel) throw new HttpError('Baris pertama harus berisi header minimal: mapel, soal, a, b, kunci.');

  const cache = new Map(); // nama file -> URL (satu gambar yang dipakai banyak soal disimpan sekali)
  const saved = [];
  const resolveImage = async (name) => {
    if (!name) return null;
    const key = path.basename(String(name).replace(/\\/g, '/')).toLowerCase();
    if (cache.has(key)) return cache.get(key);
    const entry = zipMap.get(key);
    if (!entry) throw new Error(zipFile ? `gambar "${name}" tidak ada di dalam ZIP` : `gambar "${name}" disebut di Excel tapi ZIP tidak diunggah`);
    if (entry.header.size > MAX_IMAGE_BYTES) throw new Error(`gambar "${name}" lebih dari 3 MB`);
    const buf = entry.getData();
    if (!sniffImage(buf)) throw new Error(`"${name}" bukan gambar yang valid`);
    const url = await saveImage(buf);
    cache.set(key, url); saved.push(url);
    return url;
  };

  const cell = (row, key) => (col[key] ? String(row.getCell(col[key]).text || '').trim() : '');
  let created = 0;
  const errors = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;
    try {
      const options = []; const optionImages = [];
      for (const L of LABELS.map((x) => x.toLowerCase())) {
        const t = cell(row, L); const g = cell(row, `gambar_${L}`);
        if (!t && !g) continue; // pilihan tidak dipakai
        options.push(t); optionImages.push(await resolveImage(g));
      }
      const keyLetter = cell(row, 'kunci').toUpperCase();
      const v = await validate({
        subtestId: cell(row, 'mapel').toLowerCase(), text: cell(row, 'soal'), options, correctIndex: LABELS.indexOf(keyLetter),
        explanation: cell(row, 'pembahasan'), passage: cell(row, 'wacana'), usage: cell(row, 'pemakaian').toLowerCase() || 'ujian',
      }, { imageUrl: await resolveImage(cell(row, 'gambar_soal')), optionImages });
      await assertNotDuplicate(v);
      await withTransaction((conn) => insertQuestion(conn, v, req.user.id));
      created++;
    } catch (err) {
      errors.push({ row: r, message: err.message });
    }
  }
  await audit(req, 'question_import_excel', `${created} soal`, `${errors.length} gagal, ${saved.length} gambar`);
  res.json({ created, errors, images: saved.length });
}));

router.get('/template.xlsx', wrap(async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Soal');
  ws.columns = [
    { header: 'mapel', key: 'mapel', width: 10 }, { header: 'soal', key: 'soal', width: 48 }, { header: 'gambar_soal', key: 'gs', width: 16 },
    ...LABELS.slice(0, 5).flatMap((L) => [{ header: L.toLowerCase(), key: L, width: 18 }, { header: `gambar_${L.toLowerCase()}`, key: `g${L}`, width: 14 }]),
    { header: 'kunci', key: 'kunci', width: 8 }, { header: 'pembahasan', key: 'p', width: 36 }, { header: 'wacana', key: 'w', width: 30 }, { header: 'pemakaian', key: 'u', width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({ mapel: 'pu', soal: 'Berapakah 2 + 2 ?', a: '3', b: '4', c: '5', d: '6', e: '7', kunci: 'B', p: 'Dua tambah dua sama dengan empat.', u: 'ujian' });
  ws.addRow({ mapel: 'pu', soal: 'Perhatikan gambar. Bangun apakah ini?', gs: 'segitiga.png', a: 'Lingkaran', b: 'Segitiga', c: 'Persegi', d: 'Trapesium', e: 'Jajargenjang', kunci: 'B', p: 'Memiliki tiga sisi.', u: 'ujian' });
  ws.addRow({ mapel: 'pu', soal: 'Manakah gambar yang merupakan kubus?', ga: 'opsi-a.png', gb: 'opsi-b.png', gc: 'opsi-c.png', gd: 'opsi-d.png', kunci: 'C', u: 'ujian' });
  const help = wb.addWorksheet('Petunjuk');
  [
    'PETUNJUK IMPOR SOAL', '',
    '1. Baris pertama adalah header. Jangan diubah namanya.', '2. mapel = ID mapel (mis. pu, ppu, pbm, pk, lbi, lbe, pm, atau mapel sekolah buatanmu).',
    '3. Isi pilihan a..e (teks) dan/atau gambar_a..gambar_e (NAMA FILE gambar). Pilihan boleh berisi gambar saja.',
    '4. gambar_soal = nama file gambar untuk pertanyaan (opsional).', '5. kunci = huruf jawaban benar (A-E).',
    '6. pemakaian = ujian / latihan / semua. Soal ujian sungguhan sebaiknya "ujian".',
    '7. Semua gambar dimasukkan ke SATU berkas .zip, lalu unggah bersama file Excel ini. Nama file di Excel harus sama persis dengan nama file di dalam ZIP (huruf besar/kecil tidak dibedakan).',
    '8. Format gambar: PNG, JPG, GIF, WEBP. Maksimal 3 MB per gambar.',
  ].forEach((t) => help.addRow([t]));
  help.getColumn(1).width = 110;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-soal.xlsx"');
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}));

// ------------------------------------------------------------------ daftar / baca / JSON

router.get('/', wrap(async (req, res) => {
  const where = ['is_active = 1'];
  const args = [];
  if (req.query.subtestId) { where.push('subtest_id = ?'); args.push(str(req.query.subtestId, 20)); }
  if (USAGES.includes(req.query.usage)) { where.push('usage_type = ?'); args.push(req.query.usage); }
  if (req.query.q) {
    where.push('(text LIKE ? OR passage LIKE ?)');
    const like = `%${str(req.query.q, 80).replace(/[%_]/g, '')}%`;
    args.push(like, like);
  }
  const limit = clampInt(req.query.limit, 1, 500, 30);
  const page = clampInt(req.query.page, 1, 100000, 1);
  const clause = 'WHERE ' + where.join(' AND ');
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM questions ${clause}`, args);
  const [rows] = await pool.query(
    `SELECT * FROM questions ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]
  );
  res.json({ items: rows.map(out), total, page, limit });
}));

router.get('/:id', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM questions WHERE id = ? AND is_active = 1', [toInt(req.params.id, 0)]);
  if (!rows.length) throw new HttpError('Soal tidak ditemukan.', 404);
  res.json(out(rows[0]));
}));

router.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const v = await validate(b, { imageUrl: b.imageUrl, optionImages: Array.isArray(b.optionImages) ? b.optionImages : [] });
  await assertNotDuplicate(v, { allow: b.allowDuplicate === true });
  const id = await withTransaction((conn) => insertQuestion(conn, v, req.user.id));
  await audit(req, 'question_create', String(id), v.subtestId);
  res.status(201).json({ id });
}));

router.put('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [rows] = await pool.query('SELECT * FROM questions WHERE id = ? AND is_active = 1', [id]);
  if (!rows.length) throw new HttpError('Soal tidak ditemukan.', 404);
  const b = req.body || {};
  const old = rows[0];
  assertOwner(req, old);
  // Bila klien tidak mengirim gambar, gambar yang ada dipertahankan
  const imageUrl = b.imageUrl !== undefined ? b.imageUrl : old.image_url;
  const optionImages = Array.isArray(b.optionImages) ? b.optionImages : imagesOf(old, parseJson(old.options, []).length);
  const v = await validate(b, { imageUrl, optionImages });
  await withTransaction((conn) => conn.query(
    `UPDATE questions SET subtest_id = ?, passage = ?, text = ?, image_url = ?, options = ?, option_images = ?, correct_index = ?,
            explanation = ?, difficulty = ?, usage_type = ?, updated_at = ? WHERE id = ?`,
    [v.subtestId, v.passage, v.text, v.imageUrl, JSON.stringify(v.options), hasAnyImage(v) ? JSON.stringify(v.optionImages) : null,
      v.correctIndex, v.explanation, v.difficulty, v.usage, Date.now(), id]
  ));
  await audit(req, 'question_update', String(id));
  res.json({ message: 'Tersimpan.' });
}));

// Soal tidak dihapus permanen supaya riwayat ujian lama tetap bisa dibahas (gambar tetap ada).
router.delete('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [own] = await pool.query('SELECT created_by FROM questions WHERE id = ?', [id]);
  if (!own.length) throw new HttpError('Soal tidak ditemukan.', 404);
  assertOwner(req, own[0]);
  await pool.query('UPDATE questions SET is_active = 0, updated_at = ? WHERE id = ?', [Date.now(), id]);
  await audit(req, 'question_delete', String(id));
  res.json({ message: 'Terhapus.' });
}));

// Impor massal (JSON, tanpa gambar)
router.post('/import', wrap(async (req, res) => {
  const list = Array.isArray(req.body && req.body.questions) ? req.body.questions : [];
  if (!list.length) throw new HttpError('Tidak ada soal untuk diimpor.');
  if (list.length > 500) throw new HttpError('Maksimal 500 soal per impor.');
  let created = 0;
  const errors = [];
  for (let i = 0; i < list.length; i++) {
    try {
      const v = await validate(list[i]);
      await withTransaction((conn) => insertQuestion(conn, v, req.user.id));
      created++;
    } catch (err) {
      errors.push({ row: i + 1, message: err.message });
    }
  }
  await audit(req, 'question_import', `${created} soal`, `${errors.length} gagal`);
  res.json({ created, errors });
}));

module.exports = router;
