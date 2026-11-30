// Simulasi ujian dengan Wi-Fi yang buruk:  npm run migrate:demo && npm run sim
// 30 siswa serentak; ~30% permintaan GAGAL sebelum sampai server, ~15% DIPROSES server tetapi balasannya hilang,
// ditambah jeda acak. Klien meniru perilaku aplikasi: autosave dicoba ulang, pengumpulan diulang sampai berhasil.
// Yang diperiksa: nilai akhir tiap siswa = jawaban yang ia maksudkan; tidak ada percobaan ganda; tidak ada hukuman.
require('dotenv').config();
const assert = require('assert');
const http = require('http');
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const { pool } = require('../src/config/database');

const N = Number(process.env.SIM_STUDENTS || 30);
const QCOUNT = 12;
const OFFLINE_UNTIL_DEADLINE = 3; // siswa yang tidak pernah berhasil mengumpulkan sebelum waktu habis
const P_LOST_REQUEST = 0.30;
const P_LOST_RESPONSE = 0.15;

let base = '';
const stats = { requests: 0, lostReq: 0, lostRes: 0, retries: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);

async function raw(method, path, token, body) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch (_) { /* kosong */ }
  return { status: res.status, json };
}
/** Jaringan buruk: gagal sebelum sampai, atau diproses tetapi balasan hilang. */
async function flaky(method, path, token, body) {
  stats.requests++;
  await sleep(rnd(0, 120));
  if (Math.random() < P_LOST_REQUEST) { stats.lostReq++; throw new Error('jaringan putus (permintaan tidak sampai)'); }
  const r = await raw(method, path, token, body);
  await sleep(rnd(0, 120));
  if (Math.random() < P_LOST_RESPONSE) { stats.lostRes++; throw new Error('jaringan putus (balasan hilang)'); }
  return r;
}
/** Ulangi sampai berhasil (seperti aplikasi): tidak ada batas percobaan, tidak ada hukuman. */
async function retryUntil(fn, { maxMs = 60000 } = {}) {
  const t0 = Date.now();
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { stats.retries++; if (Date.now() - t0 > maxMs) throw e; await sleep(rnd(20, 120)); }
  }
}

