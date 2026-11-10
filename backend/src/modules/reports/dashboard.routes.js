// src/modules/reports/dashboard.routes.js  ->  /api/v1/admin/dashboard, /api/v1/admin/audit
const express = require('express');
const { pool } = require('../../config/database');
const { wrap, clampInt } = require('../../utils/http');
const { requireRole } = require('../../middlewares/auth');

const router = express.Router();
router.use(requireRole('admin', 'guru', 'pengawas'));

router.get('/dashboard', wrap(async (req, res) => {
  const one = async (sql) => Number((await pool.query(sql))[0][0].n);
  const now = Date.now();
  const counts = {
    classes: await one('SELECT COUNT(*) AS n FROM classes'),
    students: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'siswa' AND is_active = 1"),
    questions: await one('SELECT COUNT(*) AS n FROM questions WHERE is_active = 1'),
    exams: await one("SELECT COUNT(*) AS n FROM exams WHERE kind = 'sekolah'"),
    published: await one("SELECT COUNT(*) AS n FROM exams WHERE kind = 'sekolah' AND status IN ('published','closed')"),
    finished: await one("SELECT COUNT(*) AS n FROM exam_attempts a JOIN exams e ON e.id = a.exam_id WHERE e.kind = 'sekolah' AND a.status = 'finished'"),
  };
  const checklist = [
    { key: 'classes', label: 'Buat kelas', hint: 'Menu Kelas → + Kelas (atau otomatis saat impor siswa).', done: counts.classes > 0, link: '#/classes' },
    { key: 'students', label: 'Tambah siswa', hint: 'Menu Siswa → Impor Excel / CSV, lalu cetak kartu login.', done: counts.students > 0, link: '#/students' },
    { key: 'questions', label: 'Isi bank soal', hint: 'Menu Bank Soal → + Soal atau Impor Excel + ZIP.', done: counts.questions > 0, link: '#/questions' },
    { key: 'exam', label: 'Buat ujian', hint: 'Menu Ujian → + Buat Ujian, pilih kelas dan jadwal.', done: counts.exams > 0, link: '#/exams/new' },
    { key: 'publish', label: 'Terbitkan ujian', hint: 'Menu Ujian → tombol Terbitkan. Bagikan token ke pengawas.', done: counts.published > 0, link: '#/exams' },
    { key: 'run', label: 'Pantau ujian berlangsung', hint: 'Menu Pantau Ujian saat siswa mengerjakan.', done: counts.finished > 0, link: '#/monitor' },
  ];
  res.json({
    checklist,
    students: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'siswa' AND is_active = 1"),
    teachers: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'guru' AND is_active = 1"),
    classes: await one('SELECT COUNT(*) AS n FROM classes'),
    questions: await one('SELECT COUNT(*) AS n FROM questions WHERE is_active = 1'),
    exams: await one("SELECT COUNT(*) AS n FROM exams WHERE kind = 'sekolah'"),
    publishedExams: await one("SELECT COUNT(*) AS n FROM exams WHERE kind = 'sekolah' AND status = 'published'"),
    runningNow: await one("SELECT COUNT(*) AS n FROM exam_attempts WHERE status = 'running'"),
    violationsToday: await one(`SELECT COUNT(*) AS n FROM violation_logs WHERE counted = 1 AND created_at > ${now - 86400000}`),
    serverNow: now,
  });
}));

router.get('/audit', requireRole('admin'), wrap(async (req, res) => {
  const limit = clampInt(req.query.limit, 1, 500, 100);
  const [rows] = await pool.query(
    'SELECT l.*, u.name AS actor FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.id DESC LIMIT ?', [limit]
  );
  res.json({ items: rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, detail: r.detail, ip: r.ip, at: Number(r.created_at) })) });
}));

module.exports = router;
