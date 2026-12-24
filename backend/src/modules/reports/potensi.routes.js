// src/modules/reports/potensi.routes.js  ->  /api/v1/admin/potensi
// Perkembangan (potensi) tiap siswa dari riwayat latihan, try out, ujian, dan mabar.
const express = require('express');
const { pool } = require('../../config/database');
const { HttpError, wrap, toInt, clampInt, str, parseJson } = require('../../utils/http');
const { requireRole } = require('../../middlewares/auth');
const { totalQuestions } = require('../exams/exams.shared');

const router = express.Router();
router.use(requireRole('admin', 'guru'));

const pct = (correct, total) => (total ? Math.round((correct / total) * 1000) / 10 : 0);

// Ringkasan semua siswa (bisa disaring nama)
router.get('/', wrap(async (req, res) => {
  const where = ["u.role = 'siswa'", 'u.is_active = 1'];
  const args = [];
  if (req.query.q) {
    where.push('u.name LIKE ?');
    const like = `%${str(req.query.q, 60).replace(/[%_]/g, '')}%`;
    args.push(like);
  }
  const limit = clampInt(req.query.limit, 1, 500, 200);
  const [rows] = await pool.query(
    `SELECT u.id, u.name,
            COUNT(r.id) AS sessions,
            COALESCE(SUM(r.source = 'latihan'), 0) AS practice,
            COALESCE(SUM(r.source IN ('tryout','ujian')), 0) AS exams,
            COALESCE(SUM(r.source = 'mabar'), 0) AS mabar,
            COALESCE(SUM(r.total), 0) AS total, COALESCE(SUM(r.correct), 0) AS correct,
            COALESCE(SUM(r.points), 0) AS points, MAX(r.created_at) AS last_at
       FROM users u
       LEFT JOIN practice_results r ON r.user_id = u.id
      WHERE ${where.join(' AND ')}
      GROUP BY u.id, u.name
      ORDER BY points DESC, u.name ASC LIMIT ?`,
    [...args, limit]
  );
  res.json({
    items: rows.map((r) => ({
      userId: r.id, name: r.name,
      sessions: Number(r.sessions), practice: Number(r.practice), exams: Number(r.exams), mabar: Number(r.mabar),
      accuracy: pct(Number(r.correct), Number(r.total)), points: Number(r.points),
      lastAt: r.last_at == null ? null : Number(r.last_at),
    })),
  });
}));

