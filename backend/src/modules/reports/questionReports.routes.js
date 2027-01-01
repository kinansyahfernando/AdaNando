// Lapor soal bermasalah.
//  Siswa : POST  /api/v1/question-reports            { questionId, reason, note }
//  Staf  : GET   /api/v1/admin/question-reports      ?status=open|resolved
//          PATCH /api/v1/admin/question-reports/:id  (tandai selesai)
const express = require('express');
const { pool } = require('../../config/database');
const { HttpError, wrap, toInt, str } = require('../../utils/http');
const { audit } = require('../../utils/audit');
const { authenticate, requirePasswordChanged, requireRole } = require('../../middlewares/auth');

const REASONS = ['kunci', 'pembahasan', 'soal', 'gambar', 'lainnya'];

const publicRouter = express.Router();
publicRouter.post('/', authenticate, requirePasswordChanged, wrap(async (req, res) => {
  const b = req.body || {};
  const questionId = toInt(b.questionId, 0);
  if (!REASONS.includes(b.reason)) throw new HttpError(`Alasan harus salah satu: ${REASONS.join(', ')}.`);
  const [q] = await pool.query('SELECT id FROM questions WHERE id = ? AND is_active = 1', [questionId]);
  if (!q.length) throw new HttpError('Soal tidak ditemukan.', 404);
  await pool.query(
    `INSERT INTO question_reports (user_id, question_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE reason = VALUES(reason), note = VALUES(note), created_at = VALUES(created_at),
                             status = 'open', resolved_by = NULL, resolved_at = NULL`,
    [req.user.id, questionId, b.reason, str(b.note, 500) || null, Date.now()]
  );
  res.status(201).json({ message: 'Laporan terkirim.' });
}));

const staff = express.Router();
staff.use(requireRole('admin', 'guru'));
// guru hanya melihat / menutup laporan untuk soal buatannya
const scope = (req) => (req.user.role === 'admin' ? ['', []] : [' AND q.created_by = ?', [req.user.id]]);

staff.get('/', wrap(async (req, res) => {
  const [sql, args] = scope(req);
  const status = req.query.status === 'resolved' ? 'resolved' : 'open';
  const [items] = await pool.query(
    `SELECT r.id, r.question_id AS questionId, q.text, r.reason, r.note, r.status, r.created_at AS createdAt, u.name AS reporter
       FROM question_reports r JOIN questions q ON q.id = r.question_id LEFT JOIN users u ON u.id = r.user_id
      WHERE r.status = ?${sql} ORDER BY r.created_at DESC LIMIT 500`, [status, ...args]
  );
  res.json({ items });
}));

staff.patch('/:id', wrap(async (req, res) => {
  const id = toInt(req.params.id, 0);
  const [sql, args] = scope(req);
  const [r] = await pool.query(
    `UPDATE question_reports r JOIN questions q ON q.id = r.question_id
        SET r.status = 'resolved', r.resolved_by = ?, r.resolved_at = ? WHERE r.id = ?${sql}`, [req.user.id, Date.now(), id, ...args]
  );
  if (!r.affectedRows) throw new HttpError('Laporan tidak ditemukan.', 404);
  await audit(req, 'question_report_resolve', String(id));
  res.json({ message: 'Ditandai selesai.' });
}));

module.exports = { publicRouter, staff };