(async () => {
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  try {
    // --- siapkan guru, soal, ujian, siswa (jaringan normal)
    await pool.query("INSERT INTO users (name,email,password,role,created_ms) VALUES ('Admin Sim','adminsim@x.id',?, 'admin', ?) ON DUPLICATE KEY UPDATE password=VALUES(password),must_change_password=0,is_active=1,locked_until=NULL,failed_logins=0", [await bcrypt.hash('Admin12345', 10), Date.now()]);
    const adm = (await raw('POST', '/api/v1/auth/login', null, { identifier: 'adminsim@x.id', password: 'Admin12345' })).json.token;
    const keyOf = new Map(); const ids = [];
    for (let i = 0; i < QCOUNT; i++) {
      const text = `Soal simulasi ${stamp} no ${i}`;
      const r = await raw('POST', '/api/v1/admin/questions', adm, { subtestId: 'pu', text, options: ['A' + i, 'B' + i, 'C' + i, 'D' + i], correctIndex: i % 4, usage: 'ujian' });
      ids.push(r.json.id); keyOf.set(text, `${'ABCD'[i % 4]}${i}`);
    }
    const cls = (await raw('POST', '/api/v1/admin/classes', adm, { name: 'SIM-' + stamp })).json;
    const rows = Array.from({ length: N }, (_, i) => ({ nama: `Siswa Sim ${i}`, nis: `S${stamp}${i}`, kelas: 'SIM-' + stamp }));
    const imp = (await raw('POST', '/api/v1/admin/users/import', adm, { rows })).json;
    assert.equal(imp.created.length, N);
    const ex = (await raw('POST', '/api/v1/admin/exams', adm, { title: 'Simulasi ' + stamp, useToken: false, maxAttempts: 1, maxViolations: 1, classIds: [cls.id], sections: [{ subtestId: 'pu', minutes: 10, questionIds: ids }] })).json.id;
    await raw('POST', `/api/v1/admin/exams/${ex}/status`, adm, { status: 'published' });

    // login semua siswa (jaringan normal; hanya ujiannya yang diuji dengan jaringan buruk)
    const students = [];
    for (const c of imp.created) {
      const lg = (await raw('POST', '/api/v1/auth/login', null, { identifier: c.nis, password: c.password })).json;
      const ch = (await raw('POST', '/api/v1/auth/change-password', lg.token, { oldPassword: c.password, newPassword: 'Sim12345a' })).json;
      students.push({ name: c.nama, nis: c.nis, token: ch.token });
    }

    // --- semua siswa mengerjakan SERENTAK dengan jaringan buruk
    const t0 = Date.now();
    await Promise.all(students.map(async (st, idx) => {
      const offline = idx >= N - OFFLINE_UNTIL_DEADLINE;
      const start = await retryUntil(() => flaky('POST', `/api/v1/exams/${ex}/start`, st.token, {}));
      assert.equal(start.status, 200, `start ${st.nis}: ${JSON.stringify(start.json)}`);
      st.attempt = start.json.attempt.id;
      const sec = (await retryUntil(() => flaky('GET', `/api/v1/attempts/${st.attempt}/section`, st.token))).json;
      assert.equal(sec.questions.length, QCOUNT);

      // jawaban yang DIMAKSUDKAN siswa: soal bernomor kelipatan 3 sengaja dijawab salah, sisanya benar
      const answers = {}; let expectedCorrect = 0;
      sec.questions.forEach((q, pos) => {
        const n = Number(q.text.split(' no ')[1]);
        const rightIdx = q.options.indexOf(keyOf.get(q.text));
        const wrong = n % 3 === 0;
        answers[pos] = wrong ? (rightIdx + 1) % 4 : rightIdx;
        if (!wrong) expectedCorrect++;
      });
      st.expectedCorrect = expectedCorrect; st.expectedWrong = QCOUNT - expectedCorrect;

      // menjawab satu per satu; autosave sering gagal -> antrean tertunda, dikirim ulang saat sinyal kembali
      const given = {}; let pending = false;
      for (const pos of Object.keys(answers)) {
        given[pos] = answers[pos]; pending = true;
        await sleep(rnd(5, 40));
        try { const r = await flaky('PUT', `/api/v1/attempts/${st.attempt}/answers`, st.token, { sectionIndex: 0, answers: given }); if (r.status === 200) pending = false; } catch (_) { /* tertunda */ }
        if (offline && Number(pos) >= 5) break; // siswa "offline" berhenti menjawab di tengah jalan
      }
      if (offline) { st.offline = true; st.intended = { ...given }; return; }
      // heartbeat + kirim ulang jawaban tertunda (seperti sync() di aplikasi)
      if (pending) await retryUntil(() => flaky('PUT', `/api/v1/attempts/${st.attempt}/answers`, st.token, { sectionIndex: 0, answers: given }));
      await retryUntil(() => flaky('GET', `/api/v1/attempts/${st.attempt}`, st.token));
      // kumpulkan: diulang sampai berhasil (balasan yang hilang -> kirim lagi, harus idempoten)
      const fin = await retryUntil(() => flaky('POST', `/api/v1/attempts/${st.attempt}/submit-section`, st.token, { sectionIndex: 0, answers: given }));
      st.final = fin.json;
    }));
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

    // --- periksa siswa normal: nilai harus tepat sesuai yang dimaksudkan
    let ok = 0;
    for (const st of students.filter((s) => !s.offline)) {
      const state = (await raw('GET', `/api/v1/attempts/${st.attempt}`, st.token)).json;
      assert.equal(state.attempt.status, 'finished', st.nis);
      assert.equal(state.result.correct, st.expectedCorrect, `${st.nis}: benar ${state.result.correct} != ${st.expectedCorrect}`);
      assert.equal(state.result.wrong, st.expectedWrong, `${st.nis}: salah`);
      assert.equal(state.attempt.violations, 0, `${st.nis}: tidak boleh ada pelanggaran`);
      assert.equal(state.attempt.endReason, 'done');
      ok++;
    }
    // --- siswa yang offline sampai waktu habis: server menilai dari jawaban terakhir yang sempat tersimpan
    let okOff = 0;
    for (const st of students.filter((s) => s.offline)) {
      await pool.query('UPDATE exam_attempts SET section_started_at = section_started_at - ? WHERE id = ?', [11 * 60 * 1000, st.attempt]);
      const state = (await raw('GET', `/api/v1/attempts/${st.attempt}`, st.token)).json;
      assert.equal(state.attempt.status, 'finished'); assert.equal(state.attempt.endReason, 'timeout'); assert.equal(state.attempt.violations, 0);
      const [[row]] = await pool.query('SELECT answers FROM exam_attempts WHERE id = ?', [st.attempt]);
      const saved = Object.keys((JSON.parse(row.answers)['0']) || {}).length;
      assert.equal(state.result.correct + state.result.wrong, saved, `${st.nis}: nilai harus sesuai jawaban tersimpan`);
      okOff++;
    }
    // --- tidak ada percobaan ganda walau permintaan "mulai" diulang akibat balasan hilang
    const [[dup]] = await pool.query('SELECT COUNT(*) AS n FROM (SELECT user_id FROM exam_attempts WHERE exam_id = ? GROUP BY user_id HAVING COUNT(*) > 1) t', [ex]);
    assert.equal(dup.n, 0, 'tidak boleh ada percobaan ganda');
    const [[sections]] = await pool.query('SELECT COUNT(*) AS n FROM attempt_sections s JOIN exam_attempts a ON a.id = s.attempt_id WHERE a.exam_id = ?', [ex]);
    assert.equal(sections.n, N, 'tiap siswa tepat satu nilai bagian');

    console.log(`\n✅ SIMULASI LULUS — ${N} siswa serentak, selesai dalam ${elapsed} dtk`);
    console.log(`   permintaan: ${stats.requests} | hilang sebelum sampai: ${stats.lostReq} | balasan hilang: ${stats.lostRes} | diulang klien: ${stats.retries}`);
    console.log(`   ${ok} siswa normal: nilai TEPAT sama dengan jawaban yang dimaksudkan, 0 pelanggaran`);
    console.log(`   ${okOff} siswa offline sampai waktu habis: dinilai dari jawaban tersimpan, 0 pelanggaran`);
    console.log('   0 percobaan ganda, 1 nilai bagian per siswa (pengumpulan berulang idempoten)');
  } catch (err) {
    console.error('\n❌ SIMULASI GAGAL:', err.message);
    console.error(String(err.stack || '').split('\n').slice(1, 4).join('\n'));
    process.exitCode = 1;
  } finally {
    server.close(); await pool.end();
  }
})();
