// Uji integrasi end-to-end. Jalankan:  npm test
// Membuat akun dan data uji sementara berpenanda timestamp, lalu membersihkannya kembali di akhir.
require('dotenv').config();
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
process.env.SINGLE_SESSION = 'true';
const env = require('../src/config/env');
const app = require('../src/app');
const { pool } = require('../src/config/database');

let base = '';
let passed = 0;
const ok = (name) => { passed++; console.log('  ✓', name); };

async function call(method, routePath, { token, body } = {}) {
  const res = await fetch(base + routePath, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* csv dsb */ }
  return { status: res.status, json, text };
}
const login = async (id, password) => (await call('POST', '/api/v1/auth/login', { body: { identifier: id, password } }));

(async () => {
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const createdUserIds = [];
  const createdExamIds = [];
  const createdQuestionIds = [];
  const createdAttemptIds = [];
  const createdRoomCodes = [];
  const createdAnnouncementIds = [];
  const createdExportIds = [];
  const createdUploadUrls = [];
  const createdEmails = [];

  const trackUpload = (u) => { if (u) createdUploadUrls.push(u); };

  try {
    const bcrypt = require('bcryptjs');
    const mkUser = async (name, email, role, pass = 'Staf12345') => {
      const cleanEmail = email.toLowerCase();
      createdEmails.push(cleanEmail);
      const [ins] = await pool.query(
        'INSERT INTO users (name,email,password,role,must_change_password,is_active,created_ms) VALUES (?,?,?,?,0,1,?)',
        [name, cleanEmail, await bcrypt.hash(pass, 10), role, Date.now()]
      );
      createdUserIds.push(ins.insertId);
      return (await login(cleanEmail, pass)).json;
    };

    console.log('AUTH');
    const guruEmail = `guru_${stamp}@x.id`;
    const adminEmail = `admintes_${stamp}@x.id`;
    const guru = await mkUser('Guru Tes', guruEmail, 'guru', 'Guru12345');
    assert.ok(guru.token); ok('login guru');

    let r = await login(guruEmail, 'salah');
    assert.equal(r.status, 401); ok('password salah ditolak');

    const adm = await call('POST', '/api/v1/admin/users', { token: guru.token, body: { name: 'x', email: `x_${stamp}@x.id` } });
    assert.equal(adm.status, 403); ok('guru tidak bisa membuat akun (admin only)');

    const admin = await mkUser('Admin Tes', adminEmail, 'admin', 'Admin12345');
    assert.ok(admin.token); ok('login admin');

    console.log('SISWA & IMPOR');
    const budiEmail = `budi_${stamp}@x.id`;
    const sariEmail = `sari_${stamp}@x.id`;
    const lainEmail = `lain_${stamp}@x.id`;
    const imp = (await call('POST', '/api/v1/admin/users/import', {
      token: admin.token,
      body: {
        rows: [
          { nama: 'Budi Tes', email: budiEmail },
          { nama: 'Sari Tes', email: sariEmail },
          { nama: 'Orang Lain', email: lainEmail },
          { nama: '', email: 'bukan-email' },
        ],
      },
    })).json;
    assert.equal(imp.created.length, 3); assert.equal(imp.errors.length, 1); ok('impor CSV: 3 sukses, 1 gagal tercatat');
    const [budi, sari, lain] = imp.created;
    for (const c of imp.created) createdEmails.push(c.email);
    const [stuRows] = await pool.query('SELECT id FROM users WHERE email IN (?)', [[budi.email, sari.email, lain.email]]);
    stuRows.forEach((row) => createdUserIds.push(row.id));

    r = await login(budi.email, budi.password);
    assert.equal(r.status, 200); assert.equal(r.json.user.mustChangePassword, true); ok('login siswa pakai email');
    let tokB = r.json.token;
    r = await call('GET', '/api/v1/exams', { token: tokB });
    assert.equal(r.status, 403); assert.equal(r.json.code, 'MUST_CHANGE_PASSWORD'); ok('wajib ganti password dulu');
    r = await call('POST', '/api/v1/auth/change-password', { token: tokB, body: { oldPassword: budi.password, newPassword: 'abc' } });
    assert.equal(r.status, 400); ok('kebijakan password ditegakkan');
    r = await call('POST', '/api/v1/auth/change-password', { token: tokB, body: { oldPassword: budi.password, newPassword: 'Rahasia123' } });
    assert.equal(r.status, 200); tokB = r.json.token; ok('ganti password berhasil');

    // sesi tunggal
    const second = (await login(budi.email, 'Rahasia123')).json;
    r = await call('GET', '/api/v1/exams', { token: tokB });
    assert.equal(r.status, 401); assert.equal(r.json.code, 'SESSION_REPLACED'); ok('login di perangkat lain mengeluarkan sesi lama');
    tokB = second.token;

    // kunci akun
    for (let i = 0; i < 5; i++) await login(lain.email, 'salahsalah1');
    r = await login(lain.email, lain.password);
    assert.equal(r.status, 423); ok('akun terkunci setelah 5 kali salah');
    const lainId = (await pool.query('SELECT id FROM users WHERE email = ?', [lain.email]))[0][0].id;
    await call('POST', `/api/v1/admin/users/${lainId}/unlock`, { token: admin.token });
    r = await login(lain.email, lain.password);
    assert.equal(r.status, 200); ok('admin dapat membuka kunci akun');

    // Sari
    let tokS = (await login(sari.email, sari.password)).json.token;
    tokS = (await call('POST', '/api/v1/auth/change-password', { token: tokS, body: { oldPassword: sari.password, newPassword: 'Sari12345' } })).json.token;

    console.log('BANK SOAL');
    const subs = (await call('GET', '/api/v1/admin/questions?limit=500', { token: admin.token })).json;
    assert.ok(subs.total >= 21); ok('bank soal terbaca (' + subs.total + ')');
    r = await call('POST', '/api/v1/admin/questions', { token: admin.token, body: { subtestId: 'pu', text: 'x', options: ['a', 'a'], correctIndex: 0 } });
    assert.equal(r.status, 400); ok('opsi kembar ditolak');

    // soal khusus ujian
    const ids = [];
    for (let i = 0; i < 4; i++) {
      r = await call('POST', '/api/v1/admin/questions', {
        token: admin.token,
        body: {
          subtestId: 'pu', text: `Soal uji ${stamp} nomor ${i}`, options: ['A' + i, 'B' + i, 'C' + i, 'D' + i],
          correctIndex: i % 4, usage: 'ujian', explanation: 'pembahasan ' + i,
        },
      });
      assert.equal(r.status, 201); ids.push(r.json.id); createdQuestionIds.push(r.json.id);
    }
    r = await call('POST', '/api/v1/admin/questions', {
      token: admin.token,
      body: { subtestId: 'pu', text: 'soal latihan saja ' + stamp, options: ['p', 'q'], correctIndex: 0, usage: 'latihan' },
    });
    assert.equal(r.status, 201);
    const latihanId = r.json.id; createdQuestionIds.push(latihanId);
    ok('soal ujian & latihan dibuat');

    console.log('UJIAN SEKOLAH');
    r = await call('POST', '/api/v1/admin/exams', { token: admin.token, body: { title: 'x', sections: [{ subtestId: 'pu', minutes: 10, questionIds: [latihanId] }] } });
    assert.equal(r.status, 400); ok('soal "latihan saja" tidak boleh masuk ujian (cegah kebocoran kunci)');

    r = await call('POST', '/api/v1/admin/exams', {
      token: admin.token,
      body: {
        title: 'Ulangan Tes ' + stamp, maxViolations: 2, maxAttempts: 1, resultMode: 'score',
        sections: [{ subtestId: 'pu', minutes: 10, questionIds: ids }],
      },
    });
    assert.equal(r.status, 201); const examId = r.json.id; createdExamIds.push(examId); ok('ujian dibuat (draft)');
    const exam = (await call('GET', '/api/v1/admin/exams/' + examId, { token: admin.token })).json;
    const examToken = exam.accessToken; assert.ok(examToken && examToken.length === 6); ok('token ujian dibuat otomatis');

    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokB, body: { token: examToken } });
    assert.equal(r.status, 409); ok('ujian draft tidak bisa dimulai');
    await call('POST', `/api/v1/admin/exams/${examId}/status`, { token: admin.token, body: { status: 'published' } });

    r = await call('GET', '/api/v1/exams', { token: tokB });
    assert.ok(r.json.items.some((e) => e.id === examId)); ok('ujian muncul di daftar siswa');

    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokB, body: { token: 'SALAH1' } });
    assert.equal(r.status, 403); ok('token salah ditolak');
    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokB, body: { token: examToken.toLowerCase() } });
    assert.equal(r.status, 200); const attId = r.json.attempt.id; createdAttemptIds.push(attId);
    assert.equal(r.json.result, null); ok('ujian dimulai, hasil belum terlihat');

    r = await call('GET', `/api/v1/attempts/${attId}/section`, { token: tokB });
    assert.equal(r.status, 200);
    const sec = r.json;
    assert.equal(sec.questions.length, 4);
    const raw = JSON.stringify(sec);
    assert.ok(!/correct/i.test(raw) && !/explanation|pembahasan/i.test(raw)); ok('soal dikirim TANPA kunci & pembahasan');

    r = await call('GET', `/api/v1/attempts/${attId}/review`, { token: tokB });
    assert.equal(r.status, 403); ok('pembahasan terkunci selama ujian');
    r = await call('GET', `/api/v1/attempts/${attId}`, { token: tokS });
    assert.equal(r.status, 403); ok('siswa lain tidak bisa membuka percobaan orang lain');
    r = await call('GET', `/api/v1/attempts/${attId}/section`, { token: tokS });
    assert.equal(r.status, 403); ok('siswa lain tidak bisa mengambil soal orang lain');

    // Jawab: 3 benar (soal 0-2), 1 salah (soal 3). Kunci dicari lewat teks soal.
    const keyByText = new Map();
    for (let i = 0; i < 4; i++) keyByText.set(`Soal uji ${stamp} nomor ${i}`, `${'ABCD'[i % 4]}${i}`);
    const answers = {};
    sec.questions.forEach((q, pos) => {
      const i = Number(q.text.split('nomor ')[1]);
      const rightText = keyByText.get(q.text);
      const rightIdx = q.options.indexOf(rightText);
      answers[pos] = i === 3 ? (rightIdx + 1) % 4 : rightIdx;
    });
    r = await call('PUT', `/api/v1/attempts/${attId}/answers`, { token: tokB, body: { sectionIndex: 0, answers } });
    assert.equal(r.status, 200); assert.equal(r.json.saved, 4); ok('autosave jawaban');
    r = await call('GET', `/api/v1/attempts/${attId}/section`, { token: tokB });
    assert.deepEqual(r.json.answers, answers); ok('jawaban tersimpan di server & bisa dilanjutkan (urutan acak konsisten)');
    assert.deepEqual(r.json.questions.map((q) => q.text), sec.questions.map((q) => q.text)); ok('urutan soal tetap sama setelah dimuat ulang');

    // dua siswa mendapat urutan berbeda (acak per siswa)
    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokS, body: { token: examToken } });
    assert.equal(r.status, 200);
    const sariAtt = r.json.attempt.id; createdAttemptIds.push(sariAtt);
    const secS = (await call('GET', `/api/v1/attempts/${sariAtt}/section`, { token: tokS })).json;
    const sameOrder = JSON.stringify(secS.questions) === JSON.stringify(sec.questions);
    console.log('    (urutan sama antar siswa? ' + sameOrder + ' - kemungkinan kecil, acak)');

    // Pelanggaran: batas 2
    r = await call('POST', `/api/v1/attempts/${attId}/violation`, { token: tokB, body: { type: 'tab_hidden', sectionIndex: 0, answers } });
    assert.equal(r.json.ended, false); assert.equal(r.json.attempt.violations, 1); ok('pelanggaran #1 dicatat (peringatan)');
    r = await call('POST', `/api/v1/attempts/${attId}/violation`, { token: tokB, body: { type: 'window_blur' } });
    assert.equal(r.json.attempt.violations, 1); ok('event kembar dalam 2,5 detik tidak dihitung dua kali');
    await new Promise((res) => setTimeout(res, 2600));
    r = await call('POST', `/api/v1/attempts/${attId}/violation`, { token: tokB, body: { type: 'copy' } });
    assert.equal(r.json.attempt.violations, 1); ok('copy hanya dicatat, tidak menambah hitungan');
    r = await call('POST', `/api/v1/attempts/${attId}/violation`, { token: tokB, body: { type: 'fullscreen_exit', sectionIndex: 0, answers } });
    assert.equal(r.json.ended, true); assert.equal(r.json.attempt.endReason, 'violation'); ok('pelanggaran #2 = ujian diakhiri server');
    assert.equal(r.json.result.correct, 3); assert.equal(r.json.result.wrong, 1); assert.equal(r.json.result.points, 11); ok('nilai dihitung server: 3 benar, 1 salah, 11 poin');

    r = await call('PUT', `/api/v1/attempts/${attId}/answers`, { token: tokB, body: { sectionIndex: 0, answers: { 0: 0 } } });
    assert.equal(r.status, 409); ok('tidak bisa mengubah jawaban setelah selesai');
    r = await call('GET', `/api/v1/attempts/${attId}/review`, { token: tokB });
    assert.equal(r.status, 403); assert.equal(r.json.code, 'REVIEW_LOCKED'); ok('pembahasan (mode "score") terkunci sampai ujian ditutup');

    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokB, body: { token: examToken } });
    assert.equal(r.status, 409); ok('percobaan kedua ditolak (maxAttempts=1)');

    console.log('PEMANTAUAN & HASIL');
    r = await call('GET', `/api/v1/admin/exams/${examId}/monitor`, { token: guru.token });
    assert.equal(r.json.summary.running, 1); assert.equal(r.json.summary.finished, 1); assert.equal(r.json.summary.withViolations, 1); ok('monitor: 1 mengerjakan, 1 selesai, 1 melanggar');
    r = await call('POST', `/api/v1/admin/exams/${examId}/attempts/${sariAtt}/extend`, { token: guru.token, body: { minutes: 5 } });
    assert.equal(r.status, 200); ok('guru menambah waktu siswa');

    // Sari kumpulkan semua benar
    const ansS = {};
    secS.questions.forEach((q, pos) => { ansS[pos] = q.options.indexOf(keyByText.get(q.text)); });
    r = await call('POST', `/api/v1/attempts/${sariAtt}/submit-section`, { token: tokS, body: { sectionIndex: 0, answers: ansS } });
    assert.equal(r.json.attempt.status, 'finished'); assert.equal(r.json.result.correct, 4); assert.equal(r.json.result.score, 100); ok('siswa mengumpulkan: 4/4 benar, nilai 100');
    r = await call('POST', `/api/v1/attempts/${sariAtt}/submit-section`, { token: tokS, body: { sectionIndex: 0, answers: { 0: 0 } } });
    assert.equal(r.json.result.correct, 4); ok('kirim ulang tidak mengubah nilai (idempoten)');
    const [[cnt]] = await pool.query('SELECT COUNT(*) n FROM attempt_sections WHERE attempt_id=?', [sariAtt]); assert.equal(cnt.n, 1); ok('nilai subtes hanya tersimpan sekali');

    r = await call('GET', `/api/v1/admin/exams/${examId}/results`, { token: guru.token });
    assert.equal(r.json.items[0].name, 'Sari Tes'); assert.equal(r.json.items[0].rank, 1); assert.equal(r.json.stats.finished, 2); ok('peringkat hasil benar');
    r = await call('GET', `/api/v1/admin/exams/${examId}/results.csv`, { token: guru.token });
    const bytes = new Uint8Array(await (await fetch(base + `/api/v1/admin/exams/${examId}/results.csv`, { headers: { Authorization: 'Bearer ' + guru.token } })).arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]); assert.ok(r.text.includes('Sari Tes')); ok('ekspor CSV (UTF-8 BOM, aman Excel)');
    r = await call('GET', `/api/v1/admin/exams/${examId}/analysis`, { token: guru.token });
    assert.ok(r.json.items.length === 4); ok('analisis butir soal');

    r = await call('POST', `/api/v1/admin/exams/${examId}/status`, { token: admin.token, body: { status: 'closed' } });
    r = await call('GET', `/api/v1/attempts/${attId}/review`, { token: tokB });
    assert.equal(r.status, 200); assert.equal(r.json.sections[0].items.length, 4);
    assert.ok(r.json.sections[0].items.every((i) => i.explanation.startsWith('pembahasan'))); ok('setelah ujian ditutup, pembahasan terbuka');
    const wrongOne = r.json.sections[0].items.filter((i) => i.chosen !== i.correct);
    assert.equal(wrongOne.length, 1); ok('kunci pembahasan konsisten dengan acakan opsi siswa');

    r = await call('POST', `/api/v1/admin/exams/${examId}/attempts/${attId}/reset`, { token: guru.token });
    r = await call('POST', `/api/v1/exams/${examId}/start`, { token: tokB, body: { token: examToken } });
    assert.equal(r.status, 409); ok('ujian ditutup: tidak bisa dimulai lagi');
    r = await call('DELETE', `/api/v1/admin/exams/${examId}`, { token: admin.token });
    assert.equal(r.status, 409); ok('ujian yang sudah dikerjakan tidak bisa dihapus tanpa konfirmasi');

    console.log('WAKTU HABIS (dikerjakan di server)');
    r = await call('POST', '/api/v1/admin/exams', {
      token: admin.token,
      body: {
        title: 'Cepat ' + stamp, maxAttempts: 0, useToken: false,
        sections: [{ subtestId: 'pu', minutes: 1, questionIds: ids }, { subtestId: 'pu', minutes: 1, questionIds: ids }],
      },
    });
    const ex2 = r.json.id; createdExamIds.push(ex2);
    await call('POST', `/api/v1/admin/exams/${ex2}/status`, { token: admin.token, body: { status: 'published' } });
    r = await call('POST', `/api/v1/exams/${ex2}/start`, { token: tokB, body: {} });
    assert.equal(r.status, 200); const att2 = r.json.attempt.id; createdAttemptIds.push(att2);
    const s2 = (await call('GET', `/api/v1/attempts/${att2}/section`, { token: tokB })).json;
    const a2 = {}; s2.questions.forEach((q, pos) => { a2[pos] = q.options.indexOf(keyByText.get(q.text)); });
    await call('PUT', `/api/v1/attempts/${att2}/answers`, { token: tokB, body: { sectionIndex: 0, answers: a2 } });
    // Geser waktu mulai ke belakang 3 menit (simulasi HP mati / klien offline)
    await pool.query('UPDATE exam_attempts SET section_started_at = section_started_at - 180000 WHERE id = ?', [att2]);
    r = await call('GET', `/api/v1/attempts/${att2}`, { token: tokB });
    assert.equal(r.json.attempt.status, 'finished'); assert.equal(r.json.attempt.endReason, 'timeout');
    assert.equal(r.json.result.sections[0].correct, 4); assert.equal(r.json.result.sections[1].correct, 0); ok('waktu habis: subtes terjawab dinilai otomatis, subtes berikutnya kosong');

    console.log('HAPUS UJIAN YANG SUDAH DIKERJAKAN');
    r = await call('DELETE', `/api/v1/admin/exams/${ex2}`, { token: admin.token });
    assert.equal(r.status, 409); assert.equal(r.json.code, 'HAS_ATTEMPTS'); ok('tanpa konfirmasi: ditolak dan diberi tahu jumlah percobaan');
    r = await call('DELETE', `/api/v1/admin/exams/${ex2}?force=1`, { token: guru.token });
    assert.equal(r.status, 403); ok('guru tidak boleh menghapus ujian yang sudah dikerjakan');
    const [[before]] = await pool.query('SELECT COUNT(*) n FROM practice_results WHERE attempt_id = ?', [att2]); assert.ok(before.n > 0);
    r = await call('DELETE', `/api/v1/admin/exams/${ex2}?force=1`, { token: admin.token });
    assert.equal(r.status, 200); assert.ok(r.json.attemptsDeleted >= 1); ok('admin + konfirmasi: ujian terhapus');
    const [[left]] = await pool.query(
      'SELECT (SELECT COUNT(*) FROM exams WHERE id = ?) e, (SELECT COUNT(*) FROM exam_attempts WHERE exam_id = ?) a, (SELECT COUNT(*) FROM attempt_sections WHERE attempt_id = ?) s, (SELECT COUNT(*) FROM practice_results WHERE attempt_id = ?) p',
      [ex2, ex2, att2, att2]
    );
    assert.deepEqual([left.e, left.a, left.s, left.p], [0, 0, 0, 0]); ok('ujian, percobaan, nilai bagian, dan riwayat Potensi-nya ikut bersih');
    r = await call('GET', '/api/v1/auth/me', { token: tokB }); assert.equal(r.status, 200); ok('siswa dan akunnya tidak ikut terhapus');

    console.log('TRY OUT MANDIRI: ACAK PER PERANGKAT & NOL TOLERANSI');
    const [[{ id: tryId }]] = await pool.query("SELECT id FROM exams WHERE kind = 'tryout'");
    r = await call('GET', '/api/v1/exams', { token: tokB });
    const tryItem = r.json.items.find((e) => e.id === tryId);
    assert.equal(tryItem.totalQuestions, 160); ok('Try Out Mandiri penuh 160 soal (bank soal cukup untuk semua subtes)');
    const sA = await call('POST', `/api/v1/exams/${tryId}/start`, { token: tokB, body: {} });
    const sB = await call('POST', `/api/v1/exams/${tryId}/start`, { token: tokS, body: {} });
    assert.equal(sA.status, 200); assert.equal(sB.status, 200);
    createdAttemptIds.push(sA.json.attempt.id, sB.json.attempt.id);
    assert.deepEqual(sA.json.exam.sections.map((x) => x.id), sB.json.exam.sections.map((x) => x.id)); ok('urutan subtes sama untuk semua perangkat');
    const qa = (await call('GET', `/api/v1/attempts/${sA.json.attempt.id}/section`, { token: tokB })).json;
    const qb = (await call('GET', `/api/v1/attempts/${sB.json.attempt.id}/section`, { token: tokS })).json;
    assert.equal(qa.subtest.id, 'pu'); assert.equal(qb.subtest.id, 'pu');
    const ta = qa.questions.map((x) => x.text); const tb = qb.questions.map((x) => x.text);
    assert.equal(new Set(ta).size, ta.length); ok('tidak ada soal berulang dalam satu bagian');
    assert.notDeepEqual(ta, tb); ok('soal / urutan soal berbeda antar perangkat');
    const common = ta.filter((t) => tb.includes(t));
    const optDiff = common.some((t) => JSON.stringify(qa.questions[ta.indexOf(t)].options) !== JSON.stringify(qb.questions[tb.indexOf(t)].options));
    assert.ok(common.length === 0 || optDiff); ok('urutan pilihan jawaban A-E berbeda antar perangkat (' + common.length + ' soal sama diperiksa)');
    assert.equal(sA.json.exam.sections.reduce((n, x) => n + x.questions, 0), 160); ok('tiap peserta menerima 160 soal tanpa pengulangan di dalam satu bagian');
    assert.equal(sA.json.exam.sections[0].questions, qa.questions.length); ok('jumlah soal di status = jumlah soal yang diterima');
    r = await call('POST', `/api/v1/attempts/${sA.json.attempt.id}/violation`, { token: tokB, body: { type: 'tab_hidden', sectionIndex: 0, answers: {} } });
    assert.equal(r.json.ended, true); assert.equal(r.json.attempt.endReason, 'violation'); ok('Try Out: SATU pelanggaran langsung mengakhiri ujian (nol toleransi)');
    r = await call('POST', `/api/v1/attempts/${sB.json.attempt.id}/finish`, { token: tokS, body: { sectionIndex: 0, answers: {} } });
    assert.equal(r.json.attempt.status, 'finished'); ok('peserta lain keluar normal');

    console.log('PELANGGARAN TERTUNDA (HP offline) TIDAK MENGHAPUS JAWABAN');
    r = await call('POST', '/api/v1/admin/exams', { token: admin.token, body: { title: 'Offline ' + stamp, useToken: false, maxAttempts: 0, maxViolations: 5, sections: [{ subtestId: 'pu', minutes: 5, questionIds: ids }] } });
    const exOff = r.json.id; createdExamIds.push(exOff);
    await call('POST', `/api/v1/admin/exams/${exOff}/status`, { token: admin.token, body: { status: 'published' } });
    r = await call('POST', `/api/v1/exams/${exOff}/start`, { token: tokS, body: {} }); const attOff = r.json.attempt.id; createdAttemptIds.push(attOff);
    const offSec = (await call('GET', `/api/v1/attempts/${attOff}/section`, { token: tokS })).json;
    await call('PUT', `/api/v1/attempts/${attOff}/answers`, { token: tokS, body: { sectionIndex: 0, answers: { 0: 1, 2: 0 } } });
    r = await call('POST', `/api/v1/attempts/${attOff}/violation`, { token: tokS, body: { type: 'tab_hidden', sectionIndex: -1, answers: {} } });
    assert.equal(r.status, 200); assert.equal(r.json.attempt.violations, 1);
    r = await call('GET', `/api/v1/attempts/${attOff}/section`, { token: tokS });
    assert.deepEqual(r.json.answers, { 0: 1, 2: 0 }); assert.equal(offSec.questions.length, r.json.questions.length);
    ok('laporan pelanggaran yang tertunda dihitung, tetapi jawaban tersimpan tidak tertimpa');
    await call('POST', `/api/v1/attempts/${attOff}/finish`, { token: tokS, body: { sectionIndex: 0, answers: {} } });

    console.log('LATIHAN & ROOM');
    r = await call('GET', '/api/v1/practice/questions?subtestId=pu&count=50', { token: tokB });
    assert.ok(r.json.items.length > 0); assert.ok(!/correct|explanation/i.test(JSON.stringify(r.json.items))); ok('soal latihan tanpa kunci');
    assert.ok(!r.json.items.some((q) => ids.includes(q.id))); ok('soal khusus ujian TIDAK muncul di latihan');
    r = await call('POST', '/api/v1/practice/check', { token: tokB, body: { questionId: ids[0], chosenIndex: 0 } });
    assert.equal(r.status, 404); ok('kunci soal ujian tidak bisa diambil lewat endpoint latihan');
    r = await call('POST', '/api/v1/practice/check', { token: tokB, body: { questionId: latihanId, chosenIndex: 0 } });
    assert.equal(r.json.correct, true); ok('periksa jawaban latihan oleh server');
    r = await call('POST', '/api/v1/practice/finish', { token: tokB, body: { answers: [{ questionId: latihanId, chosenIndex: 1 }, { questionId: ids[0], chosenIndex: 0 }] } });
    assert.equal(r.json.total, 1); assert.equal(r.json.wrong, 1); ok('hasil latihan dinilai server (soal ujian diabaikan)');
    r = await call('GET', '/api/v1/results/history', { token: tokB });
    assert.ok(r.json.items.length >= 2); ok('riwayat Potensi terisi');

    r = await call('POST', '/api/v1/rooms', { token: tokB, body: { subtestId: 'pu', count: 3, durationSeconds: 120 } });
    assert.equal(r.status, 200); const code = r.json.room.code; createdRoomCodes.push(code);
    await call('POST', '/api/v1/rooms/join', { token: tokS, body: { code } });
    r = await call('GET', `/api/v1/rooms/${code}/questions`, { token: tokB });
    assert.equal(r.status, 409); ok('soal room tidak bisa diambil sebelum dimulai');
    await call('POST', `/api/v1/rooms/${code}/start`, { token: tokB });
    const rq = (await call('GET', `/api/v1/rooms/${code}/questions`, { token: tokB })).json.items;
    assert.ok(rq.length > 0 && !/correct/i.test(JSON.stringify(rq))); ok('soal room tanpa kunci');
    r = await call('POST', `/api/v1/rooms/${code}/submit`, { token: tokB, body: { answers: Object.fromEntries(rq.map((q) => [String(q.id), 0])), correct: 999, wrong: 0 } });
    assert.equal(r.status, 200); ok('klaim skor dari klien diabaikan');
    r = await call('GET', `/api/v1/rooms/${code}/review`, { token: tokB });
    assert.equal(r.status, 403); ok('pembahasan room terkunci sebelum semua selesai');
    await call('POST', `/api/v1/rooms/${code}/submit`, { token: tokS, body: { answers: {} } });
    r = await call('GET', `/api/v1/rooms/${code}`, { token: tokB });
    assert.equal(r.json.room.status, 'finished');
    assert.ok(r.json.players.every((p) => p.score <= rq.length * 4)); ok('skor room dihitung server');
    r = await call('GET', `/api/v1/rooms/${code}/review`, { token: tokB });
    assert.equal(r.status, 200); ok('pembahasan room terbuka setelah selesai');

    // Hasil mabar tercatat ke Potensi siswa + riwayat tryout tersedia di /results/history
    r = await call('GET', '/api/v1/results/history', { token: tokB });
    assert.ok(r.json.items.some((x) => x.source === 'mabar'));
    assert.ok(Array.isArray(r.json.tryouts) && r.json.tryouts.length >= 1); ok('riwayat mabar & tryout muncul di Potensi siswa');

    // Pemantauan & hasil room mabar di admin (khusus admin)
    r = await call('GET', '/api/v1/admin/rooms', { token: admin.token });
    assert.equal(r.status, 200);
    assert.ok(r.json.items.some((rm) => rm.code === code)); ok('admin dapat melihat daftar room mabar');
    r = await call('GET', `/api/v1/admin/rooms/${code}`, { token: admin.token });
    assert.equal(r.status, 200);
    assert.equal(r.json.room.code, code);
    assert.equal(r.json.players.length, 2); ok('admin dapat memantau peserta & skor room mabar');
    r = await call('GET', '/api/v1/admin/rooms', { token: guru.token });
    assert.equal(r.status, 403); ok('guru ditolak mengakses menu pantau room mabar (khusus admin)');

    r = await call('GET', '/api/v1/admin/potensi?q=Budi', { token: guru.token });
    assert.ok(r.json.items.length >= 1 && r.json.items[0].sessions >= 1 && r.json.items[0].mabar >= 1); ok('potensi: ringkasan siswa untuk guru/admin mencakup mabar');
    r = await call('GET', `/api/v1/admin/potensi/${r.json.items[0].userId}`, { token: guru.token });
    assert.ok(r.json.subtests.length >= 1 && r.json.recent.length >= 1);
    assert.ok(Array.isArray(r.json.tryouts) && r.json.tryouts.length >= 1);
    assert.ok(Array.isArray(r.json.mabars) && r.json.mabars.some((m) => m.code === code)); ok('profil potensi siswa memuat subtes, tryout mandiri, mabar, & riwayat');
    r = await call('GET', '/api/v1/admin/potensi', { token: tokB });
    assert.equal(r.status, 403); ok('siswa tidak bisa membuka data potensi siswa lain');

    console.log('INPUT SOAL DENGAN GAMBAR (multipart) & IMPOR EXCEL + ZIP');
    const AdmZip = require('adm-zip');
    const ExcelJS = require('exceljs');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const mp = async (method, routePath, token, data, files = {}) => {
      const fd = new FormData();
      fd.append('data', JSON.stringify(data));
      for (const [k, v] of Object.entries(files)) fd.append(k, new Blob([v.buf]), v.name);
      const res = await fetch(base + routePath, { method, headers: { Authorization: 'Bearer ' + token }, body: fd });
      let json = null; try { json = await res.json(); } catch (_) { /* kosong */ }
      return { status: res.status, json };
    };
    const base0 = { subtestId: 'pu', text: `Perhatikan gambar ${stamp}. Mana yang kubus?`, options: ['Opsi A', 'Opsi B', '', 'Opsi D'], correctIndex: 2, usage: 'ujian', explanation: 'Kubus punya 6 sisi sama.' };
    r = await mp('POST', '/api/v1/admin/questions/multipart', guru.token, base0, { questionImage: { buf: PNG, name: 'soal.png' }, optionImage0: { buf: PNG, name: 'a.png' }, optionImage2: { buf: PNG, name: 'c.png' } });
    assert.equal(r.status, 201, JSON.stringify(r.json)); const imgQ = r.json;
    createdQuestionIds.push(imgQ.id);
    trackUpload(imgQ.imageUrl);
    (imgQ.optionImages || []).forEach(trackUpload);

    assert.ok(/^\/uploads\/questions\/\d{4}\/\d{2}\/[0-9a-f]{24}\.png$/.test(imgQ.imageUrl)); ok('soal + gambar tersimpan di /uploads (nama acak)');
    assert.ok(imgQ.optionImages[0] && !imgQ.optionImages[1] && imgQ.optionImages[2] && !imgQ.optionImages[3]); ok('gambar pilihan A dan C terpasang di indeks yang benar');
    const fileRes = await fetch(base + imgQ.imageUrl);
    assert.equal(fileRes.status, 200); assert.equal(fileRes.headers.get('content-type'), 'image/png'); assert.equal(fileRes.headers.get('x-content-type-options'), 'nosniff'); ok('gambar disajikan sebagai URL statis (image/png)');
    r = await call('GET', '/api/v1/admin/questions/' + imgQ.id, { token: guru.token });
    assert.equal(r.json.imageUrl, imgQ.imageUrl); assert.equal(r.json.options[2], ''); ok('soal terbaca kembali lengkap dengan URL gambar (pilihan khusus-gambar bernilai kosong)');

    r = await mp('POST', '/api/v1/admin/questions/multipart', guru.token, base0, { questionImage: { buf: Buffer.from('<?php echo 1; ?> bukan gambar sama sekali'), name: 'kuis.png' } });
    assert.equal(r.status, 400); ok('berkas palsu bernama .png ditolak (cek isi file, bukan nama)');
    r = await mp('POST', '/api/v1/admin/questions/multipart', guru.token, base0, { questionImage: { buf: Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024 + 10)]), name: 'besar.png' } });
    assert.equal(r.status, 413); ok('gambar lebih dari 3 MB ditolak');
    r = await mp('POST', '/api/v1/admin/questions/multipart', guru.token, { ...base0, options: ['x', ''], correctIndex: 0 }, {});
    assert.equal(r.status, 400); ok('pilihan tanpa teks DAN tanpa gambar ditolak');
    r = await mp('POST', '/api/v1/admin/questions/multipart', tokB, base0, {});
    assert.equal(r.status, 403); ok('siswa tidak bisa mengunggah soal');

    // ubah: ganti gambar soal, hapus gambar A -> file lama terhapus dari disk
    const oldQ = imgQ.imageUrl; const oldA = imgQ.optionImages[0];
    r = await mp('PUT', `/api/v1/admin/questions/${imgQ.id}/multipart`, guru.token, { ...base0, removeOptionImages: [0] }, { questionImage: { buf: PNG, name: 'baru.png' } });
    assert.equal(r.status, 200); assert.notEqual(r.json.imageUrl, oldQ); assert.equal(r.json.optionImages[0], null); assert.ok(r.json.optionImages[2]);
    trackUpload(r.json.imageUrl);
    assert.equal((await fetch(base + oldQ)).status, 404); assert.equal((await fetch(base + oldA)).status, 404); ok('ubah soal: gambar diganti/dihapus, file lama ikut terhapus; gambar C dipertahankan');

    // siswa menerima gambar sesuai urutan acak
    const [imgOpts] = [r.json.optionImages];
    r = await call('POST', '/api/v1/admin/exams', { token: admin.token, body: { title: 'Gambar ' + stamp, useToken: false, maxAttempts: 0, sections: [{ subtestId: 'pu', minutes: 5, questionIds: [imgQ.id] }] } });
    const exImg = r.json.id; createdExamIds.push(exImg);
    await call('POST', `/api/v1/admin/exams/${exImg}/status`, { token: admin.token, body: { status: 'published' } });
    r = await call('POST', `/api/v1/exams/${exImg}/start`, { token: tokB, body: {} });
    createdAttemptIds.push(r.json.attempt.id);
    const secImg = (await call('GET', `/api/v1/attempts/${r.json.attempt.id}/section`, { token: tokB })).json.questions[0];
    assert.ok(secImg.imageUrl); assert.equal(secImg.options.length, secImg.optionImages.length);
    const ci = secImg.options.indexOf(''); assert.equal(secImg.optionImages[ci], imgOpts[2]); assert.ok(!/correct/i.test(JSON.stringify(secImg))); ok('siswa menerima gambar yang mengikuti acakan pilihan (gambar C tetap menempel pada pilihan C)');
    await call('POST', `/api/v1/attempts/${r.json.attempt.id}/finish`, { token: tokB, body: { sectionIndex: 0, answers: {} } });

    // impor Excel + ZIP
    const wbX = new ExcelJS.Workbook(); const wsX = wbX.addWorksheet('Soal');
    wsX.addRow(['mapel', 'soal', 'gambar_soal', 'a', 'gambar_a', 'b', 'gambar_b', 'c', 'kunci', 'pembahasan', 'pemakaian']);
    wsX.addRow(['pu', 'Impor satu ' + stamp, 'fig1.png', 'Satu', '', 'Dua', '', 'Tiga', 'B', 'penjelasan', 'ujian']);
    wsX.addRow(['pu', 'Impor dua (gambar bersama) ' + stamp, 'FIG1.PNG', '', 'opt.png', '', 'fig1.png', '', 'A', '', 'ujian']);
    wsX.addRow(['pu', 'Impor tiga gambar hilang ' + stamp, 'tidak-ada.png', 'x', '', 'y', '', '', 'A', '', 'ujian']);
    wsX.addRow(['pu', 'Impor empat gambar palsu ' + stamp, 'palsu.png', 'x', '', 'y', '', '', 'A', '', 'ujian']);
    wsX.addRow(['zzz', 'Mapel tak ada', '', 'x', '', 'y', '', '', 'A', '', 'ujian']);
    const xbuf = Buffer.from(await wbX.xlsx.writeBuffer());
    const zip = new AdmZip(); zip.addFile('fig1.png', PNG); zip.addFile('folder/opt.png', PNG); zip.addFile('palsu.png', Buffer.from('ini teks biasa, bukan gambar')); zip.addFile('../../evil.png', PNG);
    const fdI = new FormData(); fdI.append('excel', new Blob([xbuf]), 'soal.xlsx'); fdI.append('images', new Blob([zip.toBuffer()]), 'gambar.zip');
    const imp2 = await (await fetch(base + '/api/v1/admin/questions/import-excel', { method: 'POST', headers: { Authorization: 'Bearer ' + guru.token }, body: fdI })).json();
    assert.equal(imp2.created, 2, JSON.stringify(imp2)); assert.equal(imp2.errors.length, 3); assert.ok(imp2.errors.some((e) => /tidak ada di dalam ZIP/.test(e.message))); assert.ok(imp2.errors.some((e) => /bukan gambar/.test(e.message))); ok('impor Excel+ZIP: 2 soal masuk, 3 baris gagal dengan alasan jelas');
    assert.equal(imp2.images, 2); ok('gambar yang dipakai berulang (fig1.png / FIG1.PNG) hanya disimpan satu kali');
    r = await call('GET', `/api/v1/admin/questions?q=${encodeURIComponent('Impor dua (gambar bersama) ' + stamp)}`, { token: guru.token });
    assert.ok(r.json.items[0].imageUrl && r.json.items[0].optionImages[0] && r.json.items[0].optionImages[1] && !r.json.items[0].optionImages[2]); ok('gambar dipetakan ke soal/pilihan yang benar dari nama file di Excel');
    trackUpload(r.json.items[0].imageUrl);
    (r.json.items[0].optionImages || []).forEach(trackUpload);
    const files = fs.readdirSync(path.join(__dirname, '..', 'public', 'uploads', 'questions'), { recursive: true }).filter((f) => /evil/.test(String(f)));
    assert.equal(files.length, 0); ok('nama file berbahaya di ZIP (../../evil.png) tidak pernah menjadi path di disk');
    r = await fetch(base + '/api/v1/admin/questions/template.xlsx', { headers: { Authorization: 'Bearer ' + guru.token } });
    const tbuf = Buffer.from(await r.arrayBuffer()); assert.equal(tbuf.slice(0, 2).toString('latin1'), 'PK'); ok('templat Excel dapat diunduh');

    console.log('PERAN PENGAWAS, KEPEMILIKAN, SOAL GANDA, PRATINJAU, REKAP, PENGUMUMAN');
    const guru2 = await mkUser('Guru Dua', `guru2_${stamp}@x.id`, 'guru');
    const pengawas = await mkUser('Pengawas Satu', `pengawas_${stamp}@x.id`, 'pengawas');
    assert.equal(pengawas.user.role, 'pengawas'); ok('akun pengawas dibuat & bisa login');
    r = await call('GET', '/api/v1/admin/exams', { token: pengawas.token }); assert.equal(r.status, 200); ok('pengawas boleh melihat daftar ujian');
    r = await call('GET', `/api/v1/admin/exams/${examId}/monitor`, { token: pengawas.token }); assert.equal(r.status, 200); ok('pengawas boleh memantau');
    r = await call('GET', `/api/v1/admin/exams/${tryId}/monitor`, { token: pengawas.token });
    assert.ok(r.json.items.some((i) => i.lastViolation && i.lastViolation.type === 'tab_hidden')); ok('pantau menampilkan pelanggaran terakhir tiap peserta');
    for (const [p, m] of [['/api/v1/admin/questions', 'GET'], [`/api/v1/admin/exams/${examId}/results`, 'GET'], ['/api/v1/admin/users', 'GET'], [`/api/v1/admin/exams/${examId}/status`, 'POST'], ['/api/v1/admin/potensi', 'GET'], ['/api/v1/admin/exports', 'GET']]) {
      r = await call(m, p, { token: pengawas.token, body: m === 'POST' ? { status: 'draft' } : undefined });
      assert.equal(r.status, 403, `${m} ${p} -> ${r.status}`);
    }
    ok('pengawas DITOLAK untuk soal, hasil, pengguna, ubah status, potensi, arsip');
    r = await call('GET', '/api/v1/admin/dashboard', { token: pengawas.token }); assert.equal(r.status, 200); assert.ok(Array.isArray(r.json.checklist) && r.json.checklist.length === 5); ok('beranda memuat daftar langkah awal (checklist)');

    // kepemilikan
    r = await call('POST', '/api/v1/admin/questions', { token: guru.token, body: { subtestId: 'pu', text: 'Milik guru satu ' + stamp, options: ['a', 'b'], correctIndex: 0, usage: 'ujian' } });
    assert.equal(r.status, 201); const ownQ = r.json.id; createdQuestionIds.push(ownQ);
    r = await call('PUT', '/api/v1/admin/questions/' + ownQ, { token: guru2.token, body: { subtestId: 'pu', text: 'dibajak', options: ['a', 'b'], correctIndex: 0 } });
    assert.equal(r.status, 403); ok('guru lain tidak bisa mengubah soal milik guru lain');
    r = await call('DELETE', '/api/v1/admin/questions/' + ownQ, { token: guru2.token }); assert.equal(r.status, 403); ok('guru lain tidak bisa menghapusnya');
    r = await call('PUT', '/api/v1/admin/questions/' + ownQ, { token: admin.token, body: { subtestId: 'pu', text: 'Milik guru satu ' + stamp, options: ['a', 'b'], correctIndex: 1 } });
    assert.equal(r.status, 200); ok('admin boleh mengubah soal siapa saja');
    r = await call('PUT', '/api/v1/admin/exams/' + exImg, { token: guru2.token, body: { title: 'bajak', sections: [{ subtestId: 'pu', minutes: 5, questions: 1 }] } });
    assert.equal(r.status, 403); ok('guru lain tidak bisa mengubah ujian milik guru lain');

    // soal ganda (ownQ sekarang memiliki correctIndex: 1 setelah diubah admin)
    r = await call('POST', '/api/v1/admin/questions', { token: guru.token, body: { subtestId: 'pu', text: 'Milik guru satu ' + stamp, options: ['a', 'b'], correctIndex: 1 } });
    if (r.status === 201 && r.json && r.json.id) createdQuestionIds.push(r.json.id);
    assert.equal(r.status, 409); assert.equal(r.json.code, 'DUPLICATE'); ok('soal ganda terdeteksi (409 DUPLICATE)');
    r = await call('POST', '/api/v1/admin/questions', { token: guru.token, body: { subtestId: 'pu', text: 'Milik guru satu ' + stamp, options: ['a', 'b'], correctIndex: 1, allowDuplicate: true } });
    assert.equal(r.status, 201); createdQuestionIds.push(r.json.id); ok('soal ganda tetap bisa disimpan bila disetujui');

    // pratinjau & rekap keseluruhan
    r = await call('GET', `/api/v1/admin/exams/${examId}/preview`, { token: guru.token });
    assert.ok(r.json.sections[0].questions.length === 4 && typeof r.json.sections[0].questions[0].correctIndex === 'number'); ok('pratinjau naskah ujian menampilkan soal + kunci untuk guru');
    r = await call('GET', `/api/v1/admin/exams/${examId}/summary`, { token: guru.token });
    assert.equal(r.status, 200); assert.ok(typeof r.json.participants === 'number' && typeof r.json.average === 'number'); ok('rekap ringkasan peserta ujian');

    // impor siswa dari Excel (header: nama, email)
    {
      const wbS = new ExcelJS.Workbook(); const wsS = wbS.addWorksheet('Siswa');
      wsS.addRow(['nama', 'email']);
      wsS.addRow(['Excel Satu', `ex1_${stamp}@x.id`]);
      wsS.addRow(['Excel Dua', `ex2_${stamp}@x.id`]);
      wsS.addRow(['', '']);
      const fdS = new FormData(); fdS.append('excel', new Blob([Buffer.from(await wbS.xlsx.writeBuffer())]), 'siswa.xlsx');
      const rs = await (await fetch(base + '/api/v1/admin/users/import-excel', { method: 'POST', headers: { Authorization: 'Bearer ' + admin.token }, body: fdS })).json();
      assert.equal(rs.created.length, 2); assert.ok(rs.created[0].password.length >= 8); ok('impor siswa dari Excel: akun + password sementara dibuat');
      rs.created.forEach((c) => createdEmails.push(c.email));
    }

    // pengumuman
    r = await call('POST', '/api/v1/admin/announcements', { token: guru.token, body: { title: 'Libur ' + stamp, body: 'Ujian geser ke Senin.' } });
    assert.equal(r.status, 201); createdAnnouncementIds.push(r.json.id);
    r = await call('GET', '/api/v1/announcements', { token: tokB }); assert.ok(r.json.items.some((a) => a.title === 'Libur ' + stamp)); ok('pengumuman guru tampil untuk siswa');
    r = await call('POST', '/api/v1/admin/announcements', { token: tokB, body: { title: 'x', body: 'y' } }); assert.equal(r.status, 403); ok('siswa tidak bisa membuat pengumuman');

    console.log('ARSIP EXCEL KHUSUS ADMIN');
    r = await call('POST', '/api/v1/admin/exports', { token: guru.token, body: { kind: 'bank' } }); assert.equal(r.status, 403);
    r = await call('GET', '/api/v1/admin/exports', { token: guru.token }); assert.equal(r.status, 403); ok('guru DITOLAK membuat / melihat arsip Excel');
    r = await call('POST', '/api/v1/admin/exports', { token: admin.token, body: { kind: 'bank' } });
    assert.equal(r.status, 201); const exBank = r.json; createdExportIds.push(exBank.id); assert.ok(exBank.questions > 100); ok('admin membuat arsip bank soal + kunci (' + exBank.questions + ' soal)');
    const dl = await fetch(base + `/api/v1/admin/exports/${exBank.id}/download`, { headers: { Authorization: 'Bearer ' + admin.token } });
    assert.equal(dl.status, 200); const xb = Buffer.from(await dl.arrayBuffer()); assert.equal(xb.slice(0, 2).toString('latin1'), 'PK');
    const wbD = new ExcelJS.Workbook(); await wbD.xlsx.load(xb);
    assert.ok(wbD.getWorksheet('Bank Soal') && wbD.getWorksheet('Kunci Jawaban') && wbD.getWorksheet('Ringkasan')); ok('berkas Excel berisi lembar Bank Soal, Kunci Jawaban, Ringkasan');
    const wsB = wbD.getWorksheet('Bank Soal'); const keyCol = [...Array(wsB.columnCount)].map((_, i) => wsB.getRow(1).getCell(i + 1).text).indexOf('KUNCI') + 1;
    assert.ok(/^[A-F]$/.test(wsB.getRow(2).getCell(keyCol).text)); ok('kolom KUNCI terisi huruf jawaban benar');
    for (const [who, tk] of [['guru', guru.token], ['siswa', tokB], ['pengawas', pengawas.token]]) {
      const x = await fetch(base + `/api/v1/admin/exports/${exBank.id}/download`, { headers: { Authorization: 'Bearer ' + tk } });
      assert.equal(x.status, 403, who);
    }
    assert.equal((await fetch(base + `/api/v1/admin/exports/${exBank.id}/download`)).status, 401); ok('unduh arsip DITOLAK untuk guru, siswa, pengawas, dan tanpa login');
    const [[efile]] = await pool.query('SELECT file_id FROM export_files WHERE id = ?', [exBank.id]);
    for (const u of [`/uploads/${efile.file_id}.xlsx`, `/exports/${efile.file_id}.xlsx`, `/storage/exports/${efile.file_id}.xlsx`, `/admin/${efile.file_id}.xlsx`]) assert.notEqual((await fetch(base + u)).status, 200);
    ok('berkas arsip tidak bisa diakses langsung lewat URL statis mana pun');
    const [[aud]] = await pool.query("SELECT COUNT(*) n FROM audit_logs WHERE action IN ('export_create','export_download')"); assert.ok(aud.n >= 2); ok('pembuatan & unduhan arsip tercatat di Log Aktivitas');
    r = await call('POST', '/api/v1/admin/exports', { token: admin.token, body: { kind: 'exam', examId } }); assert.equal(r.status, 201);
    const exExamArchiveId = r.json.id; createdExportIds.push(exExamArchiveId);
    const dl2 = await fetch(base + `/api/v1/admin/exports/${exExamArchiveId}/download`, { headers: { Authorization: 'Bearer ' + admin.token } });
    const wbE = new ExcelJS.Workbook(); await wbE.xlsx.load(Buffer.from(await dl2.arrayBuffer()));
    assert.ok(wbE.getWorksheet('Hasil Siswa') && wbE.getWorksheet('Kunci Jawaban')); ok('arsip per ujian memuat naskah, kunci, dan hasil siswa');
    r = await call('DELETE', `/api/v1/admin/exports/${exBank.id}`, { token: admin.token }); assert.equal(r.status, 200);
    assert.ok(!fs.existsSync(path.join(__dirname, '..', 'storage', 'exports', efile.file_id + '.xlsx'))); ok('hapus arsip menghapus berkas dari disk');
    await call('DELETE', `/api/v1/admin/exports/${exExamArchiveId}`, { token: admin.token });

    console.log('EKSPOR & IMPOR BANK SOAL (BOLAK-BALIK)');
    const tag = 'RT' + stamp;
    const getF = (p, token) => fetch(base + p, { headers: { Authorization: 'Bearer ' + token } });
    const mkQ = async (i) => {
      const resQ = await call('POST', '/api/v1/admin/questions', { token: admin.token, body: { subtestId: 'pk', text: `Soal ${tag} nomor ${i}, dengan koma`, options: ['satu, koma', 'dua', 'tiga', 'empat'], correctIndex: i % 4, usage: i % 2 ? 'latihan' : 'ujian', explanation: `pembahasan ${i}`, difficulty: 3 } });
      createdQuestionIds.push(resQ.json.id);
      return resQ.json.id;
    };
    const rq1 = await mkQ(0); const rq2 = await mkQ(1);
    const rqImg = await mp('POST', '/api/v1/admin/questions/multipart', admin.token, { subtestId: 'pk', text: `Soal ${tag} bergambar`, options: ['A1', '', 'C1'], correctIndex: 1, usage: 'ujian', difficulty: 2 }, { questionImage: { buf: PNG, name: 's.png' }, optionImage1: { buf: PNG, name: 'b.png' } });
    assert.equal(rqImg.status, 201);
    createdQuestionIds.push(rqImg.json.id);
    trackUpload(rqImg.json.imageUrl);
    (rqImg.json.optionImages || []).forEach(trackUpload);

    for (const [who, tk] of [['guru', guru.token], ['siswa', tokB], ['pengawas', pengawas.token]]) {
      for (const f of ['xlsx', 'csv', 'zip']) assert.equal((await getF(`/api/v1/admin/questions/export.${f}?q=${tag}`, tk)).status, 403, `${who} ${f}`);
    }
    assert.equal((await fetch(base + '/api/v1/admin/questions/export.xlsx')).status, 401); ok('ekspor bank soal DITOLAK untuk guru, siswa, pengawas, dan tanpa login (berisi kunci)');

    const xr = await getF(`/api/v1/admin/questions/export.xlsx?q=${tag}`, admin.token);
    assert.equal(xr.status, 200);
    const wbE2 = new ExcelJS.Workbook(); await wbE2.xlsx.load(Buffer.from(await xr.arrayBuffer()));
    const wsE2 = wbE2.getWorksheet('Soal'); const heads = wsE2.getRow(1).values.slice(1);
    assert.ok(['mapel', 'soal', 'a', 'b', 'kunci', 'pemakaian', 'tingkat', 'gambar_soal'].every((h) => heads.includes(h))); assert.equal(wsE2.rowCount, 4);
    ok('admin: ekspor Excel memakai kolom yang sama dengan impor (3 soal)');
    const zr = await getF(`/api/v1/admin/questions/export.zip?q=${tag}`, admin.token);
    const zbuf = Buffer.from(await zr.arrayBuffer()); const zx = new AdmZip(zbuf);
    const zn = zx.getEntries().map((e) => e.entryName);
    assert.ok(zn.includes('soal.xlsx')); assert.equal(zn.filter((n) => n.startsWith('gambar/')).length, 2); ok('ekspor ZIP berisi soal.xlsx + 2 gambar');

    for (const id of [rq1, rq2, rqImg.json.id]) await call('DELETE', '/api/v1/admin/questions/' + id, { token: admin.token });
    const doImport = async (xbuf, zipBuf) => {
      const fd = new FormData(); fd.append('excel', new Blob([xbuf]), 'soal.xlsx'); if (zipBuf) fd.append('images', new Blob([zipBuf]), 'gambar.zip');
      return (await fetch(base + '/api/v1/admin/questions/import-excel', { method: 'POST', headers: { Authorization: 'Bearer ' + admin.token }, body: fd })).json();
    };
    let ir = await doImport(zx.getEntry('soal.xlsx').getData(), zbuf);
    assert.equal(ir.created, 3, JSON.stringify(ir)); assert.equal(ir.errors.length, 0); assert.equal(ir.images, 2); ok('hasil ekspor diimpor ulang utuh: 3 soal + 2 gambar');
    const back = (await call('GET', `/api/v1/admin/questions?q=${tag}`, { token: admin.token })).json.items;
    back.forEach((q) => {
      createdQuestionIds.push(q.id);
      trackUpload(q.imageUrl);
      (q.optionImages || []).forEach(trackUpload);
    });
    const bImg = back.find((q) => q.text.endsWith('bergambar')); const b1 = back.find((q) => q.text.includes('nomor 1,'));
    assert.ok(bImg.imageUrl && bImg.optionImages[1] && !bImg.optionImages[0] && bImg.correctIndex === 1 && bImg.options[1] === '');
    assert.equal(b1.usage, 'latihan'); assert.equal(b1.difficulty, 3); assert.equal(b1.explanation, 'pembahasan 1'); assert.equal(b1.options[0], 'satu, koma'); assert.equal(b1.correctIndex, 1);
    ok('gambar, kunci, tingkat, pemakaian, pembahasan, dan koma di teks kembali persis sama');

    // Impor ulang file yang sama: semua soal harus dilewati sebagai soal ganda.
    // Bila ada yang lolos, cetak diagnosis agar penyebabnya terlihat jelas.
    ir = await doImport(zx.getEntry('soal.xlsx').getData(), zbuf);
    if (ir.created !== 0 || ir.errors.length !== 3) {
      const nowItems = (await call('GET', `/api/v1/admin/questions?q=${tag}`, { token: admin.token })).json.items;
      console.log('\n--- DIAGNOSIS DUPLIKAT ---');
      console.log('created =', ir.created, '| jumlah errors =', ir.errors.length);
      console.log('errors  =', JSON.stringify(ir.errors));
      nowItems.forEach((q) => console.log(q.id, '|', q.text, '|', JSON.stringify(q.options), '| kunci', q.correctIndex, '| gambarSoal', !!q.imageUrl, '| gambarOpsi', JSON.stringify(q.optionImages)));
      console.log('--------------------------\n');
      nowItems.forEach((q) => {
        if (!createdQuestionIds.includes(q.id)) createdQuestionIds.push(q.id);
        trackUpload(q.imageUrl);
        (q.optionImages || []).forEach(trackUpload);
      });
    }
    assert.equal(ir.created, 0, 'soal lolos sebagai duplikat saat impor ulang: ' + JSON.stringify(ir));
    assert.equal(ir.errors.length, 3);
    assert.ok(ir.errors.every((e) => /sudah ada/.test(e.message)));
    ok('impor ulang yang sama: semua dilewati sebagai soal ganda (tidak menggandakan)');
    const { dupKey } = require('../src/modules/questions/questions.routes')._test;
    assert.equal(dupKey('', 'Soal  GAMBAR?', ['a', ''], 1), dupKey('', 'soal gambar', ['b', null], 1));
    assert.equal(dupKey('', 'Tanda yang tepat', ['+', '-'], 0), null); assert.equal(dupKey('', 'Soal gambar', ['a'], -1), null);
    ok('kunci ganda: jawaban gambar dibandingkan lewat teks soal; simbol & kunci tidak valid tidak ditolak');

    {
      const wbN = new ExcelJS.Workbook(); const wsN = wbN.addWorksheet('Soal');
      wsN.addRow(['Mapel', 'Soal', 'Pilihan A', 'Pilihan B', 'KUNCI', 'Tingkat']); wsN.addRow(['Penalaran Umum', `Nama mapel ${tag}`, 'x1', 'x2', 'A', 'sulit']); wsN.addRow(['Mapel Ngawur', `Mapel salah ${tag}`, 'x1', 'x2', 'A', '']);
      const r3 = await doImport(Buffer.from(await wbN.xlsx.writeBuffer()), null);
      assert.equal(r3.created, 1); assert.equal(r3.errors.length, 1); assert.ok(/tidak dikenal/.test(r3.errors[0].message));
      const got = (await call('GET', `/api/v1/admin/questions?q=${encodeURIComponent('Nama mapel ' + tag)}`, { token: admin.token })).json.items[0];
      createdQuestionIds.push(got.id);
      assert.equal(got.subtestId, 'pu'); assert.equal(got.difficulty, 3); ok('mapel bisa ditulis dengan nama ("Penalaran Umum"); mapel salah dilaporkan jelas');
    }

    const cr = await getF(`/api/v1/admin/questions/export.csv?q=${tag}`, admin.token);
    const cbytes = new Uint8Array(await cr.arrayBuffer()); assert.deepEqual([...cbytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
    const parseCsv = (t) => { const rows = []; let row = []; let cur = ''; let q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; } if (cur || row.length) { row.push(cur); rows.push(row); } return rows.filter((x) => x.some((y) => y !== '')); };
    const csv = parseCsv(Buffer.from(cbytes.slice(3)).toString('utf8')); const ch = csv[0];
    assert.equal(csv.length, 5); ok('ekspor CSV (UTF-8 BOM) terbaca benar termasuk teks yang memuat koma');
    for (const q of back) await call('DELETE', '/api/v1/admin/questions/' + q.id, { token: admin.token });
    await pool.query('UPDATE questions SET is_active = 0 WHERE text LIKE ?', [`%Nama mapel ${tag}%`]);
    const letters = ['a', 'b', 'c', 'd', 'e', 'f'];
    const fromCsv = csv.slice(1).map((r2) => {
      const o = Object.fromEntries(ch.map((h, i) => [h, r2[i]])); let last = -1; letters.forEach((k, i) => { if ((o[k] || '').trim()) last = i; });
      return { subtestId: o.mapel, text: o.soal, options: letters.slice(0, last + 1).map((k) => o[k] || ''), correctIndex: 'ABCDEF'.indexOf(o.kunci), explanation: o.pembahasan, usage: o.pemakaian, difficulty: Number(o.tingkat) };
    });
    ir = (await call('POST', '/api/v1/admin/questions/import', { token: admin.token, body: { questions: fromCsv } })).json;
    assert.equal(ir.created, 3); assert.equal(ir.errors.length, 1); assert.ok(/Pilihan B kosong/.test(ir.errors[0].message)); ok('impor CSV: pilihan kosong di tengah ditolak (tidak menggeser kunci), sisanya masuk');

    // impor massal (> 200 baris per chunk)
    let t0 = Date.now();
    const many = Array.from({ length: 250 }, (_, i) => ({ subtestId: 'pk', text: `Massal ${tag} ${i}`, options: ['a', 'b', 'c', 'd'], correctIndex: i % 4, usage: 'latihan', difficulty: 2, explanation: 'x' }));
    ir = (await call('POST', '/api/v1/admin/questions/import', { token: admin.token, body: { questions: many } })).json;
    assert.equal(ir.created, 250); const tJson = Date.now() - t0; assert.ok(tJson < 30000, 'JSON ' + tJson + ' ms');
    t0 = Date.now();
    const wbM = new ExcelJS.Workbook(); const wsM = wbM.addWorksheet('Soal'); wsM.addRow(['mapel', 'soal', 'a', 'b', 'c', 'kunci', 'pemakaian']);
    for (let i = 0; i < 250; i++) wsM.addRow(['pk', `Excel massal ${tag} ${i}`, 'p', 'q', 'r', 'ABC'[i % 3], 'latihan']);
    ir = await doImport(Buffer.from(await wbM.xlsx.writeBuffer()), null);
    assert.equal(ir.created, 250); const tXl = Date.now() - t0; assert.ok(tXl < 30000, 'Excel ' + tXl + ' ms');
    ok(`impor massal cepat: 250 soal (JSON) ${(tJson / 1000).toFixed(1)} dtk, 250 soal (Excel) ${(tXl / 1000).toFixed(1)} dtk`);
    const [[adt]] = await pool.query("SELECT COUNT(*) n FROM audit_logs WHERE action = 'export_questions'"); assert.ok(adt.n >= 3); ok('setiap ekspor bank soal tercatat di Log Aktivitas');

    console.log('LOGOUT MENCABUT SEMUA SESI');
    const lgEmail = `logout_${stamp}@x.id`;
    const lg1 = await mkUser('Logout Uji', lgEmail, 'guru');
    const lg2 = (await login(lgEmail, 'Staf12345')).json;
    r = await call('GET', '/api/v1/auth/me', { token: lg1.token }); assert.equal(r.status, 200);
    r = await call('POST', '/api/v1/auth/logout', { token: lg1.token }); assert.equal(r.status, 200);
    for (const [n, t] of [['aplikasi', lg1.token], ['panel', lg2.token]]) {
      r = await call('GET', '/api/v1/auth/me', { token: t }); assert.equal(r.status, 401, n); assert.equal(r.json.code, 'LOGGED_OUT');
    }
    ok('logout mencabut token di semua perangkat (aplikasi DAN panel sekaligus)');
    const lg3 = (await login(lgEmail, 'Staf12345')).json;
    r = await call('GET', '/api/v1/auth/me', { token: lg3.token }); assert.equal(r.status, 200); ok('login sesudah logout langsung berfungsi (tanpa jeda)');
    const lg4 = (await login(lgEmail, 'Staf12345')).json;
    r = await call('POST', '/api/v1/auth/change-password', { token: lg4.token, body: { oldPassword: 'Staf12345', newPassword: 'Baru12345a' } });
    assert.equal(r.status, 200); const lg5 = r.json.token;
    r = await call('GET', '/api/v1/auth/me', { token: lg3.token }); assert.equal(r.status, 401);
    r = await call('GET', '/api/v1/auth/me', { token: lg5 }); assert.equal(r.status, 200); ok('ganti password mencabut sesi lain, token baru tetap berlaku');

    console.log('ONLINE SORT & HAPUS SISWA DENGAN RIWAYAT');
    await call('POST', '/api/v1/auth/ping', { token: tokS });
    await call('POST', '/api/v1/auth/offline', { token: tokB });
    r = await call('GET', '/api/v1/admin/users?role=siswa&limit=50', { token: admin.token });
    assert.equal(r.status, 200);
    const idxS = r.json.items.findIndex((u) => u.email === sari.email);
    const idxB = r.json.items.findIndex((u) => u.email === budi.email);
    assert.ok(idxS !== -1 && r.json.items[idxS].online === true && (idxB === -1 || idxS < idxB));
    ok('siswa yang sedang online otomatis muncul di urutan atas');

    const budiId = (await pool.query('SELECT id FROM users WHERE email = ?', [budi.email]))[0][0].id;
    r = await call('DELETE', `/api/v1/admin/users/${budiId}`, { token: admin.token });
    assert.equal(r.status, 200);
    const [[bLeft]] = await pool.query('SELECT COUNT(*) n FROM users WHERE id = ?', [budiId]);
    const [[bAttLeft]] = await pool.query('SELECT COUNT(*) n FROM exam_attempts WHERE user_id = ?', [budiId]);
    assert.deepEqual([bLeft.n, bAttLeft.n], [0, 0]);
    ok('siswa yang punya riwayat ujian/mabar dapat dihapus permanen beserta riwayatnya');

    console.log('KEAMANAN UMUM');
    r = await call('GET', '/api/v1/admin/users', { token: tokS });
    assert.equal(r.status, 403); ok('siswa tidak bisa memanggil API admin');
    r = await call('GET', '/api/v1/admin/questions', { token: tokS });
    assert.equal(r.status, 403); ok('siswa tidak bisa membaca bank soal + kunci');
    r = await call('GET', '/api/v1/admin/users');
    assert.equal(r.status, 401); ok('tanpa token ditolak');
    const regEmail = `reg_${stamp}@x.id`;
    if (env.allowRegister) {
      r = await call('POST', '/api/v1/auth/register', { body: { name: 'Reg Lemah', email: regEmail, password: 'abc' } });
      assert.equal(r.status, 400); ok('registrasi mandiri aktif: password lemah ditolak');
      r = await call('POST', '/api/v1/auth/register', { body: { name: 'Reg Kuat', email: regEmail, password: 'Abcdefg1' } });
      assert.equal(r.status, 201); createdEmails.push(regEmail); ok('registrasi mandiri aktif: password kuat diterima');
    } else {
      r = await call('POST', '/api/v1/auth/register', { body: { name: 'a', email: regEmail, password: 'Abcdefg1' } });
      assert.equal(r.status, 403); ok('registrasi mandiri mati secara bawaan');
    }
    r = await call('POST', '/api/v1/auth/login', { body: { identifier: "' OR 1=1 --", password: 'x' } });
    assert.equal(r.status, 401); ok('SQL injection pada login tidak berhasil');
    const hdr = await fetch(base + '/api/v1/health');
    assert.ok(hdr.headers.get('x-content-type-options') === 'nosniff' && !hdr.headers.get('x-powered-by')); ok('header keamanan terpasang');

    console.log(`\n✅ SEMUA ${passed} PENGUJIAN LULUS`);
  } catch (err) {
    console.error('\n❌ GAGAL:', err.message);
    if (err.stack) console.error(err.stack.split('\n').slice(1, 4).join('\n'));
    process.exitCode = 1;
  } finally {
    // Bersihkan seluruh data uji agar database & disk tetap bersih
    try {
      const [extraUsers] = createdEmails.length
        ? await pool.query('SELECT id FROM users WHERE email IN (?)', [createdEmails])
        : [[]];
      const allUserIds = [...new Set([...createdUserIds, ...extraUsers.map((u) => u.id)])];

      if (createdRoomCodes.length) {
        const [rooms] = await pool.query('SELECT id FROM rooms WHERE code IN (?)', [createdRoomCodes]);
        if (rooms.length) {
          const rIds = rooms.map((x) => x.id);
          await pool.query('DELETE FROM room_players WHERE room_id IN (?)', [rIds]);
          await pool.query('DELETE FROM rooms WHERE id IN (?)', [rIds]);
        }
      }
      if (createdExamIds.length) {
        const [atts] = await pool.query('SELECT id FROM exam_attempts WHERE exam_id IN (?)', [createdExamIds]);
        atts.forEach((a) => createdAttemptIds.push(a.id));
      }
      if (allUserIds.length) {
        const [atts] = await pool.query('SELECT id FROM exam_attempts WHERE user_id IN (?)', [allUserIds]);
        atts.forEach((a) => createdAttemptIds.push(a.id));
      }
      const uniqueAttemptIds = [...new Set(createdAttemptIds)];
      if (uniqueAttemptIds.length) {
        await pool.query('DELETE FROM attempt_sections WHERE attempt_id IN (?)', [uniqueAttemptIds]);
        await pool.query('DELETE FROM violation_logs WHERE attempt_id IN (?)', [uniqueAttemptIds]);
        await pool.query('DELETE FROM practice_results WHERE attempt_id IN (?)', [uniqueAttemptIds]);
        await pool.query('DELETE FROM exam_attempts WHERE id IN (?)', [uniqueAttemptIds]);
      }
      if (createdExamIds.length) {
        await pool.query('DELETE FROM exams WHERE id IN (?)', [createdExamIds]);
      }
      if (allUserIds.length) {
        await pool.query('DELETE FROM practice_results WHERE user_id IN (?)', [allUserIds]);
        await pool.query('DELETE FROM announcements WHERE created_by IN (?)', [allUserIds]);
      }
      if (createdAnnouncementIds.length) {
        await pool.query('DELETE FROM announcements WHERE id IN (?)', [createdAnnouncementIds]);
      }
      if (createdExportIds.length) {
        const [exFiles] = await pool.query('SELECT file_id FROM export_files WHERE id IN (?)', [createdExportIds]);
        for (const f of exFiles) {
          const p = path.join(__dirname, '..', 'storage', 'exports', f.file_id + '.xlsx');
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
        await pool.query('DELETE FROM export_files WHERE id IN (?)', [createdExportIds]);
      }
      // Hapus seluruh soal uji (termasuk yang diimpor massal)
      await pool.query('DELETE FROM questions WHERE text LIKE ?', [`%${stamp}%`]);
      if (createdQuestionIds.length) {
        await pool.query('DELETE FROM questions WHERE id IN (?)', [createdQuestionIds]);
      }
      // Hapus file gambar uji dari public/uploads
      const uploadRoot = path.join(__dirname, '..', 'public', 'uploads');
      for (const u of [...new Set(createdUploadUrls)]) {
        if (typeof u === 'string' && u.startsWith('/uploads/')) {
          const fp = path.join(uploadRoot, ...u.slice('/uploads/'.length).split('/'));
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        }
      }
      if (allUserIds.length) {
        await pool.query('DELETE FROM audit_logs WHERE actor_id IN (?)', [allUserIds]);
      }
      if (createdEmails.length) {
        await pool.query('DELETE FROM audit_logs WHERE target IN (?)', [createdEmails]);
      }
      await pool.query('DELETE FROM audit_logs WHERE created_at >= ? AND (detail LIKE ? OR target LIKE ?)', [stamp, `%${stamp}%`, `%${stamp}%`]);
      if (allUserIds.length) {
        await pool.query('DELETE FROM users WHERE id IN (?)', [allUserIds]);
      }
    } catch (cleanErr) {
      console.error('⚠️ Pembersihan data uji tidak sempurna:', cleanErr.message);
    }
    server.close();
    await pool.end();
  }
})();