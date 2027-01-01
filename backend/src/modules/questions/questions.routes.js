// src/modules/questions/questions.routes.js  ->  /api/v1/admin/questions  (bank soal, dengan gambar)
//
//  POST /                  soal (JSON; gambar berupa URL hasil unggah sebelumnya)
//  POST /multipart         soal + gambar dalam SATU permintaan (multipart/form-data)  <- dipakai Flutter & panel
//  PUT  /:id/multipart     ubah soal + ganti / hapus gambar
//  POST /import            impor massal (JSON)
//  POST /import-excel      impor massal: Excel (.xlsx) + ZIP gambar (opsional)
//  GET  /template.xlsx     templat Excel untuk impor
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const ExcelJS = require('exceljs');
const AdmZip = require('adm-zip');
const { pool, withTransaction } = require('../../config/database');
const { HttpError, wrap, toInt, clampInt, str, parseJson } = require('../../utils/http');
const { audit } = require('../../utils/audit');
const { requireRole } = require('../../middlewares/auth');
const { saveImage, removeImage, isOwnUrl, sniffImage, MAX_IMAGE_BYTES, UPLOAD_ROOT } = require('../../utils/uploads');
const { toCsv } = require('../../utils/csv');
const { questionOrder, questionNumbers } = require('../../utils/questionOrder');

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
async function validate(body, { imageUrl = null, optionImages = [] } = {}, ctx = null) {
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
  if (ctx) {
    if (!ctx.subjects.has(subtestId)) throw new HttpError(`Mapel "${subtestId}" tidak ditemukan.`);
  } else {
    const [s] = await pool.query('SELECT id FROM subtests WHERE id = ?', [subtestId]);
    if (!s.length) throw new HttpError('Mapel / subtes tidak ditemukan.');
  }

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

// ------------------------------------------------------------------ deteksi soal ganda
/** Teks dinormalkan: huruf kecil, tanpa aksen/spasi/tanda baca. "Berapa 25% dari 80?" == "berapa 25 % dari 80". */
const normText = (x) => String(x == null ? '' : x).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Kunci soal = wacana + teks soal + TEKS jawaban yang benar. Urutan pilihan, huruf besar/kecil, spasi, dan tanda baca
 * tidak berpengaruh. Soal berkalimat tanya sama tetapi isinya berbeda (wacana / jawaban lain) TIDAK dianggap ganda.
 * Jawaban benar berupa gambar saja: cukup wacana + teks soal (nama file gambar selalu acak, tidak bisa dibandingkan).
 * null = tidak bisa dibandingkan (teks soal terlalu pendek, kunci tidak valid, atau jawaban hanya simbol), jadi tidak pernah ditolak.
 */
function dupKey(passage, text, options, correctIndex) {
  const t = normText(text);
  const raw = (options || [])[correctIndex];
  const a = normText(raw);
  // raw berisi tapi a kosong = jawaban hanya simbol ("+", "<"): jangan disamakan dengan jawaban gambar
  if (t.length < 3 || raw === undefined || (!a && String(raw || '').trim())) return null;
  return `${normText(passage)}\u0001${t}\u0001${a}`;
}

/** Peta kunci -> { id, number } untuk semua soal aktif. number = nomor urut di Bank Soal (sama dengan yang tampil di panel). */
async function dupIndex() {
  const [rows] = await pool.query('SELECT id, passage, text, options, correct_index FROM questions WHERE is_active = 1');
  const numbers = await questionNumbers();
  rows.sort((a, b) => numbers.get(a.id) - numbers.get(b.id));
  const map = new Map();
  rows.forEach((r) => {
    let opts;
    try { opts = typeof r.options === 'string' ? JSON.parse(r.options) : r.options; } catch (_) { return; }
    const k = dupKey(r.passage, r.text, opts, r.correct_index);
    if (k && !map.has(k)) map.set(k, { id: r.id, number: numbers.get(r.id) });
  });
  return map;
}

async function assertNotDuplicate(v, { allow = false, ignoreId = 0 } = {}) {
  if (allow) return;
  const k = dupKey(v.passage, v.text, v.options, v.correctIndex);
  if (!k) return;
  const hit = (await dupIndex()).get(k);
  if (hit && hit.id !== ignoreId) {
    throw new HttpError(`Soal yang sama sudah ada di Bank Soal (nomor ${hit.number}).`, 409, { code: 'DUPLICATE', duplicateId: hit.id, number: hit.number });
  }
}

/** Saat edit: cek kembar hanya bila wacana / teks / kunci berubah (soal lama yang sudah kembar tetap bisa diperbaiki). */
async function assertEditNotDuplicate(old, v) {
  const before = dupKey(old.passage, old.text, parseJson(old.options, []), old.correct_index);
  if (before !== dupKey(v.passage, v.text, v.options, v.correctIndex)) await assertNotDuplicate(v, { ignoreId: old.id });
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
    await assertNotDuplicate(v);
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
    await assertEditNotDuplicate(old, v);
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

// ------------------------------------------------------------------ impor massal & ekspor

const adminOnly = requireRole('admin');

/** Mapel dikenali dari ID, singkatan, atau namanya (supaya berkas hasil ekspor / arsip bisa diimpor ulang). */
async function loadCtx() {
  const [subs] = await pool.query('SELECT id, code, name FROM subtests');
  const alias = new Map();
  subs.forEach((x) => { [x.id, x.code, x.name].forEach((v) => alias.set(String(v).trim().toLowerCase(), x.id)); });
  return { subjects: new Set(subs.map((x) => x.id)), resolve: (v) => alias.get(String(v || '').trim().toLowerCase()) || null };
}

const parseLevel = (v) => {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (['1', 'mudah', 'easy'].includes(t)) return 1;
  if (['3', 'sulit', 'hard'].includes(t)) return 3;
  return 2;
};

/** Simpan banyak soal sekaligus dalam SATU transaksi (INSERT per 200 baris): ribuan soal dalam hitungan detik. */
async function bulkInsert(items, userId) {
  if (!items.length) return 0;
  await withTransaction(async (conn) => {
    for (let i = 0; i < items.length; i += 200) {
      const now = Date.now();
      const chunk = items.slice(i, i + 200).map((v) => [v.subtestId, v.passage, v.text, v.imageUrl, JSON.stringify(v.options),
        hasAnyImage(v) ? JSON.stringify(v.optionImages) : null, v.correctIndex, v.explanation, v.difficulty, v.usage, userId, now]);
      await conn.query(
        'INSERT INTO questions (subtest_id, passage, text, image_url, options, option_images, correct_index, explanation, difficulty, usage_type, created_by, created_at) VALUES ?',
        [chunk]
      );
    }
  });
  return items.length;
}

const HEADER_ALIASES = {
  mapel: ['mapel', 'subtes', 'subtest'], soal: ['soal', 'pertanyaan'], kunci: ['kunci', 'jawaban'],
  pembahasan: ['pembahasan', 'penjelasan'], wacana: ['wacana', 'bacaan'], pemakaian: ['pemakaian', 'status'],
  tingkat: ['tingkat', 'kesulitan', 'difficulty'],
  gambar_soal: ['gambar_soal', 'gambar soal', 'gambar'],
  ...Object.fromEntries(LABELS.flatMap((L) => { const l = L.toLowerCase(); return [[l, [l, `pilihan ${l}`, `opsi ${l}`]], [`gambar_${l}`, [`gambar_${l}`, `gambar ${l}`]]]; })),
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
  if (entries.length > 20000) throw new HttpError('ZIP berisi terlalu banyak berkas (maks. 20000).');
  const total = entries.reduce((n, e) => n + e.header.size, 0);
  if (total > 800 * 1024 * 1024) throw new HttpError('Isi ZIP terlalu besar setelah diekstrak (maks. 800 MB).');
  const map = new Map();
  for (const e of entries) {
    const base = path.basename(e.entryName.replace(/\\/g, '/')).toLowerCase();
    if (!base || base.startsWith('.') || e.entryName.startsWith('__MACOSX')) continue;
    if (!/\.(png|jpe?g|gif|webp)$/.test(base)) continue;
    if (!map.has(base)) map.set(base, e);
  }
  return { zip, map };
}

router.post('/import-excel', importFields, wrap(async (req, res) => {
  const excelFile = req.files && req.files.excel && req.files.excel[0];
  if (!excelFile) throw new HttpError('Berkas Excel (.xlsx) wajib diunggah (field "excel").');
  if (excelFile.size > 20 * 1024 * 1024) throw new HttpError('Berkas Excel terlalu besar (maks. 20 MB).');
  if (excelFile.buffer.slice(0, 2).toString('latin1') !== 'PK') throw new HttpError('Berkas harus berformat .xlsx (bukan .xls / CSV).');

  const zipFile = req.files.images && req.files.images[0];
  const zipMap = zipFile ? openZip(zipFile.buffer).map : new Map();

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(excelFile.buffer); } catch (_) { throw new HttpError('Berkas Excel tidak bisa dibaca.'); }
  const ws = wb.getWorksheet('Soal') || wb.worksheets[0];
  if (!ws) throw new HttpError('Excel tidak memiliki lembar kerja.');
  const col = indexHeaders(ws.getRow(1));
  if (!col.soal || !col.mapel) throw new HttpError('Baris pertama harus berisi header minimal: mapel, soal, a, b, kunci.');

  const ctx = await loadCtx();
  const seen = await dupIndex();
  const cache = new Map(); // nama file -> URL (satu gambar yang dipakai banyak soal disimpan sekali)
  const saved = [];
  const resolveImage = async (name) => {
    if (!name) return null;
    // Berkas hasil ekspor di server yang sama: gambarnya sudah ada, pakai langsung
    if (isOwnUrl(name) && fs.existsSync(path.join(UPLOAD_ROOT, ...name.slice('/uploads/'.length).split('/')))) return name;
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
  const items = [];
  const errors = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;
    try {
      const mapelRaw = cell(row, 'mapel');
      const subtestId = ctx.resolve(mapelRaw);
      if (!subtestId) throw new Error(`mapel "${mapelRaw}" tidak dikenal (pakai ID, singkatan, atau nama mapel)`);
      const text = str(cell(row, 'soal'), 5000);
      // Cek soal ganda SEBELUM menyimpan gambar apa pun: wacana + soal + teks jawaban benar
      const optTexts = LABELS.map((l) => cell(row, l.toLowerCase()));
      const dk = dupKey(cell(row, 'wacana'), text, optTexts, LABELS.indexOf(cell(row, 'kunci').toUpperCase()));
      if (dk && seen.has(dk)) { const h = seen.get(dk); throw new Error(h.number ? `soal yang sama sudah ada di Bank Soal (nomor ${h.number}); dilewati` : `soal kembar dengan baris ${h.row} di berkas ini; dilewati`); }

      const options = []; const optionImages = [];
      for (const l of LABELS.map((x) => x.toLowerCase())) {
        const t = cell(row, l); const g = cell(row, `gambar_${l}`);
        if (!t && !g) { options.push(null); optionImages.push(null); continue; }
        options.push(t); optionImages.push(await resolveImage(g));
      }
      while (options.length && options[options.length - 1] === null) { options.pop(); optionImages.pop(); } // buang pilihan kosong di ujung
      const opts = options.map((o) => (o === null ? '' : o)); // pilihan kosong di TENGAH tetap kosong -> ditolak validasi (tidak menggeser kunci)
      const keyLetter = cell(row, 'kunci').toUpperCase();
      const v = await validate({
        subtestId, text, options: opts, correctIndex: LABELS.indexOf(keyLetter), difficulty: parseLevel(cell(row, 'tingkat')),
        explanation: cell(row, 'pembahasan'), passage: cell(row, 'wacana'), usage: cell(row, 'pemakaian').toLowerCase() || 'ujian',
      }, { imageUrl: await resolveImage(cell(row, 'gambar_soal')), optionImages }, ctx);
      if (dk) seen.set(dk, { row: r });
      items.push(v);
    } catch (err) {
      errors.push({ row: r, message: err.message });
    }
  }
  const created = await bulkInsert(items, req.user.id);
  await audit(req, 'question_import_excel', `${created} soal`, `${errors.length} dilewati/gagal, ${saved.length} gambar`);
  res.json({ created, errors, images: saved.length });
}));

// ---- ekspor (KHUSUS ADMIN: berkas berisi kunci jawaban). Kolomnya sama dengan impor, jadi bisa diimpor ulang.
const EXPORT_HEADERS = ['mapel', 'soal', 'gambar_soal', ...LABELS.flatMap((L) => [L.toLowerCase(), `gambar_${L.toLowerCase()}`]), 'kunci', 'pembahasan', 'wacana', 'pemakaian', 'tingkat', 'kode', 'id'];
const baseName = (u) => (u ? String(u).split('/').pop() : '');

async function exportRows(req) {
  const where = ['is_active = 1']; const args = [];
  if (req.query.subtestId) { where.push('subtest_id = ?'); args.push(str(req.query.subtestId, 20)); }
  if (USAGES.includes(req.query.usage)) { where.push('usage_type = ?'); args.push(req.query.usage); }
  if (req.query.q) {
    where.push('(text LIKE ? OR passage LIKE ?)');
    const like = `%${str(req.query.q, 80).replace(/[%_]/g, '')}%`; args.push(like, like);
  }
  const [rows] = await pool.query(`SELECT * FROM questions WHERE ${where.join(' AND ')} ORDER BY ${questionOrder()} LIMIT 30000`, args);
  return rows;
}

function sheetRow(q) {
  const opts = parseJson(q.options, []); const imgs = imagesOf(q, opts.length);
  const row = { mapel: q.subtest_id, soal: q.text, gambar_soal: baseName(q.image_url), kunci: LABELS[q.correct_index], pembahasan: q.explanation || '',
    wacana: q.passage || '', pemakaian: q.usage_type, tingkat: q.difficulty, kode: q.code || '', id: q.id };
  LABELS.forEach((L, i) => { const l = L.toLowerCase(); row[l] = opts[i] || ''; row[`gambar_${l}`] = baseName(imgs[i]); });
  return row;
}

async function buildXlsx(rows) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'AdaNando'; wb.created = new Date();
  const ws = wb.addWorksheet('Soal');
  ws.columns = EXPORT_HEADERS.map((h) => ({ header: h, key: h, width: ['soal', 'wacana', 'pembahasan'].includes(h) ? 50 : (h.length <= 2 ? 22 : 14) }));
  rows.forEach((q) => ws.addRow(sheetRow(q)));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const help = wb.addWorksheet('Petunjuk');
  ['BERKAS BANK SOAL — RAHASIA (berisi kunci jawaban)', '',
    'Berkas ini memakai kolom yang sama dengan menu Impor Excel, jadi bisa diimpor ulang (di server ini atau server lain).',
    'Kolom kode dan id hanya informasi dan diabaikan saat impor. Soal yang sama dengan yang sudah ada otomatis dilewati.',
    'Kolom gambar_* berisi NAMA FILE gambar. Untuk memindahkan gambar, ekspor dengan format "Excel + ZIP" lalu unggah keduanya saat impor.',
    'tingkat: 1 = mudah, 2 = sedang, 3 = sulit. pemakaian: ujian / latihan / semua. kunci: huruf A-F.'].forEach((t) => help.addRow([t]));
  help.getColumn(1).width = 120;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const stamp = () => new Date().toISOString().slice(0, 10);

router.get('/export.xlsx', adminOnly, wrap(async (req, res) => {
  const rows = await exportRows(req);
  const buf = await buildXlsx(rows);
  await audit(req, 'export_questions', 'xlsx', `${rows.length} soal`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="bank-soal-${stamp()}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}));

router.get('/export.csv', adminOnly, wrap(async (req, res) => {
  const rows = await exportRows(req);
  const out = [EXPORT_HEADERS, ...rows.map((q) => { const r = sheetRow(q); return EXPORT_HEADERS.map((h) => r[h]); })];
  await audit(req, 'export_questions', 'csv', `${rows.length} soal`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="bank-soal-${stamp()}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(toCsv(out));
}));

router.get('/export.zip', adminOnly, wrap(async (req, res) => {
  const rows = await exportRows(req);
  const zip = new AdmZip();
  zip.addFile('soal.xlsx', await buildXlsx(rows));
  const done = new Set(); let images = 0;
  const addImage = (url) => {
    if (!isOwnUrl(url) || done.has(url)) return;
    done.add(url);
    const file = path.join(UPLOAD_ROOT, ...url.slice('/uploads/'.length).split('/'));
    if (fs.existsSync(file)) { zip.addFile(`gambar/${baseName(url)}`, fs.readFileSync(file)); images++; }
  };
  rows.forEach((q) => { addImage(q.image_url); imagesOf(q, parseJson(q.options, []).length).forEach(addImage); });
  await audit(req, 'export_questions', 'zip', `${rows.length} soal, ${images} gambar`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="bank-soal-${stamp()}.zip"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(zip.toBuffer());
}));

router.get('/template.xlsx', wrap(async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Soal');
  ws.columns = [
    { header: 'mapel', key: 'mapel', width: 10 }, { header: 'soal', key: 'soal', width: 48 }, { header: 'gambar_soal', key: 'gs', width: 16 },
    ...LABELS.slice(0, 5).flatMap((L) => [{ header: L.toLowerCase(), key: L, width: 18 }, { header: `gambar_${L.toLowerCase()}`, key: `g${L}`, width: 14 }]),
    { header: 'kunci', key: 'kunci', width: 8 }, { header: 'pembahasan', key: 'p', width: 36 }, { header: 'wacana', key: 'w', width: 30 },
    { header: 'pemakaian', key: 'u', width: 12 }, { header: 'tingkat', key: 't', width: 9 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({ mapel: 'pu', soal: 'Berapakah 2 + 2 ?', a: '3', b: '4', c: '5', d: '6', e: '7', kunci: 'B', p: 'Dua tambah dua sama dengan empat.', u: 'ujian', t: 2 });
  ws.addRow({ mapel: 'pu', soal: 'Perhatikan gambar. Bangun apakah ini?', gs: 'segitiga.png', a: 'Lingkaran', b: 'Segitiga', c: 'Persegi', d: 'Trapesium', e: 'Jajargenjang', kunci: 'B', p: 'Memiliki tiga sisi.', u: 'ujian', t: 2 });
  ws.addRow({ mapel: 'pu', soal: 'Manakah gambar yang merupakan kubus?', ga: 'opsi-a.png', gb: 'opsi-b.png', gc: 'opsi-c.png', gd: 'opsi-d.png', kunci: 'C', u: 'ujian', t: 3 });
  const help = wb.addWorksheet('Petunjuk');
  [
    'PETUNJUK IMPOR SOAL', '',
    '1. Baris pertama adalah header. Jangan diubah namanya.',
    '2. mapel = ID, singkatan, atau nama mapel (mis. pu, PU, atau Penalaran Umum).',
    '3. Isi pilihan a..e (teks) dan/atau gambar_a..gambar_e (NAMA FILE gambar). Pilihan boleh berisi gambar saja. Pilihan kosong di tengah ditolak.',
    '4. gambar_soal = nama file gambar untuk pertanyaan (opsional).', '5. kunci = huruf jawaban benar (A-E).',
    '6. pemakaian = ujian / latihan / semua. Soal ujian sungguhan sebaiknya "ujian".', '7. tingkat = 1 (mudah), 2 (sedang), 3 (sulit); kosong = sedang.',
    '8. Semua gambar dimasukkan ke SATU berkas .zip, lalu unggah bersama file Excel ini. Nama file harus sama persis (huruf besar/kecil tidak dibedakan).',
    '9. Format gambar: PNG, JPG, GIF, WEBP. Maksimal 3 MB per gambar. Soal yang sama dengan yang sudah ada dilewati otomatis.',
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
    `SELECT * FROM questions ${clause} ORDER BY ${questionOrder()} LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]
  );
  const numbers = await questionNumbers();
  res.json({ items: rows.map((r) => ({ ...out(r), number: numbers.get(r.id) })), total, page, limit });
}));

// ------------------------------------------------------------------ pulihkan & aksi massal
/** Tolak bila soal yang akan dipulihkan sama dengan soal aktif (atau sesama yang dipulihkan). */
async function assertRestorable(rows) {
  const seen = await dupIndex();
  for (const r of rows.filter((x) => !x.is_active)) {
    const k = dupKey(r.passage, r.text, parseJson(r.options, []), r.correct_index);
    if (k && seen.has(k)) throw new HttpError(`Soal id ${r.id} kembar dengan soal yang aktif, tidak bisa dipulihkan.`, 409);
    if (k) seen.set(k, { id: r.id });
  }
}

router.get('/deleted', wrap(async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 30);
  const page = clampInt(req.query.page, 1, 100000, 1);
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM questions WHERE is_active = 0');
  const [rows] = await pool.query('SELECT * FROM questions WHERE is_active = 0 ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?', [limit, (page - 1) * limit]);
  res.json({ items: rows.map(out), total, page, limit });
}));

router.post('/:id/restore', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [rows] = await pool.query('SELECT * FROM questions WHERE id = ? AND is_active = 0', [id]);
  if (!rows.length) throw new HttpError('Soal terhapus tidak ditemukan.', 404);
  assertOwner(req, rows[0]);
  await assertRestorable(rows);
  await pool.query('UPDATE questions SET is_active = 1, updated_at = ? WHERE id = ?', [Date.now(), id]);
  await audit(req, 'question_restore', String(id));
  res.json({ message: 'Dipulihkan.' });
}));

// body: { ids: [..], action: 'delete' | 'restore' | 'subject' | 'usage', value }
router.post('/bulk', wrap(async (req, res) => {
  const b = req.body || {};
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map((x) => toInt(x, 0)).filter((x) => x > 0))];
  if (!ids.length || ids.length > 500) throw new HttpError('Pilih 1 sampai 500 soal.');
  const [rows] = await pool.query('SELECT * FROM questions WHERE id IN (?)', [ids]);
  if (rows.length !== ids.length) throw new HttpError('Sebagian soal tidak ditemukan.', 404);
  rows.forEach((r) => assertOwner(req, r));

  let column; let value;
  if (b.action === 'delete') [column, value] = ['is_active', 0];
  else if (b.action === 'restore') { await assertRestorable(rows); [column, value] = ['is_active', 1]; }
  else if (b.action === 'usage' && USAGES.includes(b.value)) [column, value] = ['usage_type', b.value];
  else if (b.action === 'subject') {
    const [s] = await pool.query('SELECT id FROM subtests WHERE id = ?', [str(b.value, 20)]);
    if (!s.length) throw new HttpError('Mapel / subtes tidak ditemukan.');
    [column, value] = ['subtest_id', s[0].id];
  } else throw new HttpError('Aksi massal tidak valid.');

  await pool.query(`UPDATE questions SET ${column} = ?, updated_at = ? WHERE id IN (?)`, [value, Date.now(), ids]);
  await audit(req, `question_bulk_${b.action}`, `${ids.length} soal`);
  res.json({ updated: ids.length });
}));

router.get('/:id', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM questions WHERE id = ? AND is_active = 1', [toInt(req.params.id, 0)]);
  if (!rows.length) throw new HttpError('Soal tidak ditemukan.', 404);
  res.json(out(rows[0]));
}));

router.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const v = await validate(b, { imageUrl: b.imageUrl, optionImages: Array.isArray(b.optionImages) ? b.optionImages : [] });
  await assertNotDuplicate(v);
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
  await assertEditNotDuplicate(old, v);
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

// Impor massal (JSON, tanpa gambar). Panel membagi berkas besar menjadi beberapa permintaan.
router.post('/import', wrap(async (req, res) => {
  const list = Array.isArray(req.body && req.body.questions) ? req.body.questions : [];
  if (!list.length) throw new HttpError('Tidak ada soal untuk diimpor.');
  if (list.length > 1000) throw new HttpError('Maksimal 1000 soal per permintaan.');
  const ctx = await loadCtx();
  const seen = await dupIndex();
  const items = []; const errors = [];
  for (let i = 0; i < list.length; i++) {
    try {
      const raw = list[i] || {};
      const subtestId = ctx.resolve(raw.subtestId) || str(raw.subtestId, 20);
      const v = await validate({ ...raw, subtestId }, {}, ctx);
      const dk = dupKey(v.passage, v.text, v.options, v.correctIndex);
      if (dk && seen.has(dk)) { const h = seen.get(dk); throw new HttpError(h.number ? `Soal yang sama sudah ada di Bank Soal (nomor ${h.number}); dilewati.` : `Soal kembar dengan baris ${h.row} di berkas ini; dilewati.`); }
      if (dk) seen.set(dk, { row: i + 1 });
      items.push(v);
    } catch (err) {
      errors.push({ row: i + 1, message: err.message });
    }
  }
  const created = await bulkInsert(items, req.user.id);
  await audit(req, 'question_import', `${created} soal`, `${errors.length} dilewati/gagal`);
  res.json({ created, errors });
}));

router._test = { dupKey, normText };
module.exports = router;
