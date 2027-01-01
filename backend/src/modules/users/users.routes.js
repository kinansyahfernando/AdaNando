// src/modules/users/users.routes.js  ->  /api/v1/admin/users
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../../config/database');
const { HttpError, wrap, toInt, clampInt, str } = require('../../utils/http');
const { generatePassword } = require('../../utils/passwords');
const { audit } = require('../../utils/audit');
const { requireRole } = require('../../middlewares/auth');
const { ONLINE_WINDOW_MS } = require('../../utils/presence');
const multer = require('multer');
const ExcelJS = require('exceljs');

const router = express.Router();
const ROLES = ['admin', 'guru', 'pengawas', 'siswa'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const rowOut = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role,
  isActive: !!u.is_active, mustChangePassword: !!u.must_change_password,
  locked: !!(u.locked_until && Number(u.locked_until) > Date.now()),
  lastLoginAt: u.last_login_at == null ? null : Number(u.last_login_at),
  lastSeenAt: u.last_seen_at == null ? null : Number(u.last_seen_at),
  // Online = aplikasi sedang dibuka (mengirim sinyal dalam 90 detik terakhir)
  online: u.last_seen_at != null && Date.now() - Number(u.last_seen_at) <= ONLINE_WINDOW_MS,
});

// ---- daftar (admin & guru; guru hanya melihat siswa)
router.get('/', requireRole('admin', 'guru'), wrap(async (req, res) => {
  const where = [];
  const args = [];
  if (req.user.role === 'guru') where.push("u.role = 'siswa'");
  else if (ROLES.includes(req.query.role)) { where.push('u.role = ?'); args.push(req.query.role); }
  if (req.query.q) {
    where.push('(u.name LIKE ? OR u.email LIKE ?)');
    const like = `%${str(req.query.q, 60).replace(/[%_]/g, '')}%`;
    args.push(like, like);
  }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const limit = clampInt(req.query.limit, 1, 200, 50);
  const page = clampInt(req.query.page, 1, 100000, 1);

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${clause}`, args);
  const [rows] = await pool.query(
    `SELECT u.* FROM users u
      ${clause} ORDER BY (u.last_seen_at IS NOT NULL AND u.last_seen_at >= ?) DESC,
        GREATEST(COALESCE(u.online_since, 0), COALESCE(u.last_login_at, 0)) DESC, u.name ASC, u.id ASC LIMIT ? OFFSET ?`,
    [...args, Date.now() - ONLINE_WINDOW_MS, limit, (page - 1) * limit]
  );
  res.json({ items: rows.map(rowOut), total, page, limit });
}));

// ---- seluruh perubahan hanya untuk admin
router.use(requireRole('admin'));

async function validateUser(body, { partial = false, ignoreId = null } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = str(body.name, 100);
    if (!out.name) throw new HttpError('Nama wajib diisi.');
  }
  if (!partial || body.role !== undefined) {
    out.role = body.role || 'siswa';
    if (!ROLES.includes(out.role)) throw new HttpError('Role tidak valid.');
  }
  if (body.email !== undefined || !partial) {
    const email = str(body.email, 150).toLowerCase();
    if (!email) throw new HttpError('Email wajib diisi.');
    if (!EMAIL_RE.test(email)) throw new HttpError('Format email tidak valid.');
    out.email = email;
  }
  if (out.email) {
    const [dup] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? AND id <> ?', [out.email, ignoreId || 0]);
    if (dup.length) throw new HttpError(`Email ${out.email} sudah dipakai.`, 409);
  }
  return out;
}

router.post('/', wrap(async (req, res) => {
  const v = await validateUser(req.body || {});
  const password = str(req.body.password, 72) || generatePassword();
  if (req.body.password && password.length < 8) throw new HttpError('Password minimal 8 karakter.');
  const [r] = await pool.query(
    `INSERT INTO users (name, email, password, role, must_change_password, created_ms)
     VALUES (?, ?, ?, ?, 1, ?)`,
    [v.name, v.email, await bcrypt.hash(password, 10), v.role, Date.now()]
  );
  await audit(req, 'user_create', v.email, v.role);
  res.status(201).json({ id: r.insertId, email: v.email, password });
}));

router.put('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
  if (!rows.length) throw new HttpError('Pengguna tidak ditemukan.', 404);
  const body = req.body || {};
  const v = await validateUser(body, { partial: true, ignoreId: id });

  if (id === req.user.id && (body.isActive === false || (v.role && v.role !== 'admin'))) {
    throw new HttpError('Kamu tidak bisa menonaktifkan / menurunkan role akunmu sendiri.', 400);
  }
  const sets = [];
  const args = [];
  const push = (col, val) => { sets.push(`${col} = ?`); args.push(val); };
  if (v.name !== undefined) push('name', v.name);
  if (v.email !== undefined) push('email', v.email);
  if (v.role !== undefined) push('role', v.role);
  if (body.isActive !== undefined) {
    push('is_active', body.isActive ? 1 : 0);
    if (!body.isActive) push('session_id', null); // langsung keluar dari semua perangkat
  }
  if (!sets.length) return res.json({ message: 'Tidak ada perubahan.' });

  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...args, id]);
  await audit(req, 'user_update', rows[0].email, sets.map((s) => s.split(' ')[0]).join(','));
  res.json({ message: 'Tersimpan.' });
}));

router.post('/:id/reset-password', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [rows] = await pool.query('SELECT email FROM users WHERE id = ?', [id]);
  if (!rows.length) throw new HttpError('Pengguna tidak ditemukan.', 404);
  const password = generatePassword();
  await pool.query(
    'UPDATE users SET password = ?, must_change_password = 1, session_id = NULL, failed_logins = 0, locked_until = NULL WHERE id = ?',
    [await bcrypt.hash(password, 10), id]
  );
  await audit(req, 'user_reset_password', rows[0].email);
  res.json({ email: rows[0].email, password });
}));

router.post('/:id/unlock', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  await pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [id]);
  await audit(req, 'user_unlock', String(id));
  res.json({ message: 'Akun dibuka kuncinya.' });
}));

// Hapus akun beserta seluruh riwayatnya. Bila akun punya riwayat, wajib ?force=1 (konfirmasi dari panel).
router.delete('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  if (id === req.user.id) throw new HttpError('Kamu tidak bisa menghapus akunmu sendiri.');
  const [rows] = await pool.query('SELECT email FROM users WHERE id = ?', [id]);
  if (!rows.length) throw new HttpError('Pengguna tidak ditemukan.', 404);
  const [[{ n }]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM exam_attempts WHERE user_id = ?)
          + (SELECT COUNT(*) FROM tryout_attempts WHERE user_id = ?)
          + (SELECT COUNT(*) FROM practice_results WHERE user_id = ?)
          + (SELECT COUNT(*) FROM room_players WHERE user_id = ?) AS n`,
    [id, id, id, id]
  );
  if (Number(n) > 0 && req.query.force !== '1') {
    throw new HttpError('Pengguna ini punya riwayat. Konfirmasi penghapusan permanen diperlukan.', 409);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM attempt_sections WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE user_id = ?)', [id]);
    for (const table of ['violation_logs', 'exam_attempts', 'tryout_attempts', 'practice_results', 'practice_log', 'question_reports', 'room_players']) {
      await conn.query(`DELETE FROM ${table} WHERE user_id = ?`, [id]);
    }
    // Room yang dibuat siswa ini: yang masih menunggu ditutup. Riwayat peserta lain tetap ada.
    await conn.query("UPDATE rooms SET status = 'closed' WHERE host_id = ? AND status = 'waiting'", [id]);
    await conn.query('DELETE FROM users WHERE id = ?', [id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  await audit(req, 'user_delete', rows[0].email, Number(n) > 0 ? 'beserta riwayat' : null);
  res.json({ message: 'Terhapus.' });
}));

// ---- impor massal siswa (CSV di-parse di panel; Excel di-parse di server)
async function importStudents(req, rows) {
  if (!rows.length) throw new HttpError('Tidak ada baris untuk diimpor.');
  if (rows.length > 1000) throw new HttpError('Maksimal 1000 baris per impor.');

  const created = [];
  const errors = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    try {
      const v = await validateUser({ name: r.nama || r.name, email: r.email, role: 'siswa' });
      const password = generatePassword();
      await pool.query(
        `INSERT INTO users (name, email, password, role, must_change_password, created_ms)
         VALUES (?, ?, ?, 'siswa', 1, ?)`,
        [v.name, v.email, await bcrypt.hash(password, 10), Date.now()]
      );
      created.push({ nama: v.name, email: v.email, password });
    } catch (err) {
      errors.push({ row: i + 1, message: err.message });
    }
  }
  await audit(req, 'user_import', `${created.length} akun`, `${errors.length} gagal`);
  return { created, errors };
}