// Detail satu siswa: per subtes + hasil try out mandiri/ujian + hasil mabar + riwayat terbaru
router.get('/:userId', wrap(async (req, res) => {
  const id = toInt(req.params.userId, 0);
  const [users] = await pool.query(
    `SELECT u.id, u.name, u.email, u.is_active, u.last_login_at
       FROM users u WHERE u.id = ? AND u.role = 'siswa'`, [id]
  );
  if (!users.length) throw new HttpError('Siswa tidak ditemukan.', 404);

  const [perSubtest] = await pool.query(
    `SELECT r.subtest_id, COALESCE(s.name, r.subtest_id) AS name, COUNT(*) AS sessions,
            SUM(r.total) AS total, SUM(r.correct) AS correct, MAX(r.points) AS best
       FROM practice_results r LEFT JOIN subtests s ON s.id = r.subtest_id
      WHERE r.user_id = ? GROUP BY r.subtest_id, name ORDER BY name`, [id]
  );
  const [recent] = await pool.query(
    `SELECT r.subtest_id, COALESCE(s.name, r.subtest_id) AS name, r.source, r.total, r.correct, r.wrong, r.points, r.created_at
       FROM practice_results r LEFT JOIN subtests s ON s.id = r.subtest_id
      WHERE r.user_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 40`, [id]
  );

  // Riwayat Try Out Mandiri & Ujian Sekolah siswa ini
  const [attRows] = await pool.query(
    `SELECT a.id, a.exam_id, e.title, e.kind, e.sections, a.status, a.end_reason, a.violations,
            a.started_at, a.finished_at, a.total_questions,
            COALESCE(SUM(s.correct), 0) AS correct,
            COALESCE(SUM(s.wrong), 0) AS wrong,
            COALESCE(SUM(s.points), 0) AS points
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       LEFT JOIN attempt_sections s ON s.attempt_id = a.id
      WHERE a.user_id = ? AND COALESCE(a.end_reason, '') <> 'reset'
      GROUP BY a.id, a.exam_id, e.title, e.kind, e.sections, a.status, a.end_reason, a.violations,
               a.started_at, a.finished_at, a.total_questions
      ORDER BY a.started_at DESC, a.id DESC LIMIT 50`,
    [id]
  );
  const tryouts = attRows.map((a) => {
    const secs = parseJson(a.sections, []);
    const total = Number(a.total_questions) || totalQuestions({ sections: secs });
    const correct = Number(a.correct);
    const wrong = Number(a.wrong);
    return {
      attemptId: a.id, examId: a.exam_id, title: a.title, kind: a.kind,
      status: a.status, endReason: a.end_reason, violations: a.violations || 0,
      total, correct, wrong, blank: Math.max(0, total - correct - wrong),
      points: Number(a.points), score: pct(correct, total),
      startedAt: Number(a.started_at), finishedAt: a.finished_at == null ? null : Number(a.finished_at),
    };
  });

  // Riwayat Mabar (room) siswa ini beserta peringkatnya
  const [roomRows] = await pool.query(
    `SELECT r.id AS room_id, r.code, r.subtest_id, COALESCE(s.name, r.subtest_id) AS subtest_name,
            r.question_ids, r.status AS room_status, r.started_at, r.created_at,
            rp.score, rp.correct, rp.wrong, rp.submitted_at
       FROM room_players rp
       JOIN rooms r ON r.id = rp.room_id
       LEFT JOIN subtests s ON s.id = r.subtest_id
      WHERE rp.user_id = ?
      ORDER BY COALESCE(r.started_at, r.created_at) DESC, r.id DESC LIMIT 50`,
    [id]
  );
  const rankMap = new Map();
  if (roomRows.length) {
    const [allPlayers] = await pool.query(
      'SELECT room_id, user_id, score, correct, submitted_at, joined_at FROM room_players WHERE room_id IN (?)',
      [roomRows.map((r) => r.room_id)]
    );
    const grouped = new Map();
    allPlayers.forEach((p) => {
      if (!grouped.has(p.room_id)) grouped.set(p.room_id, []);
      grouped.get(p.room_id).push(p);
    });
    for (const [rid, plist] of grouped) {
      plist.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.correct !== a.correct) return b.correct - a.correct;
        const ta = a.submitted_at == null ? Infinity : Number(a.submitted_at);
        const tb = b.submitted_at == null ? Infinity : Number(b.submitted_at);
        return ta !== tb ? ta - tb : Number(a.joined_at) - Number(b.joined_at);
      });
      const idx = plist.findIndex((p) => p.user_id === id);
      rankMap.set(rid, { rank: idx >= 0 ? idx + 1 : null, totalPlayers: plist.length });
    }
  }
  const mabars = roomRows.map((r) => {
    const qCount = parseJson(r.question_ids, []).length;
    const rk = rankMap.get(r.room_id) || { rank: null, totalPlayers: 1 };
    return {
      code: r.code, subtestId: r.subtest_id, subtestName: r.subtest_name || r.subtest_id,
      questionCount: qCount, roomStatus: r.room_status,
      submitted: r.submitted_at != null, score: r.score, correct: r.correct, wrong: r.wrong,
      rank: rk.rank, totalPlayers: rk.totalPlayers,
      startedAt: r.started_at == null ? null : Number(r.started_at),
      submittedAt: r.submitted_at == null ? null : Number(r.submitted_at),
    };
  });

  res.json({
    student: {
      id: users[0].id, name: users[0].name, email: users[0].email,
      isActive: !!users[0].is_active,
      lastLoginAt: users[0].last_login_at == null ? null : Number(users[0].last_login_at),
    },
    subtests: perSubtest.map((r) => ({
      subtestId: r.subtest_id, name: r.name, sessions: Number(r.sessions),
      accuracy: pct(Number(r.correct), Number(r.total)), best: Number(r.best),
    })),
    tryouts,
    mabars,
    recent: recent.map((r) => ({
      subtestId: r.subtest_id, name: r.name, source: r.source, total: r.total, correct: r.correct,
      wrong: r.wrong, points: r.points, at: Number(r.created_at),
    })),
  });
}));

module.exports = router;
