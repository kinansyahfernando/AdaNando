// src/modules/results/results.service.js
// Riwayat hasil latihan / try out / ujian / mabar, dipakai halaman "Potensi" (grafik naik-turun).
// Seluruh angka berasal dari penilaian SERVER, bukan dikirim aplikasi.
const { pool } = require('../../config/database');
const { totalQuestions, hasEnded } = require('../exams/exams.shared');

// Poin: benar +4, salah -1, kosong 0
const pointsOf = (correct, wrong) => correct * 4 - wrong;

const addResult = async ({ userId, subtestId, source, attemptId = null, total, correct, wrong, conn = null }) => {
  await (conn || pool).query(
    `INSERT INTO practice_results
       (user_id, subtest_id, source, attempt_id, total, correct, wrong, points, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, subtestId, source, attemptId, total, correct, wrong, pointsOf(correct, wrong), Date.now()]
  );
};

const history = async (user) => {
  // Ambil 1000 terbaru lalu balik urutannya supaya kronologis (lama -> baru)
  const [rows] = await pool.query(
    `SELECT id, subtest_id, source, total, correct, wrong, points, created_at
       FROM practice_results WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1000`,
    [user.id]
  );

  // Riwayat sesi Try Out Mandiri & Ujian yang sudah selesai (untuk grafik & daftar perkembangan skor)
  const [attRows] = await pool.query(
    `SELECT a.id, a.exam_id, e.title, e.kind, e.status AS exam_status, e.end_at, e.result_mode, e.sections,
            a.started_at, a.finished_at, a.end_reason, a.total_questions, a.violations,
            COALESCE(SUM(s.correct), 0) AS correct,
            COALESCE(SUM(s.wrong), 0) AS wrong,
            COALESCE(SUM(s.points), 0) AS points
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       LEFT JOIN attempt_sections s ON s.attempt_id = a.id
      WHERE a.user_id = ? AND a.status = 'finished' AND COALESCE(a.end_reason, '') <> 'reset'
      GROUP BY a.id, a.exam_id, e.title, e.kind, e.status, e.end_at, e.result_mode, e.sections,
               a.started_at, a.finished_at, a.end_reason, a.total_questions, a.violations
      ORDER BY COALESCE(a.finished_at, a.started_at) DESC, a.id DESC
      LIMIT 100`,
    [user.id]
  );

  const tryouts = attRows.map((a) => {
    const examObj = { status: a.exam_status, endAt: a.end_at == null ? null : Number(a.end_at) };
    const resultMode = a.result_mode || 'score';
    const visible = resultMode !== 'hidden' && (resultMode !== 'after_end' || hasEnded(examObj));
    let fallbackTotal = 0;
    try {
      const secs = typeof a.sections === 'string' ? JSON.parse(a.sections) : (a.sections || []);
      fallbackTotal = totalQuestions({ sections: secs });
    } catch (_) { /* abaikan */ }
    const total = Number(a.total_questions) || fallbackTotal;
    const correct = Number(a.correct);
    const wrong = Number(a.wrong);
    const points = Number(a.points);
    return {
      attemptId: a.id,
      examId: a.exam_id,
      title: a.title,
      kind: a.kind,
      endReason: a.end_reason || null,
      violations: a.violations || 0,
      startedAt: Number(a.started_at),
      finishedAt: a.finished_at == null ? null : Number(a.finished_at),
      resultVisible: visible,
      total,
      correct: visible ? correct : null,
      wrong: visible ? wrong : null,
      points: visible ? points : null,
      score: visible ? (total ? Math.round((correct / total) * 1000) / 10 : 0) : null,
    };
  });

  return {
    items: rows.reverse().map((r) => ({
      id: r.id, subtestId: r.subtest_id, source: r.source, total: r.total,
      correct: r.correct, wrong: r.wrong, blank: r.total - r.correct - r.wrong,
      points: r.points, createdAt: Number(r.created_at),
    })),
    tryouts,
  };
};

module.exports = { pointsOf, addResult, history };
