// src/modules/announcements/announcements.routes.js
//   /api/v1/admin/announcements  -> admin & guru membuat / menghapus pengumuman
//   /api/v1/announcements        -> siswa membaca pengumuman aktif
const express = require('express');
const { pool } = require('../../config/database');
const { HttpError, wrap, toInt, str } = require('../../utils/http');
const { audit } = require('../../utils/audit');
const { authenticate, requirePasswordChanged, requireRole } = require('../../middlewares/auth');

const staff = express.Router();
staff.use(requireRole('admin', 'guru'));

staff.get('/', wrap(async (req, res) => {
  const [rows] = await pool.query(
    'SELECT a.*, u.name AS author FROM announcements a LEFT JOIN users u ON u.id = a.created_by WHERE a.is_active = 1 ORDER BY a.id DESC LIMIT 100'
  );
  res.json({ items: rows.map((r) => ({
    id: r.id, title: r.title, body: r.body, author: r.author, createdAt: Number(r.created_at),
    expiresAt: r.expires_at == null ? null : Number(r.expires_at), canDelete: req.user.role === 'admin' || r.created_by === req.user.id,
  })) });
}));

staff.post('/', wrap(async (req, res) => {
  const title = str(req.body && req.body.title, 150);
  const body = str(req.body && req.body.body, 2000);
  if (!title || !body) throw new HttpError('Judul dan isi pengumuman wajib diisi.');
  const exp = req.body.expiresAt ? Number(req.body.expiresAt) : null;
  if (exp != null && (!Number.isFinite(exp) || exp <= Date.now())) throw new HttpError('Waktu kedaluwarsa harus di masa depan.');
  const [r] = await pool.query(
    'INSERT INTO announcements (title, body, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)', [title, body, req.user.id, Date.now(), exp]
  );
  await audit(req, 'announcement_create', String(r.insertId), title);
  res.status(201).json({ id: r.insertId });
}));

staff.delete('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [rows] = await pool.query('SELECT created_by FROM announcements WHERE id = ?', [id]);
  if (!rows.length) throw new HttpError('Pengumuman tidak ditemukan.', 404);
  if (req.user.role !== 'admin' && rows[0].created_by !== req.user.id) throw new HttpError('Hanya pembuat atau admin yang boleh menghapus.', 403);
  await pool.query('UPDATE announcements SET is_active = 0 WHERE id = ?', [id]);
  await audit(req, 'announcement_delete', String(id));
  res.json({ message: 'Terhapus.' });
}));

const publicRouter = express.Router();
publicRouter.use(authenticate, requirePasswordChanged);
publicRouter.get('/', wrap(async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, title, body, created_at FROM announcements WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 5', [Date.now()]
  );
  res.json({ items: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, createdAt: Number(r.created_at) })) });
}));

module.exports = { staff, publicRouter };