router.post('/import', wrap(async (req, res) => {
  res.json(await importStudents(req, Array.isArray(req.body && req.body.rows) ? req.body.rows : []));
}));

const xlUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('excel');
router.post('/import-excel', xlUpload, wrap(async (req, res) => {
  if (!req.file) throw new HttpError('Berkas Excel (.xlsx) wajib diunggah (field "excel").');
  if (req.file.buffer.slice(0, 2).toString('latin1') !== 'PK') throw new HttpError('Berkas harus berformat .xlsx.');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(req.file.buffer); } catch (_) { throw new HttpError('Berkas Excel tidak bisa dibaca.'); }
  const ws = wb.worksheets[0];
  if (!ws) throw new HttpError('Excel tidak memiliki lembar kerja.');
  const heads = {};
  ws.getRow(1).eachCell((c, col) => { heads[String(c.text || '').trim().toLowerCase()] = col; });
  const col = (names) => names.map((n) => heads[n]).find(Boolean);
  const cNama = col(['nama', 'name']); const cEmail = col(['email']);
  if (!cNama || !cEmail) throw new HttpError('Baris pertama harus berisi header: nama, email.');
  const rows = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!row.hasValues) continue;
    const get = (c) => (c ? String(row.getCell(c).text || '').trim() : '');
    rows.push({ nama: get(cNama), email: get(cEmail) });
  }
  res.json(await importStudents(req, rows));
}));

router.get('/template-siswa.xlsx', wrap(async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Siswa');
  ws.columns = [{ header: 'nama', width: 28 }, { header: 'email', width: 32 }];
  ws.getRow(1).font = { bold: true };
  ws.addRow(['Budi Santoso', 'budi@contoh.com']);
  ws.addRow(['Siti Aminah', 'siti@contoh.com']);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-siswa.xlsx"');
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}));

module.exports = router;
