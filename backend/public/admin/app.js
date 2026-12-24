/* AdaNando · Panel Guru & Admin. Tanpa framework & tanpa inline script (lolos CSP ketat). */
(() => {
'use strict';

// ---------------------------------------------------------------- util DOM
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v; // CSSOM: lolos CSP (setAttribute('style') diblokir)
    else if (k === 'value') e.value = v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  kids.flat(Infinity).forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
};
const $app = document.getElementById('app');
const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (ms) => { if (!ms) return '—'; const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toLocalInput = (ms) => { if (!ms) return ''; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocalInput = (v) => (v ? new Date(v).getTime() : null);
const fmtDur = (s) => { if (s == null) return '—'; const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}j ${m % 60}m` : `${m}m ${s % 60}d`; };
const ago = (ms, now) => { if (!ms) return 'belum pernah'; const s = Math.max(0, Math.round((now - ms) / 1000)); return s < 60 ? `${s} dtk lalu` : `${Math.round(s / 60)} mnt lalu`; };

const toast = (msg, bad = false) => {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), bad ? 6000 : 3000);
};

// ---------------------------------------------------------------- API
let token = sessionStorage.getItem('ada_token') || '';
let me = null;
let timers = [];
const stopTimers = () => { timers.forEach(clearInterval); timers = []; };
const debounce = (fn, ms = 280) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
};

async function api(method, path, body) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData; // unggah berkas: biarkan browser mengatur Content-Type
  const res = await fetch('/api/v1' + path, {
    method,
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : (isForm ? body : JSON.stringify(body)),
  });
  let data = null;
  try { data = await res.json(); } catch (_) { /* kosong */ }
  if (res.status === 401 && token) { logout(true); throw new Error('Sesi berakhir'); }
  if (!res.ok) { const e = new Error((data && data.message) || `Kesalahan ${res.status}`); e.data = data; e.status = res.status; throw e; }
  return data;
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { if (e.message !== 'Sesi berakhir') toast(e.message, true); } };

async function download(path, filename) {
  const res = await fetch('/api/v1' + path, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) {
    let msg = 'Gagal mengunduh';
    try { msg = (await res.json()).message || msg; } catch (_) { /* bukan JSON */ }
    throw new Error(msg);
  }
  saveBlob(await res.blob(), filename);
}
const saveBlob = (blob, filename) => {
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a); a.click(); a.remove();
};
const csvEscape = (v) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const downloadCsv = (rows, filename) => saveBlob(new Blob(['\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename);

function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}
const csvToObjects = (text) => {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((x) => x.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((k, i) => [k, (r[i] || '').trim()])));
};
const readFile = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsText(file); });

// ---------------------------------------------------------------- modal
function modal(title, body, { wide = false, buttons = [] } = {}) {
  const bg = h('div', { class: 'modalbg' });
  const close = () => bg.remove();
  const foot = h('div', { class: 'foot' }, ...buttons.map((b) => h('button', {
    class: b.primary ? 'primary' : b.danger ? 'danger' : '',
    onclick: async (ev) => { ev.target.disabled = true; try { const keep = await b.onclick(close); if (keep === false) ev.target.disabled = false; } catch (e) { toast(e.message, true); ev.target.disabled = false; } },
  }, b.label)));
  bg.append(h('div', { class: 'modal' + (wide ? ' wide' : '') }, h('h2', {}, title), body, foot));
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
  return close;
}
const confirmBox = (msg, onYes, label = 'Ya, lanjutkan') =>
  modal('Konfirmasi', h('p', {}, msg), { buttons: [{ label: 'Batal', onclick: (c) => c() }, { label, danger: true, onclick: async (c) => { await onYes(); c(); } }] });

// ---------------------------------------------------------------- auth screens
// Kerangka halaman masuk: panel merek di kiri (laptop), kartu form di kanan / tengah (HP)
function authShell(...cardKids) {
  return h('div', { class: 'auth' },
    h('aside', { class: 'auth-brand' },
      h('img', { class: 'blogo', src: 'logo.png', alt: 'AdaNando' }),
      h('h2', {}, 'Kelola ujian dengan lebih mudah'),
      h('p', {}, 'Panel untuk guru, pengawas, dan admin AdaNando.'),
      h('ul', {}, [['📝', 'Susun bank soal dan jadwalkan ujian'], ['📡', 'Pantau peserta secara langsung'], ['📊', 'Lihat hasil, peringkat, dan analisis soal'], ['🛡️', 'Ujian aman dengan token dan deteksi pelanggaran']].map(([i, t]) => h('li', {}, h('span', { class: 'bi' }, i), t)))),
    h('main', { class: 'auth-main' }, h('div', { class: 'auth-card' }, h('img', { class: 'mlogo', src: 'logo.png', alt: 'AdaNando' }), ...cardKids)));
}

function loginView() {
  stopTimers(); clear($app);
  const id = h('input', { type: 'email', placeholder: 'nama@email.com', autocomplete: 'username', inputmode: 'email' });
  const pw = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
  const eye = h('button', { type: 'button', class: 'eye', 'aria-label': 'Tampilkan password', onclick: () => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; eye.textContent = show ? 'Sembunyikan' : 'Tampilkan'; } }, 'Tampilkan');
  const err = h('div', { class: 'autherr', role: 'alert' });
  const btn = h('button', { class: 'primary authbtn', type: 'button' }, 'Masuk');
  let card;
  const busy = (on) => { btn.disabled = on; btn.replaceChildren(...(on ? [h('span', { class: 'spin' }), 'Memeriksa…'] : ['Masuk'])); };
  const fail = (msg) => { err.textContent = msg; err.classList.add('on'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); };
  const go = async () => {
    err.classList.remove('on');
    if (!id.value.trim() || !pw.value) { fail('Email dan password wajib diisi.'); return; }
    busy(true);
    try {
      const r = await api('POST', '/auth/login', { identifier: id.value, password: pw.value });
      if (!['admin', 'guru', 'pengawas'].includes(r.user.role)) { fail('Panel ini hanya untuk guru, pengawas & admin. Siswa memakai aplikasi AdaNando.'); busy(false); return; }
      token = r.token; me = r.user; sessionStorage.setItem('ada_token', token);
      boot();
    } catch (e) { fail(e.message); busy(false); }
  };
  btn.addEventListener('click', go);
  [id, pw].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
  const root = authShell(
    h('h1', {}, 'Selamat datang 👋'), h('p', { class: 'sub' }, 'Masuk ke Panel Guru, Pengawas & Admin'),
    h('label', { class: 'fl' }, 'Email'), h('div', { class: 'fld' }, h('span', { class: 'ico' }, '✉'), id),
    h('label', { class: 'fl' }, 'Password'), h('div', { class: 'fld' }, h('span', { class: 'ico' }, '🔒'), pw, eye),
    err, btn, h('p', { class: 'foot' }, 'Siswa memakai aplikasi AdaNando, bukan panel ini.'));
  card = root.querySelector('.auth-card');
  $app.append(root);
  id.focus();
}

function changePasswordView() {
  clear($app);
  const o = h('input', { type: 'password', placeholder: 'Password lama', autocomplete: 'current-password' });
  const n = h('input', { type: 'password', placeholder: 'Password baru', autocomplete: 'new-password' });
  const err = h('div', { class: 'autherr', role: 'alert' });
  const btn = h('button', { class: 'primary authbtn', type: 'button' }, 'Simpan');
  const go = async () => {
    err.classList.remove('on'); btn.disabled = true;
    try { const r = await api('POST', '/auth/change-password', { oldPassword: o.value, newPassword: n.value }); token = r.token; sessionStorage.setItem('ada_token', token); me.mustChangePassword = false; toast('Password diganti'); boot(); }
    catch (e) { err.textContent = e.message; err.classList.add('on'); btn.disabled = false; }
  };
  btn.addEventListener('click', go);
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $app.append(authShell(
    h('h1', {}, 'Ganti Password'), h('p', { class: 'sub' }, 'Demi keamanan, ganti password bawaanmu dulu. Minimal 8 karakter, memuat huruf dan angka.'),
    h('label', { class: 'fl' }, 'Password lama'), h('div', { class: 'fld' }, h('span', { class: 'ico' }, '🔒'), o),
    h('label', { class: 'fl' }, 'Password baru'), h('div', { class: 'fld' }, h('span', { class: 'ico' }, '🔑'), n),
    err, btn));
}

// Setelah keluar, kembali ke halaman login/daftar aplikasi AdaNando (bukan layar login panel).
// Alamat aplikasi diambil dari server (APP_URL, atau "/" bila aplikasi web disajikan server yang sama).
// Bila tidak ada, layar login panel tetap dipakai.
async function logout(silent) {
  const hadToken = token;
  const revoke = (!silent && hadToken) ? api('POST', '/auth/logout').catch(() => {}) : Promise.resolve();
  token = ''; me = null; sessionStorage.removeItem('ada_token'); stopTimers();
  await revoke; // pastikan token sudah dicabut di server sebelum pindah halaman
  try {
    // Urutan: APP_URL dari server, lalu alamat aplikasi tempat admin tadi masuk
    const c = await (await fetch('/api/v1/auth/config')).json();
    const target = (c && c.appUrl) || sessionStorage.getItem('ada_app');
    if (target) { location.replace(target); return; }
  } catch (_) { /* abaikan: pakai layar login panel */ }
  loginView();
}

// ---------------------------------------------------------------- kerangka
const NAV = [
  ['dashboard', 'Beranda', ['admin', 'guru', 'pengawas']],
  ['monitor', 'Pantau Ujian', ['admin', 'guru', 'pengawas']],
  ['exams', 'Ujian', ['admin', 'guru']],
  ['questions', 'Bank Soal', ['admin', 'guru']],
  ['students', 'Siswa', ['admin', 'guru']],
  ['potensi', 'Potensi Siswa', ['admin', 'guru']],
  ['announce', 'Pengumuman', ['admin', 'guru']],
  ['subjects', 'Mapel', ['admin', 'guru']],
  ['users', 'Pengguna Staf', ['admin']],
  ['archive', 'Arsip Excel (Admin)', ['admin']],
  ['audit', 'Log Aktivitas', ['admin']],
];
// Menu bawah di HP: 4 menu terpenting + "Lainnya" (membuka daftar menu lengkap)
const BOTTOM = [['dashboard', 'Beranda', '🏠'], ['monitor', 'Pantau', '📡'], ['exams', 'Ujian', '📝'], ['questions', 'Soal', '📚']];
const IND = { l: null, w: null }; // posisi terakhir penanda menu bawah, agar bergeser mulus antar halaman
const VIEWS = {};
let main;

function shell(route) {
  clear($app);
  main = h('div', { class: 'main' });
  main.append(h('div', { class: 'topbar noprint' },
    h('span', { class: 'who-chip' }, `${me.name} · ${me.role}`),
    h('button', { class: 'logout', onclick: () => confirmBox('Keluar dari panel? Kamu akan kembali ke halaman login.', async () => { logout(); }, 'Ya, keluar') }, 'Keluar ⎋')));
  // Layar kecil: sidebar menjadi laci yang dibuka tombol ☰ (CSS menyembunyikan bar ini di layar lebar)
  const layout = h('div', { class: 'layout' },
    h('div', { class: 'mbar noprint' },
      h('img', { src: 'favicon.png', alt: '' }), h('b', { class: 'grow' }, 'AdaNando'),
      h('button', { class: 'mlogout', onclick: () => confirmBox('Keluar dari panel?', async () => { logout(); }, 'Ya, keluar') }, 'Keluar ⎋')),
    h('div', { class: 'scrim', onclick: () => layout.classList.remove('navopen') }),
    h('nav', { class: 'side' }, h('div', { class: 'brand' }, h('img', { src: 'favicon.png', alt: '' }), 'AdaNando'),
      ...NAV.filter((n) => n[2].includes(me.role)).map(([k, label]) => h('a', { class: k === route.name ? 'on' : '', href: '#/' + k, onclick: () => layout.classList.remove('navopen') }, label)),
      h('div', { class: 'who' }, h('div', {}, me.name), h('div', {}, me.role))),
    h('nav', { class: 'bnav noprint' },
      h('span', { class: 'ind', style: IND.l === null ? 'opacity:0' : `left:${IND.l}px;width:${IND.w}px` }),
      ...BOTTOM.filter(([k]) => NAV.some((n) => n[0] === k && n[2].includes(me.role))).map(([k, label, ico]) =>
        h('a', { class: k === route.name ? 'on' : '', href: '#/' + k }, h('span', { class: 'ico' }, ico), label)),
      h('button', { class: BOTTOM.some(([k]) => k === route.name) ? '' : 'on', onclick: () => layout.classList.toggle('navopen') },
        h('span', { class: 'ico' }, '☰'), 'Lainnya')),
    main);
  $app.append(layout);
  requestAnimationFrame(() => {
    const ind = layout.querySelector('.ind'), on = layout.querySelector('.bnav .on');
    if (!ind || !on) return;
    const moved = IND.l !== null && IND.l !== on.offsetLeft;
    if (moved) { ind.classList.add('moving'); setTimeout(() => ind.classList.remove('moving'), 260); }
    ind.style.opacity = '1'; ind.style.left = on.offsetLeft + 'px'; ind.style.width = on.offsetWidth + 'px';
    IND.l = on.offsetLeft; IND.w = on.offsetWidth;
  });
}

function parseRoute() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  return { name: parts[0], arg: parts[1] };
}
let renderTok = 0;
const skeleton = () => h('div', { class: 'skelwrap' },
  h('div', { class: 'skel', style: 'height:26px;width:180px;margin-bottom:10px' }),
  h('div', { class: 'skel', style: 'height:14px;width:260px;margin-bottom:22px' }),
  h('div', { class: 'grid' }, [0, 1, 2, 3].map(() => h('div', { class: 'skel', style: 'height:84px' }))),
  h('div', { class: 'skel', style: 'height:180px;margin-top:16px' }));
// angka pada kartu statistik berhitung naik (easing), bukan muncul tiba-tiba
function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('.stat b').forEach((el) => {
    const t = el.textContent.trim();
    if (!/^\d+$/.test(t)) return;
    const to = Number(t); if (to === 0) return;
    const t0 = performance.now(), dur = 900;
    const tick = (now) => { const k = Math.min(1, (now - t0) / dur); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}
async function render() {
  if (!me) return;
  const tok = ++renderTok;
  stopTimers();
  // exit animation: halaman lama memudar keluar sebentar sebelum diganti
  if (main && main.isConnected && main.children.length) {
    main.classList.add('leaving');
    await new Promise((r) => setTimeout(r, 110));
    if (tok !== renderTok) return;
  }
  const route = parseRoute();
  const view = VIEWS[route.name] || VIEWS.dashboard;
  shell(VIEWS[route.name] ? route : { name: 'dashboard' });
  // skeleton tampil selama data dimuat, hilang begitu isi halaman masuk
  const sk = skeleton(); main.append(sk);
  const mo = new MutationObserver(() => { if (main.children.length > 2) { sk.remove(); mo.disconnect(); } });
  mo.observe(main, { childList: true });
  try { await view(route.arg); } catch (e) { if (e.message !== 'Sesi berakhir') main.append(h('div', { class: 'card err' }, e.message)); }
  sk.remove(); mo.disconnect();
  if (tok === renderTok) countUp(main);
}
window.addEventListener('hashchange', render);

async function boot() {
  if (!token) return loginView();
  try { me = (await api('GET', '/auth/me')).user; } catch (_) { return loginView(); }
  if (!['admin', 'guru', 'pengawas'].includes(me.role)) { toast('Akun ini bukan guru/pengawas/admin', true); return logout(true); }
  if (me.mustChangePassword) return changePasswordView();
  render();
}

const pageHead = (title, sub, ...actions) => h('div', { class: 'head' }, h('div', { class: 'grow' }, h('h1', {}, title), sub ? h('div', { class: 'muted' }, sub) : null), ...actions);
const table = (heads, rows) => {
  const wrap = h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: heads.length, class: 'muted' }, 'Belum ada data.')))));
  // Di HP tabel tampil sebagai kartu: tiap sel diberi label kolomnya (CSS memakai data-label)
  wrap.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.hasAttribute('colspan')) td.setAttribute('data-label', heads[i] || ''); }));
  return wrap;
};

// ---------------------------------------------------------------- Beranda
VIEWS.dashboard = async () => {
  const d = await api('GET', '/admin/dashboard');
  const stat = (n, l) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, l));
  const done = d.checklist.filter((c) => c.done).length;
  const next = d.checklist.find((c) => !c.done);
  main.append(pageHead('Beranda', `Halo, ${me.name} (${me.role})`),
    h('div', { class: 'grid' }, stat(d.runningNow, 'Sedang ujian sekarang'), stat(d.violationsToday, 'Pelanggaran 24 jam'), stat(d.publishedExams, 'Ujian aktif'), stat(d.students, 'Siswa'), stat(d.questions, 'Butir soal')),
    me.role === 'pengawas' ? h('div', { class: 'card mt' }, h('h2', {}, 'Tugas pengawas'), h('p', {}, 'Buka menu ', h('b', {}, 'Pantau Ujian'), ' untuk melihat peserta yang sedang mengerjakan, menambah waktu, atau mengumpulkan paksa. Peringatan pelanggaran muncul otomatis di layar pantau.'))
    : h('div', { class: 'card mt' }, h('h2', {}, `Langkah penyelenggaraan ujian (${done} dari ${d.checklist.length} selesai)`),
      h('div', { class: 'progress' }, h('i', { style: `width:${Math.round((done / d.checklist.length) * 100)}%` })),
      next ? h('p', { class: 'muted' }, 'Langkah berikutnya: ', h('b', {}, next.label)) : h('p', {}, '🎉 Semua langkah sudah dilakukan.'),
      ...d.checklist.map((c, i) => h('div', { class: 'chk' + (c.done ? ' done' : '') }, h('div', { class: 'dot' }, c.done ? '✓' : String(i + 1)),
        h('div', { style: 'flex:1' }, h('b', {}, c.label), h('div', { class: 'muted' }, c.hint)), h('a', { href: c.link }, 'Buka →')))));
};

// ---------------------------------------------------------------- Mapel
VIEWS.subjects = async () => {
  const { items } = await api('GET', '/admin/subjects');
  const add = () => { const id = h('input', { placeholder: 'mis. mtk-xi' }); const code = h('input', { placeholder: 'MTK' }); const name = h('input', { placeholder: 'Matematika Kelas XI' });
    modal('Mapel Baru', h('div', {}, h('label', {}, 'ID (huruf kecil, tanpa spasi)'), id, h('label', {}, 'Singkatan'), code, h('label', {}, 'Nama'), name),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Simpan', primary: true, onclick: async (x) => { await api('POST', '/admin/subjects', { id: id.value, code: code.value, name: name.value }); x(); render(); } }] }); };
  main.append(pageHead('Mata Pelajaran', 'Subtes UTBK bawaan + mapel sekolah buatanmu sendiri', h('button', { class: 'primary', onclick: add }, '+ Mapel')),
    table(['ID', 'Singkatan', 'Nama', 'Soal', 'Jenis', ''], items.map((s) => h('tr', {}, h('td', {}, s.id), h('td', {}, s.code), h('td', {}, s.name), h('td', {}, s.questions), h('td', {}, h('span', { class: 'tag ' + (s.isUtbk ? 'info' : '') }, s.isUtbk ? 'UTBK' : 'Sekolah')),
      h('td', { class: 'right' }, s.isUtbk ? null : h('button', { class: 'sm danger', onclick: () => confirmBox(`Hapus mapel ${s.name}?`, async () => { await api('DELETE', '/admin/subjects/' + s.id); render(); }) }, 'Hapus'))))));
};

// ---------------------------------------------------------------- Siswa & Pengguna
const credsTable = (created) => table(['Nama', 'Login (email)', 'Password sementara'], created.map((c) => h('tr', {}, h('td', {}, c.nama), h('td', {}, c.email), h('td', {}, h('b', {}, c.password)))));

function showCreds(title, created, errors) {
  modal(title, h('div', {}, h('p', { class: 'muted' }, 'Password hanya tampil SEKALI di sini. Unduh / cetak sekarang. Siswa wajib menggantinya saat login pertama.'),
    created.length ? credsTable(created) : null,
    errors && errors.length ? h('div', {}, h('h3', {}, `${errors.length} baris gagal`), h('ul', {}, errors.map((e) => h('li', { class: 'err' }, `Baris ${e.row}: ${e.message}`)))) : null),
    { wide: true, buttons: [{ label: 'Cetak', onclick: () => { window.print(); return false; } },
      { label: 'Unduh CSV', onclick: () => { downloadCsv([['Nama', 'Login (email)', 'Password sementara'], ...created.map((c) => [c.nama, c.email, c.password])], 'kartu-login-siswa.csv'); return false; } },
      { label: 'Tutup', primary: true, onclick: (x) => { x(); render(); } }] });
}

const SOURCE = { latihan: 'Latihan', tryout: 'Try Out', ujian: 'Ujian', mabar: 'Mabar' };
const ROOM_STATUS = { waiting: ['Menunggu', 'warn'], running: ['Berlangsung', 'ok'], finished: ['Selesai', 'info'], closed: ['Ditutup', ''] };

const showStudentProfile = guard(async (userId, fallbackName = 'Siswa') => {
  const d = await api('GET', '/admin/potensi/' + userId);
  const st = d.student || { name: fallbackName };
  const tryouts = d.tryouts || [];
  const mabars = d.mabars || [];
  modal(`Profil & Potensi: ${st.name}`, h('div', {},
    h('div', { class: 'muted', style: 'margin-bottom:10px' },
      [st.email, st.isActive === false ? 'Akun diblokir' : 'Aktif', st.lastLoginAt ? `Login terakhir ${fmtDate(st.lastLoginAt)}` : null].filter(Boolean).join(' · ')),
    h('h3', {}, 'Potensi per subtes / mapel'),
    table(['Subtes', 'Sesi', 'Akurasi', 'Poin terbaik'], d.subtests.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.sessions),
      h('td', {}, h('div', { class: 'bar-pct' }, h('i', { style: `width:${x.accuracy}%` })), `${x.accuracy}%`), h('td', {}, x.best)))),
    h('h3', {}, `Hasil Try Out Mandiri & Ujian (${tryouts.length})`),
    table(['Waktu', 'Judul', 'Jenis', 'Benar / Salah', 'Nilai', 'Poin', 'Pelanggaran', 'Status'], tryouts.map((t) => h('tr', {},
      h('td', { class: 'nowrap' }, fmtDate(t.finishedAt || t.startedAt)),
      h('td', {}, h('b', {}, t.title)),
      h('td', {}, h('span', { class: 'tag ' + (t.kind === 'tryout' ? 'info' : 'warn') }, t.kind === 'tryout' ? 'Try Out Mandiri' : 'Ujian')),
      h('td', {}, `${t.correct}/${t.total} (S ${t.wrong})`),
      h('td', {}, h('b', {}, `${t.score}`)),
      h('td', {}, t.points),
      h('td', {}, t.violations || 0),
      h('td', {}, t.status === 'running' ? 'Mengerjakan' : REASON[t.endReason] || 'Selesai')))),
    h('h3', {}, `Hasil Mabar / Belajar Bareng (${mabars.length})`),
    table(['Waktu', 'Kode', 'Mapel', 'Peringkat', 'Benar / Salah', 'Skor', 'Status'], mabars.map((m) => {
      const [lbl, cls] = ROOM_STATUS[m.roomStatus] || [m.roomStatus, ''];
      return h('tr', {},
        h('td', { class: 'nowrap' }, fmtDate(m.submittedAt || m.startedAt)),
        h('td', {}, h('b', {}, m.code)),
        h('td', {}, m.subtestName),
        h('td', {}, m.rank ? `#${m.rank} dari ${m.totalPlayers}` : '—'),
        h('td', {}, m.submitted ? `${m.correct}/${m.questionCount} (S ${m.wrong})` : '—'),
        h('td', {}, m.submitted ? h('b', {}, m.score) : '—'),
        h('td', {}, h('span', { class: 'tag ' + cls }, !m.submitted && m.roomStatus === 'finished' ? 'Tidak kumpul' : lbl)));
    })),
    h('h3', {}, 'Riwayat aktivitas terbaru'),
    table(['Waktu', 'Jenis', 'Subtes', 'Benar', 'Salah', 'Poin'], d.recent.map((x) => h('tr', {}, h('td', { class: 'nowrap' }, fmtDate(x.at)), h('td', {}, h('span', { class: 'tag' }, SOURCE[x.source] || x.source)), h('td', {}, x.name), h('td', {}, `${x.correct}/${x.total}`), h('td', {}, x.wrong), h('td', {}, x.points))))),
    { wide: true, buttons: [{ label: 'Tutup', primary: true, onclick: (c) => c() }] });
});

VIEWS.students = async () => {
  const state = { q: '', page: 1 };
  const box = h('div');
  let reqSeq = 0;
  const load = guard(async () => {
    const seq = ++reqSeq;
    const qs = new URLSearchParams({ role: 'siswa', page: state.page, limit: 50 });
    if (state.q) qs.set('q', state.q);
    const r = await api('GET', '/admin/users?' + qs);
    if (seq !== reqSeq) return;
    clear(box);
    box.append(table(['Nama', 'Email', 'Status', 'Login terakhir', ''], r.items.map((u) => h('tr', {},
      h('td', {}, h('button', { type: 'button', class: 'link', title: 'Lihat profil, potensi, try out & mabar', onclick: () => showStudentProfile(u.id, u.name) }, u.name)), h('td', {}, u.email),
      h('td', {}, h('span', { class: 'tag ' + (u.online ? 'ok' : '') }, u.online ? 'Online' : 'Offline'),
        u.locked ? [' ', h('span', { class: 'tag bad' }, 'Terkunci')] : null,
        !u.isActive ? [' ', h('span', { class: 'tag bad' }, 'Diblokir')] : null),
      h('td', {}, fmtDate(u.lastLoginAt)),
      h('td', { class: 'right nowrap' }, [
        h('button', { class: 'sm', onclick: () => showStudentProfile(u.id, u.name) }, 'Profil'), ' ',
        ...(me.role === 'admin' ? [
          h('button', { class: 'sm', onclick: () => userForm(u, 'siswa') }, 'Ubah'), ' ',
          h('button', { class: 'sm', onclick: () => confirmBox(`Reset password ${u.name}?`, async () => { const x = await api('POST', `/admin/users/${u.id}/reset-password`); showCreds('Password Baru', [{ nama: u.name, email: u.email, password: x.password }]); }, 'Reset') }, 'Reset PW'), ' ',
          u.locked ? [h('button', { class: 'sm', onclick: guard(async () => { await api('POST', `/admin/users/${u.id}/unlock`); load(); }) }, 'Buka kunci'), ' '] : null,
          h('button', { class: 'sm danger', onclick: () => confirmBox(`Hapus permanen ${u.name}? Seluruh riwayat ujian, latihan, dan mabar akun ini akan ikut terhapus.`, async () => { await api('DELETE', '/admin/users/' + u.id); load(); }) }, 'Hapus'),
        ] : []),
      ])))),
      h('div', { class: 'muted mt' }, `${r.total} siswa · halaman ${r.page}`),
      h('div', { class: 'bar mt' }, h('button', { disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, '‹ Sebelumnya'), h('button', { disabled: r.page * r.limit >= r.total, onclick: () => { state.page++; load(); } }, 'Berikutnya ›')));
  });
  const runSearch = debounce((val) => { state.q = val; state.page = 1; load(); });
  const search = h('input', {
    placeholder: 'Cari nama / email',
    oninput: (e) => runSearch(e.target.value),
    onkeydown: (e) => { if (e.key === 'Enter') { state.q = e.target.value; state.page = 1; load(); } },
  });
  const importer = () => {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    modal('Impor Siswa dari CSV', h('div', {}, h('p', {}, 'Kolom: ', h('b', {}, 'nama, email'), '. Bisa disimpan dari Excel sebagai CSV.'),
      h('button', { onclick: () => downloadCsv([['nama', 'email'], ['Budi Santoso', 'budi@contoh.com'], ['Siti Aminah', 'siti@contoh.com']], 'template-siswa.csv') }, 'Unduh template'), h('label', {}, 'Berkas CSV'), file),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Impor', primary: true, onclick: async (x) => {
        if (!file.files[0]) { toast('Pilih berkas dulu', true); return false; }
        const rows = csvToObjects(await readFile(file.files[0]));
        if (!rows.length) { toast('Berkas kosong / tanpa header', true); return false; }
        const r = await api('POST', '/admin/users/import', { rows }); x(); showCreds(`Impor selesai: ${r.created.length} akun dibuat`, r.created, r.errors);
      } }] });
  };
  const importerExcel = () => {
    const file = h('input', { type: 'file', accept: '.xlsx' });
    modal('Impor Siswa dari Excel', h('div', {}, h('p', {}, 'Kolom: ', h('b', {}, 'nama, email'), '. Setiap siswa mendapat password sementara yang tampil sekali.'),
      h('button', { onclick: guard(() => download('/admin/users/template-siswa.xlsx', 'template-siswa.xlsx')) }, 'Unduh templat Excel'), h('label', {}, 'Berkas Excel (.xlsx)'), file),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Impor', primary: true, onclick: async (x) => {
        if (!file.files[0]) { toast('Pilih berkas dulu', true); return false; }
        const fd = new FormData(); fd.append('excel', file.files[0]);
        const r = await api('POST', '/admin/users/import-excel', fd); x(); showCreds(`Impor selesai: ${r.created.length} akun dibuat`, r.created, r.errors);
      } }] });
  };
  main.append(pageHead('Siswa', 'Kelola akun siswa', me.role === 'admin' ? [h('button', { onclick: importerExcel }, 'Impor Excel'), h('button', { onclick: importer }, 'Impor CSV'), h('button', { class: 'primary', onclick: () => userForm(null, 'siswa') }, '+ Siswa')] : null),
    h('div', { class: 'bar' }, search), box);
  load();

  function userForm(u, role) {
    const f = { name: h('input', { value: u ? u.name : '' }), email: h('input', { value: u ? u.email : '' }),
      pw: h('input', { type: 'text', placeholder: 'Minimal 8 karakter', autocomplete: 'off' }),
      act: h('input', { type: 'checkbox', checked: u ? u.isActive : true }) };
    modal(u ? 'Ubah Siswa' : 'Siswa Baru', h('div', {}, h('label', {}, 'Nama'), f.name, h('label', {}, 'Email'), f.email,
      u ? null : [h('label', {}, 'Password'), f.pw, h('div', { class: 'muted' }, 'Password ini dipakai siswa untuk login. Catat dan berikan ke siswa.')],
      u ? h('label', { class: 'inline' }, f.act, 'Akun aktif') : null),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Simpan', primary: true, onclick: async (x) => {
        const body = { name: f.name.value, email: f.email.value, role };
        if (!u) {
          if (f.pw.value.length < 8) { toast('Password minimal 8 karakter', true); return false; }
          body.password = f.pw.value;
        }
        if (u) { body.isActive = f.act.checked; await api('PUT', '/admin/users/' + u.id, body); x(); load(); }
        else { const r = await api('POST', '/admin/users', body); x(); showCreds('Akun Dibuat', [{ nama: body.name, email: r.email, password: r.password }]); }
      } }] });
  }
};

VIEWS.users = async () => {
  const [a, g, pg] = await Promise.all([api('GET', '/admin/users?role=admin&limit=200'), api('GET', '/admin/users?role=guru&limit=200'), api('GET', '/admin/users?role=pengawas&limit=200')]);
  const form = (u) => {
    const name = h('input', { value: u ? u.name : '' }); const email = h('input', { value: u ? u.email : '' });
    const role = h('select', {}, ['guru', 'pengawas', 'admin'].map((r) => h('option', { value: r, selected: u && u.role === r }, r)));
    const act = h('input', { type: 'checkbox', checked: u ? u.isActive : true });
    modal(u ? 'Ubah Akun' : 'Guru / Admin Baru', h('div', {}, h('label', {}, 'Nama'), name, h('label', {}, 'Email'), email, h('label', {}, 'Role'), role, u ? h('label', { class: 'inline' }, act, 'Akun aktif') : null),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Simpan', primary: true, onclick: async (x) => {
        const body = { name: name.value, email: email.value, role: role.value };
        if (u) { body.isActive = act.checked; await api('PUT', '/admin/users/' + u.id, body); x(); render(); }
        else { const r = await api('POST', '/admin/users', body); x(); showCreds('Akun Dibuat', [{ nama: body.name, email: r.email, password: r.password }]); }
      } }] });
  };
  main.append(pageHead('Pengguna Staf', 'Admin, guru, dan pengawas ruangan', h('button', { class: 'primary', onclick: () => form() }, '+ Akun')),
    table(['Nama', 'Email', 'Role', 'Status', ''], [...a.items, ...g.items, ...pg.items].map((u) => h('tr', {}, h('td', {}, u.name), h('td', {}, u.email), h('td', {}, h('span', { class: 'tag info' }, u.role)),
      h('td', {}, u.isActive ? h('span', { class: 'tag ok' }, 'Aktif') : h('span', { class: 'tag' }, 'Nonaktif')),
      h('td', { class: 'right nowrap' }, h('button', { class: 'sm', onclick: () => form(u) }, 'Ubah'), ' ',
        h('button', { class: 'sm', onclick: () => confirmBox(`Reset password ${u.name}?`, async () => { const x = await api('POST', `/admin/users/${u.id}/reset-password`); showCreds('Password Baru', [{ nama: u.name, email: u.email, password: x.password }]); }, 'Reset') }, 'Reset PW'))))));
};

// ---------------------------------------------------------------- Bank soal
// ---------------------------------------------------------------- Rumus (KaTeX) & pratinjau soal
function renderMath(el, text) {
  clear(el);
  const parts = String(text || '').split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g);
  parts.forEach((p) => {
    if (!p) return;
    const block = p.length > 4 && p.startsWith('$$') && p.endsWith('$$');
    const inline = !block && p.length > 2 && p.startsWith('$') && p.endsWith('$');
    if ((block || inline) && window.katex) {
      const span = h('span', { class: block ? 'mathblock' : '' });
      try { window.katex.render(p.slice(block ? 2 : 1, block ? -2 : -1), span, { throwOnError: false, displayMode: block }); el.append(span); } catch (_) { el.append(p); }
    } else el.append(p);
  });
  return el;
}
const mathPreview = (textarea) => {
  const box = h('div', { class: 'mathprev' });
  const upd = () => renderMath(box, textarea.value || '(pratinjau rumus muncul di sini)');
  textarea.addEventListener('input', upd); upd();
  return h('div', {}, box, h('div', { class: 'muted' }, 'Rumus: tulis di antara tanda $ ... $, mis. $\\frac{a}{b}$, $x^2$, $\\sqrt{16}$. Rumus besar: $$ ... $$.'));
};
function beep() {
  try { const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(); const g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.08; o.start(); setTimeout(() => { o.stop(); c.close(); }, 220); } catch (_) { /* tanpa suara */ }
}
const mathEl = (text, tag = 'div') => renderMath(h(tag), text);
function questionView(q, { key = true } = {}) {
  const opts = (q.options || []).map((o, i) => h('div', { class: 'opt-row' + (key && i === q.correctIndex ? ' right' : '') },
    h('b', {}, 'ABCDEF'[i] + '.'), h('div', {}, o ? mathEl(o) : null, q.optionImages && q.optionImages[i] ? h('img', { class: 'thumb', src: q.optionImages[i], alt: '' }) : null), key && i === q.correctIndex ? h('span', { class: 'tag ok' }, 'KUNCI') : null));
  return h('div', { class: 'qprev' }, q.passage ? h('div', { class: 'card muted' }, mathEl(q.passage)) : null, mathEl(q.text), q.imageUrl ? h('img', { class: 'thumb', style: 'max-height:240px', src: q.imageUrl, alt: '' }) : null, ...opts,
    key && q.explanation ? h('div', { class: 'mathprev' }, h('b', {}, 'Pembahasan: '), mathEl(q.explanation, 'span')) : null);
}
const previewQuestion = (q) => modal(`Pratinjau soal #${q.id} (tampilan siswa; kunci ditandai hijau)`, questionView(q), { wide: true, buttons: [{ label: 'Tutup', primary: true, onclick: (c) => c() }] });
const previewExam = guard(async (e) => {
  const d = await api('GET', `/admin/exams/${e.id}/preview`);
  modal(`Pratinjau naskah: ${d.exam.title}`, h('div', {}, ...d.sections.map((sec, i) => h('div', { class: 'card' },
    h('h3', {}, `Bagian ${i + 1}: ${sec.name} · ${sec.minutes} menit`),
    h('p', { class: 'muted' }, sec.mode === 'fixed' ? `Soal tetap (${sec.questions.length} butir), diacak urutannya per siswa.` : `Diambil ACAK ${sec.requested} dari kumpulan ${sec.poolSize} soal per siswa. Contoh di bawah hanya sebagian kumpulan soal.`),
    ...sec.questions.map((q, n) => h('div', { style: 'border-top:1px solid var(--line);padding:8px 0' }, h('b', {}, `${n + 1}. `), questionView(q)))))),
    { wide: true, buttons: [{ label: 'Tutup', primary: true, onclick: (c) => c() }] });
});

const TINGKAT = ['', 'mudah', 'sedang', 'sulit'];

/** Hasil impor: jumlah masuk, daftar baris yang dilewati / gagal (maks. 200 ditampilkan) + laporan CSV lengkap. */
function showImportReport(res) {
  const errs = res.errors || [];
  const dups = errs.filter((e) => /sudah ada|kembar/i.test(e.message)).length; // soal ganda yang otomatis dilewati
  const body = h('div', {},
    h('p', {}, h('b', {}, `${res.created} soal berhasil masuk`), res.images ? `, ${res.images} gambar tersimpan` : '', errs.length ? `, ${errs.length} baris dilewati / gagal${dups ? ` (${dups} di antaranya soal ganda)` : ''}.` : '.'),
    errs.length ? h('div', {}, h('p', { class: 'muted' }, 'Soal yang sama dengan yang sudah ada di Bank Soal (atau kembar di dalam berkas) dilewati otomatis, jadi tidak ada soal dobel. Perbaiki baris lain yang gagal di berkasmu lalu impor ulang.'),
      h('div', { style: 'max-height:40vh;overflow:auto' }, h('ul', {}, errs.slice(0, 200).map((e) => h('li', { class: 'err' }, `Baris ${e.row}: ${e.message}`)))),
      errs.length > 200 ? h('p', { class: 'muted' }, `…dan ${errs.length - 200} lainnya (lengkap di laporan CSV).`) : null) : null);
  modal('Hasil impor', body, { wide: true, buttons: [
    errs.length ? { label: 'Unduh laporan galat (CSV)', onclick: () => { downloadCsv([['baris', 'alasan'], ...errs.map((e) => [e.row, e.message])], 'laporan-galat-impor.csv'); return false; } } : null,
    { label: 'Tutup', primary: true, onclick: (c) => c() },
  ].filter(Boolean) });
}

const LABEL = 'ABCDEF';
VIEWS.questions = async () => {
  const subs = (await api('GET', '/admin/subjects')).items;
  const state = { subtestId: '', usage: '', q: '', page: 1 };
  const box = h('div');
  let reqSeq = 0;
  const load = guard(async () => {
    const seq = ++reqSeq;
    const qs = new URLSearchParams({ page: state.page, limit: 25 });
    ['subtestId', 'usage', 'q'].forEach((k) => state[k] && qs.set(k, state[k]));
    const r = await api('GET', '/admin/questions?' + qs);
    if (seq !== reqSeq) return;
    clear(box);
    box.append(table(['#', 'Mapel', 'Soal', 'Kunci', 'Tingkat', 'Status', ''], r.items.map((q) => h('tr', {},
      h('td', {}, q.number), h('td', {}, q.subtestId.toUpperCase()), h('td', { style: 'max-width:520px' }, h('div', {}, (q.imageUrl || (q.optionImages || []).some(Boolean) ? '🖼️ ' : '') + q.text.slice(0, 140) + (q.text.length > 140 ? '…' : '')),
        q.passage ? h('div', { class: 'muted', style: 'font-size:12px;margin-top:2px' }, '📖 ' + q.passage.slice(0, 110) + (q.passage.length > 110 ? '…' : '')) : null),
      h('td', {}, LABEL[q.correctIndex]), h('td', {}, TINGKAT[q.difficulty] || ''), h('td', {}, h('span', { class: 'tag ' + (q.usage === 'ujian' ? 'warn' : q.usage === 'latihan' ? 'info' : '') }, q.usage)),
      h('td', { class: 'right nowrap' }, h('button', { class: 'sm', onclick: () => previewQuestion(q) }, 'Lihat'), ' ',
        (me.role === 'admin' || q.createdBy === me.id) ? [h('button', { class: 'sm', onclick: () => form(q) }, 'Ubah'), ' ', h('button', { class: 'sm danger', onclick: () => confirmBox('Hapus soal ini?', async () => { await api('DELETE', '/admin/questions/' + q.id); load(); }) }, 'Hapus')] : h('span', { class: 'muted', title: 'Soal milik guru lain / bawaan: hanya pembuat atau admin yang boleh mengubah' }, '🔒'))))),
      h('div', { class: 'muted mt' }, `${r.total} soal · halaman ${r.page} dari ${Math.max(1, Math.ceil(r.total / r.limit))}`),
      h('div', { class: 'bar mt' }, h('button', { disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, '‹'), h('button', { disabled: r.page * r.limit >= r.total, onclick: () => { state.page++; load(); } }, '›')));
  });

  // Pemilih gambar: pratinjau + pilih berkas + hapus. onChange({file}) atau onChange({remove: true}).
  function imagePicker(initialUrl, onChange) {
    let url = initialUrl || null;
    const wrap = h('div', { class: 'imgpick' });
    const draw = () => {
      clear(wrap);
      if (url) wrap.append(h('img', { class: 'thumb', src: url, alt: 'pratinjau gambar' }));
      wrap.append(h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', onchange: (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (file.size > 3 * 1024 * 1024) { toast('Gambar maksimal 3 MB', true); e.target.value = ''; return; }
        url = URL.createObjectURL(file); onChange({ file }); draw();
      } }));
      if (url) wrap.append(h('button', { class: 'sm danger', type: 'button', onclick: () => { url = null; onChange({ remove: true }); draw(); } }, 'Hapus gambar'));
    };
    draw();
    return wrap;
  }

  function form(q) {
    const f = {
      sub: h('select', {}, subs.map((s) => h('option', { value: s.id, selected: q ? q.subtestId === s.id : s.id === state.subtestId }, `${s.code} — ${s.name}`))),
      passage: h('textarea', { placeholder: 'Teks bacaan / wacana (opsional)' }, q && q.passage ? q.passage : ''), text: h('textarea', {}, q ? q.text : ''),
      exp: h('textarea', { placeholder: 'Pembahasan (tampil ke siswa setelah ujian selesai)' }, q && q.explanation ? q.explanation : ''),
      usage: h('select', {}, [['semua', 'Semua (latihan & ujian)'], ['ujian', 'Khusus ujian (tidak muncul di latihan)'], ['latihan', 'Khusus latihan']].map(([v, l]) => h('option', { value: v, selected: (q ? q.usage : 'ujian') === v }, l))),
    };
    let correct = q ? q.correctIndex : 0;
    const opts = q ? [...q.options] : ['', '', '', '', ''];
    while (opts.length < 5) opts.push('');
    const optUrl = opts.map((_, i) => (q && q.optionImages ? q.optionImages[i] || null : null));
    const optFile = opts.map(() => null); const optRemove = new Set();
    let qFile = null; let qRemove = false;

    // Huruf A–E adalah tombol besar: ketuk untuk menandai jawaban yang BENAR (jelas di HP maupun laptop)
    const optBox = h('div'); const rows = []; const keys = [];
    const keyInfo = h('div', { class: 'keyinfo' });
    const paintKey = () => {
      rows.forEach((r, i) => r.classList.toggle('right', i === correct));
      keys.forEach((k, i) => { k.classList.toggle('on', i === correct); k.setAttribute('aria-pressed', String(i === correct)); k.textContent = i === correct ? `${LABEL[i]} ✓` : LABEL[i]; });
      keyInfo.textContent = `Jawaban benar: pilihan ${LABEL[correct]}`;
    };
    opts.forEach((o, i) => {
      const k = h('button', { type: 'button', class: 'keybtn', title: 'Tandai sebagai jawaban yang benar', onclick: () => { correct = i; paintKey(); } }, LABEL[i]);
      keys.push(k);
      const row = h('div', { class: 'opt' }, k,
        h('div', { class: 'optbody' }, h('input', { type: 'text', value: o, placeholder: 'Teks pilihan (boleh kosong bila memakai gambar)', oninput: (e) => { opts[i] = e.target.value; } }),
          imagePicker(optUrl[i], (c) => { if (c.file) { optFile[i] = c.file; optRemove.delete(i); } else { optFile[i] = null; optRemove.add(i); } })));
      rows.push(row); optBox.append(row);
    });
    paintKey();

    modal(q ? `Ubah Soal #${q.id}` : 'Soal Baru', h('div', {}, h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Mapel'), f.sub), h('div', {}, h('label', {}, 'Pemakaian'), f.usage)),
      h('label', {}, 'Wacana'), f.passage, h('label', {}, 'Pertanyaan'), f.text, mathPreview(f.text),
      h('label', {}, 'Gambar pertanyaan (opsional, PNG/JPG/GIF/WEBP, maks. 3 MB)'),
      imagePicker(q ? q.imageUrl : null, (c) => { if (c.file) { qFile = c.file; qRemove = false; } else { qFile = null; qRemove = true; } }),
      h('label', {}, 'Pilihan jawaban — ketuk huruf (A–E) untuk menandai jawaban yang BENAR'), keyInfo, optBox, h('label', {}, 'Pembahasan'), f.exp,
      h('p', { class: 'muted' }, 'Tips: soal yang dipakai untuk ujian sebaiknya berstatus "Khusus ujian" agar kuncinya tidak terbuka lewat mode latihan siswa.')),
      { wide: true, buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Simpan', primary: true, onclick: async (x) => {
        // buang pilihan kosong di ujung (tanpa teks dan tanpa gambar)
        let count = opts.length;
        while (count > 2 && !opts[count - 1].trim() && !optFile[count - 1] && !(optUrl[count - 1] && !optRemove.has(count - 1))) count--;
        if (correct >= count || (!opts[correct].trim() && !optFile[correct] && !(optUrl[correct] && !optRemove.has(correct)))) {
          throw new Error(`Pilihan ${LABEL[correct]} ditandai sebagai jawaban benar tetapi masih kosong. Isi teks/gambarnya, atau ketuk huruf pilihan lain.`);
        }
        const data = { subtestId: f.sub.value, passage: f.passage.value, text: f.text.value, options: opts.slice(0, count), correctIndex: correct, explanation: f.exp.value, usage: f.usage.value,
          removeQuestionImage: qRemove, removeOptionImages: [...optRemove] };
        const fd = new FormData();
        fd.append('data', JSON.stringify(data));
        if (qFile) fd.append('questionImage', qFile);
        optFile.forEach((file, i) => { if (file && i < count) fd.append('optionImage' + i, file); });
        const url = q ? `/admin/questions/${q.id}/multipart` : '/admin/questions/multipart';
        try { await api(q ? 'PUT' : 'POST', url, fd); } catch (e) {
          if (!(e.data && e.data.code === 'DUPLICATE')) throw e;
          if (!window.confirm(`${e.message}\nTetap simpan sebagai soal baru?`)) return false;
          fd.set('data', JSON.stringify({ ...data, allowDuplicate: true }));
          await api(q ? 'PUT' : 'POST', url, fd);
        }
        x(); load();
      } }] });
  }

  // Impor Excel (.xlsx) + ZIP gambar
  const importExcel = () => {
    const xl = h('input', { type: 'file', accept: '.xlsx' }); const zp = h('input', { type: 'file', accept: '.zip' });
    modal('Impor Soal dari Excel + ZIP Gambar', h('div', {},
      h('p', {}, 'Isi Excel memakai templat (kolom: mapel, soal, gambar_soal, a, gambar_a … e, gambar_e, kunci, pembahasan, wacana, pemakaian). Tulis NAMA FILE gambar di kolom gambar_…; semua gambar dimasukkan ke satu berkas .zip.'),
      h('button', { onclick: guard(() => download('/admin/questions/template.xlsx', 'template-soal.xlsx')) }, 'Unduh templat Excel'),
      h('label', {}, 'Berkas Excel (.xlsx)'), xl, h('label', {}, 'ZIP gambar (opsional bila tanpa gambar)'), zp),
      { wide: true, buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Impor', primary: true, onclick: async (x) => {
        if (!xl.files[0]) { toast('Pilih berkas Excel dulu', true); return false; }
        const fd = new FormData(); fd.append('excel', xl.files[0]); if (zp.files[0]) fd.append('images', zp.files[0]);
        const res = await api('POST', '/admin/questions/import-excel', fd); x();
        showImportReport(res);
        render();
      } }] });
  };

  const importer = () => {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    modal('Impor Soal dari CSV', h('div', {}, h('p', {}, 'Kolom: ', h('b', {}, 'mapel, soal, a, b, c, d, e, kunci, pembahasan, wacana, pemakaian, tingkat'), '. Kunci berisi huruf A–F. Pemakaian: ujian / latihan / semua. Tingkat: 1–3 (mudah/sedang/sulit). "mapel" boleh ID, singkatan, atau nama mapel. Berkas hasil ekspor CSV bisa langsung diimpor ulang.'),
      h('button', { onclick: () => downloadCsv([['mapel', 'soal', 'a', 'b', 'c', 'd', 'e', 'kunci', 'pembahasan', 'wacana', 'pemakaian', 'tingkat'], ['pu', 'Contoh soal 2 + 2 = …', '3', '4', '5', '6', '7', 'B', 'Dua tambah dua sama dengan empat.', '', 'ujian', '2']], 'template-soal.csv') }, 'Unduh template'), h('label', {}, 'Berkas CSV'), file),
      { buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Impor', primary: true, onclick: async (x) => {
        if (!file.files[0]) { toast('Pilih berkas dulu', true); return false; }
        const rows = csvToObjects(await readFile(file.files[0]));
        if (!rows.length) { toast('Berkas kosong / tanpa header', true); return false; }
        const letters = ['a', 'b', 'c', 'd', 'e', 'f'];
        const level = (v) => { const t = String(v || '').trim().toLowerCase(); return ['1', 'mudah'].includes(t) ? 1 : ['3', 'sulit'].includes(t) ? 3 : 2; };
        const questions = rows.map((r) => {
          let last = -1; letters.forEach((k, i) => { if ((r[k] || '').trim()) last = i; });
          return { subtestId: r.mapel, text: r.soal, options: letters.slice(0, last + 1).map((k) => r[k] || ''), correctIndex: 'ABCDEF'.indexOf((r.kunci || '').trim().toUpperCase()),
            explanation: r.pembahasan, passage: r.wacana, usage: (r.pemakaian || 'ujian').toLowerCase(), difficulty: level(r.tingkat) };
        });
        let created = 0; const errors = [];
        for (let i = 0; i < questions.length; i += 400) {
          toast(`Mengimpor ${Math.min(i + 400, questions.length)} / ${questions.length} soal…`);
          const res = await api('POST', '/admin/questions/import', { questions: questions.slice(i, i + 400) });
          created += res.created; res.errors.forEach((e) => errors.push({ row: e.row + i + 1, message: e.message })); // +1: baris header
        }
        x(); showImportReport({ created, errors, images: 0 }); render();
      } }] });
  };

  // Ekspor (khusus admin: berkas berisi kunci jawaban)
  const exporter = () => {
    const filtered = !!(state.subtestId || state.usage || state.q);
    const scope = h('select', {}, h('option', { value: filtered ? 'filter' : 'all' }, filtered ? 'Sesuai filter saat ini' : 'Semua soal'), filtered ? h('option', { value: 'all' }, 'Semua soal (abaikan filter)') : null);
    const fmt = h('select', {}, [['zip', 'Excel + ZIP gambar (lengkap, siap diimpor ulang)'], ['xlsx', 'Excel (.xlsx), tanpa berkas gambar'], ['csv', 'CSV, tanpa gambar']].map(([v, l]) => h('option', { value: v }, l)));
    modal('Ekspor Bank Soal', h('div', {}, h('p', {}, '🔒 Berkas berisi ', h('b', {}, 'kunci jawaban dan pembahasan'), ', jadi RAHASIA. Hanya admin yang bisa mengekspor, dan setiap ekspor tercatat di Log Aktivitas. Kolomnya sama dengan menu impor, jadi berkas ini bisa diimpor ulang.'),
      h('label', {}, 'Soal yang diekspor'), scope, h('label', {}, 'Format'), fmt),
      { buttons: [{ label: 'Batal', onclick: (c) => c() }, { label: 'Ekspor', primary: true, onclick: async (c) => {
        const qs = new URLSearchParams();
        if (scope.value === 'filter') ['subtestId', 'usage', 'q'].forEach((k) => state[k] && qs.set(k, state[k]));
        await download(`/admin/questions/export.${fmt.value}?${qs}`, `bank-soal-${new Date().toISOString().slice(0, 10)}.${fmt.value}`);
        toast('Ekspor selesai'); c();
      } }] });
  };

  const runSearch = debounce((val) => { state.q = val; state.page = 1; load(); });
  const search = h('input', {
    placeholder: 'Cari teks soal / bacaan',
    oninput: (e) => runSearch(e.target.value),
    onkeydown: (e) => { if (e.key === 'Enter') { state.q = e.target.value; state.page = 1; load(); } },
  });
  main.append(pageHead('Bank Soal', 'Kunci jawaban hanya tersimpan di server',
      me.role === 'admin' ? h('button', { onclick: exporter }, '⬇ Ekspor') : null,
      h('button', { onclick: importer }, 'Impor CSV'), h('button', { onclick: importExcel }, 'Impor Excel + ZIP'), h('button', { class: 'primary', onclick: () => form() }, '+ Soal')),
    h('div', { class: 'bar' }, search, h('button', { onclick: () => { state.q = search.value; state.page = 1; load(); } }, 'Cari'),
      h('select', { onchange: (e) => { state.subtestId = e.target.value; state.page = 1; load(); } }, h('option', { value: '' }, 'Semua mapel'), subs.map((s) => h('option', { value: s.id }, `${s.code} (${s.questions})`))),
      h('select', { onchange: (e) => { state.usage = e.target.value; state.page = 1; load(); } }, h('option', { value: '' }, 'Semua pemakaian'), ['ujian', 'latihan', 'semua'].map((u) => h('option', { value: u }, u)))), box);
  load();
};

// ---------------------------------------------------------------- Ujian
const phaseTag = (e) => {
  const now = Date.now();
  if (e.kind === 'tryout') return h('span', { class: 'tag info' }, 'Bawaan');
  if (e.status === 'draft') return h('span', { class: 'tag' }, 'Draft');
  if (e.status === 'closed') return h('span', { class: 'tag bad' }, 'Ditutup');
  if (e.startAt && now < e.startAt) return h('span', { class: 'tag warn' }, 'Terjadwal');
  if (e.endAt && now >= e.endAt) return h('span', { class: 'tag bad' }, 'Berakhir');
  return h('span', { class: 'tag ok' }, 'Berlangsung');
};

VIEWS.exams = async (arg) => {
  if (arg === 'new') return examForm(null);
  if (arg && arg.startsWith('edit-')) return examForm(Number(arg.slice(5)));
  if (arg && arg.startsWith('results-')) return resultsView(Number(arg.slice(8)));
  if (arg && arg.startsWith('report-')) return reportView(Number(arg.slice(7)));
  const { items } = await api('GET', '/admin/exams');
  main.append(pageHead('Ujian', 'Buat, jadwalkan, dan terbitkan ujian', h('button', { class: 'primary', onclick: () => { location.hash = '#/exams/new'; } }, '+ Buat Ujian')),
    table(['Judul', 'Status', 'Jadwal', 'Soal / Durasi', 'Token', 'Peserta', ''], items.map((e) => h('tr', {},
      h('td', {}, h('b', {}, e.title)), h('td', {}, phaseTag(e)),
      h('td', { class: 'nowrap' }, e.startAt ? `${fmtDate(e.startAt)} → ${fmtDate(e.endAt)}` : 'Kapan saja'),
      h('td', {}, `${e.totalQuestions} soal · ${Math.round(e.totalSeconds / 60)} mnt`),
      h('td', {}, e.accessToken ? h('span', { class: 'token' }, e.accessToken) : '—'),
      h('td', {}, `${e.attempts}` + (e.running ? ` (${e.running} aktif)` : '')),
      h('td', { class: 'right nowrap' },
        h('button', { class: 'sm', onclick: () => { location.hash = '#/monitor/' + e.id; } }, 'Pantau'), ' ',
        h('button', { class: 'sm', onclick: () => previewExam(e) }, 'Pratinjau'), ' ',
        h('button', { class: 'sm', onclick: () => { location.hash = '#/exams/results-' + e.id; } }, 'Hasil'), ' ',
        e.kind === 'tryout' || e.canEdit === false ? null : [
          h('button', { class: 'sm', onclick: () => { location.hash = '#/exams/edit-' + e.id; } }, 'Ubah'), ' ',
          e.status === 'published' ? h('button', { class: 'sm danger', onclick: () => confirmBox('Tutup ujian? Siswa yang masih mengerjakan akan dikumpulkan paksa.', async () => { await api('POST', `/admin/exams/${e.id}/status`, { status: 'closed' }); render(); }, 'Tutup ujian') }, 'Tutup')
            : e.status === 'draft' ? h('button', { class: 'sm primary', onclick: guard(async () => { await api('POST', `/admin/exams/${e.id}/status`, { status: 'published' }); toast('Ujian diterbitkan'); render(); }) }, 'Terbitkan') : null,
          ' ', h('button', { class: 'sm danger', onclick: () => confirmBox(
            e.attempts > 0 ? `Ujian "${e.title}" sudah dikerjakan ${e.attempts} kali. Menghapus akan MENGHAPUS PERMANEN semua jawaban, nilai, dan catatan pelanggaran siswa untuk ujian ini. Unduh arsip Excel hasilnya dulu bila perlu. Lanjutkan?` : `Hapus ujian "${e.title}"?`,
            async () => { await api('DELETE', '/admin/exams/' + e.id + (e.attempts > 0 ? '?force=1' : '')); render(); }, 'Hapus permanen') }, 'Hapus')])))));
};

async function examForm(id) {
  const subs = (await api('GET', '/admin/subjects')).items;
  const ex = id ? await api('GET', '/admin/exams/' + id) : null;
  const locked = false;
  const f = {
    title: h('input', { value: ex ? ex.title : '' }), desc: h('textarea', {}, ex && ex.description ? ex.description : ''),
    start: h('input', { type: 'datetime-local', value: ex ? toLocalInput(ex.startAt) : '' }), end: h('input', { type: 'datetime-local', value: ex ? toLocalInput(ex.endAt) : '' }),
    attempts: h('input', { type: 'number', min: 0, max: 20, value: ex ? ex.maxAttempts : 1 }), viol: h('input', { type: 'number', min: 0, max: 50, value: ex ? ex.maxViolations : 1 }),
    sq: h('input', { type: 'checkbox', checked: ex ? ex.shuffleQuestions : true }), so: h('input', { type: 'checkbox', checked: ex ? ex.shuffleOptions : true }),
    tok: h('input', { type: 'checkbox', checked: ex ? !!ex.accessToken : true }),
    mode: h('select', {}, [['score', 'Nilai langsung tampil; pembahasan setelah ujian ditutup (disarankan)'], ['full', 'Nilai + pembahasan langsung tampil'], ['after_end', 'Nilai & pembahasan setelah ujian ditutup'], ['hidden', 'Tidak ditampilkan ke siswa']].map(([v, l]) => h('option', { value: v, selected: (ex ? ex.resultMode : 'score') === v }, l))),
  };
  const sections = ex ? ex.sections.map((s) => ({ ...s, minutes: Math.round(s.seconds / 60) })) : [{ subtestId: subs[0] ? subs[0].id : '', name: '', questions: 10, minutes: 30 }];
  const secBox = h('div');

  const drawSections = () => {
    clear(secBox);
    sections.forEach((s, i) => {
      const fixed = !!(s.questionIds && s.questionIds.length);
      secBox.append(h('div', { class: 'sec' }, h('div', { class: 'row' },
        h('div', {}, h('label', {}, `Bagian ${i + 1} · Mapel`), h('select', { onchange: (e) => { s.subtestId = e.target.value; s.questionIds = []; drawSections(); } }, subs.map((x) => h('option', { value: x.id, selected: x.id === s.subtestId }, `${x.code} — ${x.name}`)))),
        h('div', {}, h('label', {}, 'Durasi (menit)'), h('input', { type: 'number', min: 1, max: 240, value: s.minutes, oninput: (e) => { s.minutes = Number(e.target.value); } })),
        h('div', {}, h('label', {}, fixed ? 'Jumlah soal (dipilih manual)' : 'Jumlah soal (acak dari bank)'), h('input', { type: 'number', min: 1, max: 200, value: fixed ? s.questionIds.length : s.questions, disabled: fixed, oninput: (e) => { s.questions = Number(e.target.value); } }))),
        h('div', { class: 'bar mt' }, h('button', { onclick: () => pickQuestions(s) }, fixed ? `Ubah pilihan soal (${s.questionIds.length})` : 'Pilih soal manual'),
          fixed ? h('button', { onclick: () => { s.questionIds = []; drawSections(); } }, 'Kembali ke acak') : null,
          sections.length > 1 ? h('button', { class: 'danger', onclick: () => { sections.splice(i, 1); drawSections(); } }, 'Hapus bagian') : null)));
    });
  };
  drawSections();

  async function pickQuestions(s) {
    const r = await api('GET', `/admin/questions?subtestId=${encodeURIComponent(s.subtestId)}&limit=500`);
    const usable = r.items.filter((q) => q.usage !== 'latihan');
    const chosen = new Set(s.questionIds || []);
    const list = h('div', { style: 'max-height:55vh;overflow:auto' }, usable.length ? usable.map((q) => h('label', { class: 'inline', style: 'display:flex;border-bottom:1px solid var(--line);padding:6px 0;margin:0' },
      h('input', { type: 'checkbox', checked: chosen.has(q.id), onchange: (e) => { e.target.checked ? chosen.add(q.id) : chosen.delete(q.id); } }), `#${q.id} ${q.text.slice(0, 110)}`)) : h('p', { class: 'muted' }, 'Belum ada soal untuk ujian di mapel ini. Tambahkan di Bank Soal (pemakaian "ujian" atau "semua").'));
    modal('Pilih Soal', list, { wide: true, buttons: [{ label: 'Batal', onclick: (x) => x() }, { label: 'Pakai pilihan ini', primary: true, onclick: (x) => { s.questionIds = [...chosen]; x(); drawSections(); } }] });
  }

  const save = guard(async () => {
    const body = {
      title: f.title.value, description: f.desc.value, startAt: fromLocalInput(f.start.value), endAt: fromLocalInput(f.end.value),
      maxAttempts: Number(f.attempts.value), maxViolations: Number(f.viol.value), shuffleQuestions: f.sq.checked, shuffleOptions: f.so.checked,
      resultMode: f.mode.value, useToken: f.tok.checked,
      sections: sections.map((s) => ({ subtestId: s.subtestId, name: s.name, minutes: s.minutes, questions: s.questions, questionIds: s.questionIds })),
    };
    const r = await api(id ? 'PUT' : 'POST', '/admin/exams' + (id ? '/' + id : ''), body);
    if (r.warnings && r.warnings.length) modal('Perhatian', h('ul', {}, r.warnings.map((w) => h('li', {}, w))), { buttons: [{ label: 'Mengerti', primary: true, onclick: (x) => { x(); location.hash = '#/exams'; } }] });
    else { toast('Ujian tersimpan'); location.hash = '#/exams'; }
  });

  main.append(pageHead(id ? 'Ubah Ujian' : 'Buat Ujian', ex && ex.sectionsLocked ? 'Soal & durasi terkunci karena sudah ada yang mengerjakan' : null),
    h('div', { class: 'card' }, h('label', {}, 'Judul ujian'), f.title, h('label', {}, 'Petunjuk untuk siswa (opsional)'), f.desc,
      h('h3', {}, 'Jadwal'), h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Dibuka'), f.start), h('div', {}, h('label', {}, 'Ditutup'), f.end)),
      h('div', { class: 'muted' }, 'Kosongkan bila tidak dibatasi waktu. Siswa yang mulai terlambat tetap berhenti pada jam ditutup.')),
    h('div', { class: 'card' }, h('h2', {}, 'Bagian / Subtes'), secBox,
      h('button', { onclick: () => { sections.push({ subtestId: subs[0].id, name: '', questions: 10, minutes: 30 }); drawSections(); } }, '+ Tambah bagian'),
      h('p', { class: 'muted' }, 'Bagian dikerjakan berurutan; waktu tiap bagian terpisah dan tidak bisa kembali ke bagian sebelumnya.')),
    h('div', { class: 'card' }, h('h2', {}, 'Pengamanan'),
      h('label', { class: 'inline' }, f.sq, 'Acak urutan soal tiap siswa'), h('label', { class: 'inline' }, f.so, 'Acak urutan pilihan jawaban tiap siswa'), h('label', { class: 'inline' }, f.tok, 'Wajib token ujian (dibagikan pengawas)'),
      h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Batas pelanggaran (pindah tab/aplikasi, keluar layar penuh). 1 = langsung diakhiri (disarankan), 0 = hanya dicatat'), f.viol), h('div', {}, h('label', {}, 'Maks. percobaan per siswa (0 = tak terbatas)'), f.attempts)),
      h('label', {}, 'Tampilan hasil ke siswa'), f.mode),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: save }, 'Simpan'), h('button', { onclick: () => { location.hash = '#/exams'; } }, 'Batal'),
      ex && ex.accessToken ? h('span', { class: 'right' }, 'Token: ', h('span', { class: 'token' }, ex.accessToken), ' ', h('button', { class: 'sm', onclick: guard(async () => { await api('POST', `/admin/exams/${id}/token`, {}); render(); }) }, 'Buat ulang')) : null));
}

// ---------------------------------------------------------------- Potensi siswa
VIEWS.potensi = async () => {
  const state = { q: '' };
  const box = h('div');
  let reqSeq = 0;
  const load = guard(async () => {
    const seq = ++reqSeq;
    const qs = new URLSearchParams();
    if (state.q) qs.set('q', state.q);
    const r = await api('GET', '/admin/potensi?' + qs);
    if (seq !== reqSeq) return;
    clear(box);
    box.append(table(['Siswa', 'Sesi', 'Latihan', 'Try Out/Ujian', 'Mabar', 'Akurasi', 'Total poin', 'Terakhir aktif', ''],
      r.items.map((s) => h('tr', {},
        h('td', {}, h('button', { type: 'button', class: 'link', onclick: () => showStudentProfile(s.userId, s.name) }, s.name)),
        h('td', {}, s.sessions), h('td', {}, s.practice), h('td', {}, s.exams), h('td', {}, s.mabar || 0),
        h('td', {}, h('div', { class: 'bar-pct' }, h('i', { style: `width:${s.accuracy}%` })), `${s.accuracy}%`), h('td', {}, h('b', {}, s.points)), h('td', {}, fmtDate(s.lastAt)),
        h('td', { class: 'right' }, h('button', { class: 'sm', onclick: () => showStudentProfile(s.userId, s.name) }, 'Detail'))))));
  });
  const runSearch = debounce((val) => { state.q = val; load(); });
  main.append(pageHead('Potensi Siswa', 'Perkembangan latihan, try out, ujian, dan mabar tiap siswa'),
    h('div', { class: 'bar' }, h('input', {
      placeholder: 'Cari nama',
      oninput: (e) => runSearch(e.target.value),
      onkeydown: (e) => { if (e.key === 'Enter') { state.q = e.target.value; load(); } },
    })), box);
  load();
};

// ---------------------------------------------------------------- Pantau
const REASON = { done: 'Selesai', timeout: 'Waktu habis', violation: 'Melanggar', quit: 'Keluar sendiri', abandoned: 'Ditinggalkan', admin: 'Dikumpulkan pengawas' };
const monitorTabs = (active) => me.role !== 'admin' ? null : h('div', { class: 'bar' },
  h('button', { class: active === 'exams' ? 'primary' : '', onclick: () => { location.hash = '#/monitor'; } }, 'Ujian & Try Out'),
  h('button', { class: active === 'rooms' ? 'primary' : '', onclick: () => { location.hash = '#/monitor/rooms'; } }, 'Room Mabar'));

VIEWS.monitor = async (arg) => {
  if (!arg) {
    const { items } = await api('GET', '/admin/exams');
    main.append(pageHead('Pantau Ujian', 'Pilih ujian atau room mabar yang ingin dipantau'),
      monitorTabs('exams'),
      table(['Ujian', 'Status', 'Aktif', ''], items.map((e) => h('tr', {}, h('td', {}, e.title), h('td', {}, phaseTag(e)), h('td', {}, e.running), h('td', { class: 'right' }, h('button', { class: 'primary sm', onclick: () => { location.hash = '#/monitor/' + e.id; } }, 'Buka')))))); return;
  }
  if (arg === 'rooms') {
    if (me.role !== 'admin') throw new Error('Khusus admin.');
    const box = h('div'); main.append(box);
    const tickRooms = async () => {
      if (document.hidden && box.children.length) return;
      let d; try { d = await api('GET', '/admin/rooms'); } catch (e) {
        clear(box); box.append(pageHead('Pantau Room Mabar', 'Khusus admin'), monitorTabs('rooms'), h('div', { class: 'card err' }, e.message)); return;
      }
      clear(box); box.classList.add('noanim');
      const s = d.summary; const pill = (n, l) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, l));
      box.append(pageHead('Pantau Room Mabar', 'Diperbarui otomatis tiap 5 detik (khusus admin)'),
        monitorTabs('rooms'),
        h('div', { class: 'grid' }, pill(s.running, 'Sedang berjalan'), pill(s.waiting, 'Menunggu mulai'), pill(s.finished, 'Selesai')),
        h('div', { class: 'mt' }, table(['Kode', 'Mapel', 'Host', 'Status', 'Peserta', 'Sisa waktu', 'Dibuat', ''], d.items.map((r) => {
          const [lbl, cls] = ROOM_STATUS[r.status] || [r.status, ''];
          const rem = r.status === 'running' && r.endsAt ? fmtDur(Math.max(0, Math.ceil((r.endsAt - d.serverNow) / 1000))) : '—';
          return h('tr', {},
            h('td', {}, h('b', {}, r.code)),
            h('td', {}, r.subtestId.toUpperCase()),
            h('td', {}, r.hostName),
            h('td', {}, h('span', { class: 'tag ' + cls }, lbl)),
            h('td', {}, `${r.submittedCount}/${r.playerCount} kumpul`),
            h('td', {}, rem),
            h('td', { class: 'nowrap' }, fmtDate(r.startedAt || r.createdAt)),
            h('td', { class: 'right' }, h('button', { class: 'primary sm', onclick: () => { location.hash = '#/monitor/room-' + r.code; } }, r.status === 'finished' ? 'Hasil' : 'Pantau')));
        }))));
    };
    await tickRooms(); timers.push(setInterval(tickRooms, 5000));
    return;
  }
  if (arg.startsWith('room-')) {
    if (me.role !== 'admin') throw new Error('Khusus admin.');
    const code = arg.slice(5);
    const box = h('div'); main.append(box);
    const tickRoom = async () => {
      if (document.hidden && box.children.length) return;
      let d; try { d = await api('GET', '/admin/rooms/' + code); } catch (_) { return; }
      clear(box); box.classList.add('noanim');
      const r = d.room; const ps = d.players || [];
      const [lbl, cls] = ROOM_STATUS[r.status] || [r.status, ''];
      const submittedCount = ps.filter((p) => p.submitted).length;
      const rem = r.status === 'running' && r.endsAt ? fmtDur(Math.max(0, Math.ceil((r.endsAt - r.serverNow) / 1000))) : (r.status === 'finished' ? 'Selesai' : 'Belum mulai');
      const pill = (n, l) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, l));
      box.append(
        pageHead(`Room Mabar: ${r.code} (${r.subtestId.toUpperCase()})`, `Host: ${r.hostName} · ${r.questionCount} soal · Diperbarui otomatis tiap 5 detik`,
          h('button', { onclick: () => { location.hash = '#/monitor/rooms'; } }, '← Daftar Room')),
        h('div', { class: 'grid' }, pill(lbl, 'Status room'), pill(`${submittedCount}/${ps.length}`, 'Sudah kumpul'), pill(rem, 'Sisa waktu')),
        h('div', { class: 'mt' }, table(['#', 'Siswa', 'Status', 'Benar', 'Salah', 'Skor', 'Waktu kumpul'], ps.map((p) => h('tr', {},
          h('td', {}, r.status === 'finished' && p.submitted ? p.rank : '—'),
          h('td', {}, h('button', { type: 'button', class: 'link', onclick: () => showStudentProfile(p.userId, p.name) }, p.name), p.isHost ? [' ', h('span', { class: 'tag info' }, 'Host')] : null),
          h('td', {}, p.submitted ? h('span', { class: 'tag ok' }, 'Sudah kumpul') : (r.status === 'running' ? h('span', { class: 'tag warn' }, 'Mengerjakan') : h('span', { class: 'tag' }, r.status === 'finished' ? 'Tidak kumpul' : 'Menunggu'))),
          h('td', {}, p.submitted ? p.correct : '—'),
          h('td', {}, p.submitted ? p.wrong : '—'),
          h('td', {}, p.submitted ? h('b', {}, p.score) : '—'),
          h('td', { class: 'nowrap' }, p.submittedAt ? fmtDate(p.submittedAt) : '—'))))));
    };
    await tickRoom(); timers.push(setInterval(tickRoom, 5000));
    return;
  }
  const id = Number(arg);
  const box = h('div'); main.append(box);
  const seenViol = new Map();
  const tick = async () => {
    if (document.hidden && box.children.length) return; // tab tidak terlihat: tidak perlu memuat ulang
    let m; try { m = await api('GET', `/admin/exams/${id}/monitor`); } catch (_) { return; }
    // Peringatan langsung bila ada peserta yang baru melanggar (pantauan pertama tidak membunyikan alarm)
    m.items.forEach((a) => {
      const prev = seenViol.get(a.attemptId);
      if (prev !== undefined && a.violations > prev) { toast(`⚠ ${a.name}: ${a.lastViolation ? a.lastViolation.type : 'pelanggaran'}${a.status !== 'running' ? ' — ujian diakhiri' : ''}`, true); beep(); }
      seenViol.set(a.attemptId, a.violations);
    });
    clear(box);
    box.classList.add('noanim'); // animasi masuk hanya sekali; pembaruan 5 detik berikutnya tanpa animasi
    const s = m.summary; const pill = (n, l, cls) => h('div', { class: 'stat' }, h('b', { class: cls }, n), h('span', {}, l));
    const act = (a, label, fn, cls = '') => h('button', { class: 'sm ' + cls, onclick: fn }, label);
    box.append(pageHead(m.exam.title, 'Diperbarui otomatis tiap 5 detik', me.role === 'pengawas' ? null : h('button', { onclick: () => { location.hash = '#/exams/results-' + id; } }, 'Lihat hasil')),
      h('div', { class: 'grid' }, pill(s.running, 'Mengerjakan'), pill(s.finished, 'Selesai'), pill(s.notStarted, 'Belum mulai'), pill(s.offline, 'Tidak terhubung > 1 mnt'), pill(s.withViolations, 'Pernah melanggar')),
      h('div', { class: 'mt' }, table(['Siswa', 'Status', 'Bagian', 'Terjawab', 'Pelanggaran', 'Terakhir aktif', 'IP', ''], m.items.map((a) => h('tr', { class: a.status !== 'running' && a.endReason === 'violation' ? 'alert' : '' },
        h('td', {}, h('b', {}, a.name)),
        h('td', {}, a.status === 'running' ? (a.offline ? h('span', { class: 'tag warn' }, 'Terputus') : h('span', { class: 'tag ok' }, 'Mengerjakan')) : h('span', { class: 'tag' }, REASON[a.endReason] || 'Selesai')),
        h('td', {}, `${a.section}/${a.sectionCount}`), h('td', {}, a.status === 'running' ? `${a.answered}/${a.sectionQuestions}` : '—'),
        h('td', {}, a.violations ? h('button', { class: 'sm danger', onclick: guard(async () => { const v = await api('GET', `/admin/exams/${id}/attempts/${a.attemptId}/violations`); modal(`Pelanggaran ${a.name}`, table(['Waktu', 'Jenis', 'Dihitung'], v.items.map((x) => h('tr', {}, h('td', {}, fmtDate(x.at)), h('td', {}, x.type), h('td', {}, x.counted ? 'Ya' : 'Tidak')))), { buttons: [{ label: 'Tutup', primary: true, onclick: (c) => c() }] }); }) }, a.violations) : '0'),
        h('td', {}, a.status === 'running' ? ago(a.lastSeenAt, m.serverNow) : '—'), h('td', {}, a.ip || '—'),
        h('td', { class: 'right nowrap' }, a.status === 'running' ? [
          act('t', '+Waktu', () => { const n = h('input', { type: 'number', value: 5, min: 1, max: 120 }); modal('Tambah waktu', h('div', {}, h('label', {}, 'Menit'), n), { buttons: [{ label: 'Batal', onclick: (c) => c() }, { label: 'Tambah', primary: true, onclick: async (c) => { await api('POST', `/admin/exams/${id}/attempts/${a.attemptId}/extend`, { minutes: Number(n.value) }); c(); toast('Waktu ditambah'); tick(); } }] }); }), ' ',
          act('k', 'Kumpulkan', () => confirmBox(`Kumpulkan paksa ujian ${a.name}?`, async () => { await api('POST', `/admin/exams/${id}/attempts/${a.attemptId}/force-finish`); tick(); }))] : null,
          ' ', me.role === 'pengawas' ? null : act('r', 'Ulang', () => confirmBox(`Izinkan ${a.name} mengulang ujian? Percobaan lama diarsipkan dan tidak dihitung.`, async () => { await api('POST', `/admin/exams/${id}/attempts/${a.attemptId}/reset`); tick(); }, 'Izinkan ulang'), 'danger')))))),
      m.notStarted.length ? h('div', { class: 'card mt' }, h('h2', {}, `Belum memulai (${m.notStarted.length})`), h('div', {}, m.notStarted.map((n) => h('span', { class: 'pill' }, n.name)))) : null);
  };
  await tick(); timers.push(setInterval(tick, 5000));
};

// ---------------------------------------------------------------- Hasil
async function resultsView(id) {
  const [r, an, cs] = await Promise.all([api('GET', `/admin/exams/${id}/results`), api('GET', `/admin/exams/${id}/analysis`), api('GET', `/admin/exams/${id}/summary`)]);
  const st = r.stats; const stat = (n, l) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, l));
  main.append(pageHead('Hasil: ' + r.exam.title, `${r.exam.totalQuestions} soal`, h('button', { class: 'primary', onclick: guard(() => download(`/admin/exams/${id}/results.csv`, `hasil-ujian-${id}.csv`)) }, 'Unduh CSV (Excel)'), h('button', { onclick: () => { location.hash = '#/exams/report-' + id; } }, 'Berita Acara'), h('button', { onclick: () => window.print() }, 'Cetak')),
    h('div', { class: 'grid' }, stat(st.participants, 'Peserta'), stat(st.finished, 'Selesai'), stat(st.average, 'Rata-rata nilai'), stat(st.highest, 'Tertinggi'), stat(st.lowest, 'Terendah')),
    h('h3', {}, 'Peringkat'),
    table(['#', 'Nama', 'Benar', 'Salah', 'Kosong', 'Poin', 'Nilai', 'Pelanggaran', 'Status'], r.items.map((i) => h('tr', {}, h('td', {}, i.rank), h('td', {}, h('b', {}, i.name)), h('td', {}, i.correct), h('td', {}, i.wrong), h('td', {}, i.blank), h('td', {}, i.points), h('td', {}, h('b', {}, i.score)),
      h('td', {}, i.violations || 0), h('td', {}, i.status === 'running' ? 'Mengerjakan' : REASON[i.endReason] || '—')))),
    h('h3', {}, `Analisis butir soal (${an.attempts} peserta selesai)`), h('p', { class: 'muted' }, 'Persentase siswa yang menjawab benar. Soal "sulit" (<30%) layak diperiksa ulang: bisa jadi kuncinya keliru atau materinya belum diajarkan.'),
    table(['Soal', 'Mapel', 'Dijawab benar', 'Tingkat'], an.items.map((q) => h('tr', {}, h('td', { style: 'max-width:520px' }, `#${q.questionId} ${q.text}`), h('td', {}, q.subtestId.toUpperCase()),
      h('td', {}, h('div', { class: 'bar-pct' }, h('i', { style: `width:${q.correctPct}%` })), `${q.correctPct}%`), h('td', {}, h('span', { class: 'tag ' + (q.level === 'sulit' ? 'bad' : q.level === 'mudah' ? 'ok' : 'warn') }, q.level))))));
}

// ---------------------------------------------------------------- Berita acara (cetak)
async function reportView(id) {
  const [r, mon, cs, exam] = await Promise.all([api('GET', `/admin/exams/${id}/results`), api('GET', `/admin/exams/${id}/monitor`), api('GET', `/admin/exams/${id}/summary`), api('GET', `/admin/exams/${id}`)]);
  const now = new Date();
  const hadir = r.items.length; const absent = mon.notStarted;
  const viol = r.items.filter((i) => i.violations > 0);
  main.append(h('div', { class: 'head noprint' }, h('div', { class: 'grow' }, h('h1', {}, 'Berita Acara Ujian')), h('button', { onclick: () => { location.hash = '#/exams/results-' + id; } }, '← Kembali'), h('button', { class: 'primary', onclick: () => window.print() }, 'Cetak')),
    h('div', { class: 'paper card' },
      h('h2', { style: 'text-align:center' }, 'BERITA ACARA PELAKSANAAN UJIAN'),
      h('table', {}, h('tbody', {},
        ...[['Nama ujian', exam.title], ['Jadwal', exam.startAt ? `${fmtDate(exam.startAt)} s.d. ${fmtDate(exam.endAt)}` : 'Tidak dibatasi'], ['Jumlah soal', `${r.exam.totalQuestions} butir`], ['Dicetak', fmtDate(now.getTime())]]
          .map(([k, v]) => h('tr', {}, h('td', { style: 'width:180px' }, k), h('td', {}, ': ' + v))))),
      h('h3', {}, 'Rekapitulasi kehadiran'),
      table(['Terdaftar', 'Hadir', 'Tidak hadir', 'Selesai', 'Pelanggaran'], [h('tr', {}, h('td', {}, cs.students), h('td', {}, hadir), h('td', {}, absent.length), h('td', {}, r.stats.finished), h('td', {}, viol.reduce((n, i) => n + i.violations, 0)))]),
      h('h3', {}, 'Daftar peserta'),
      table(['No', 'Nama', 'Status', 'Pelanggaran', 'Paraf'], [...r.items.map((i, n) => h('tr', {}, h('td', {}, n + 1), h('td', {}, i.name),
        h('td', {}, i.status === 'running' ? 'Mengerjakan' : REASON[i.endReason] || 'Selesai'), h('td', {}, i.violations || 0), h('td', { style: 'width:90px' }, ''))),
        ...absent.map((a, n) => h('tr', {}, h('td', {}, r.items.length + n + 1), h('td', {}, a.name), h('td', {}, 'TIDAK HADIR'), h('td', {}, '—'), h('td', {}, '')))]),
      viol.length ? h('div', {}, h('h3', {}, 'Catatan pelanggaran'), h('ul', {}, viol.map((i) => h('li', {}, `${i.name}: ${i.violations} pelanggaran, status ${REASON[i.endReason] || 'selesai'}`)))) : h('p', { class: 'muted' }, 'Tidak ada pelanggaran tercatat.'),
      h('h3', {}, 'Catatan kejadian'), h('div', { style: 'border:1px solid #000;min-height:70px;padding:6px' }, ''),
      h('div', { class: 'sign' }, h('div', {}, 'Pengawas Ruangan', h('div', { class: 'line' }, '(                              )')), h('div', {}, 'Guru Mata Pelajaran', h('div', { class: 'line' }, '(                              )')))));
}

// ---------------------------------------------------------------- Pengumuman
VIEWS.announce = async () => {
  const { items } = await api('GET', '/admin/announcements');
  const title = h('input', { placeholder: 'Judul, mis. Jadwal ujian berubah' }); const body = h('textarea', { placeholder: 'Isi pengumuman untuk siswa' });
  const days = h('select', {}, [['', 'Tampil sampai dihapus'], ['1', '1 hari'], ['3', '3 hari'], ['7', '7 hari'], ['30', '30 hari']].map(([v, l]) => h('option', { value: v }, l)));
  main.append(pageHead('Pengumuman', 'Tampil di beranda aplikasi siswa'),
    h('div', { class: 'card' }, h('label', {}, 'Judul'), title, h('label', {}, 'Isi'), body, h('label', {}, 'Lama tampil'), days,
      h('button', { class: 'primary mt', onclick: guard(async () => { await api('POST', '/admin/announcements', { title: title.value, body: body.value, expiresAt: days.value ? Date.now() + Number(days.value) * 86400000 : null }); toast('Pengumuman dikirim'); render(); }) }, 'Kirim pengumuman')),
    table(['Judul', 'Isi', 'Oleh', 'Dibuat', 'Berakhir', ''], items.map((a) => h('tr', {}, h('td', {}, h('b', {}, a.title)), h('td', { style: 'max-width:380px' }, a.body), h('td', {}, a.author || '—'), h('td', {}, fmtDate(a.createdAt)), h('td', {}, a.expiresAt ? fmtDate(a.expiresAt) : '—'),
      h('td', { class: 'right' }, a.canDelete ? h('button', { class: 'sm danger', onclick: () => confirmBox('Hapus pengumuman ini?', async () => { await api('DELETE', '/admin/announcements/' + a.id); render(); }) }, 'Hapus') : null)))));
};

// ---------------------------------------------------------------- Arsip Excel (khusus admin)
VIEWS.archive = async () => {
  const [{ items }, subs, exams] = await Promise.all([api('GET', '/admin/exports'), api('GET', '/admin/subjects'), api('GET', '/admin/exams')]);
  const sub = h('select', {}, h('option', { value: '' }, 'Semua mapel'), subs.items.map((x) => h('option', { value: x.id }, `${x.code} — ${x.name}`)));
  const usage = h('select', {}, [['', 'Semua pemakaian'], ['ujian', 'Khusus ujian'], ['latihan', 'Khusus latihan'], ['semua', 'Semua (latihan & ujian)']].map(([v, l]) => h('option', { value: v }, l)));
  const ex = h('select', {}, exams.items.map((e) => h('option', { value: e.id }, e.title)));
  const make = (body) => guard(async () => { const r = await api('POST', '/admin/exports', body); toast(`Arsip dibuat: ${r.filename}`); render(); });
  main.append(pageHead('Arsip Excel (khusus admin)', 'Berkas Excel berisi bank soal + kunci jawaban + hasil. Hanya admin yang bisa membuat, melihat, dan mengunduhnya.'),
    h('div', { class: 'card' }, h('h2', {}, '🔒 Aturan keamanan'),
      h('ul', {}, h('li', {}, 'Berkas disimpan di folder server yang TIDAK bisa dibuka lewat alamat web biasa; nama berkas diacak.'), h('li', {}, 'Guru, pengawas, dan siswa ditolak oleh server (bukan sekadar menu yang disembunyikan).'),
        h('li', {}, 'Setiap pembuatan dan unduhan tercatat di Log Aktivitas lengkap dengan IP.'), h('li', {}, 'Excel tidak dienkripsi. Setelah diunduh, simpan di tempat aman dan hapus dari arsip bila tidak diperlukan.'))),
    h('div', { class: 'card' }, h('h2', {}, 'Buat arsip bank soal + kunci'), h('div', { class: 'row' }, h('div', {}, h('label', {}, 'Mapel'), sub), h('div', {}, h('label', {}, 'Pemakaian'), usage)),
      h('button', { class: 'primary mt', onclick: make2 }, 'Buat arsip bank soal')),
    h('div', { class: 'card' }, h('h2', {}, 'Buat arsip per ujian (naskah + kunci + hasil siswa)'), h('label', {}, 'Ujian'), ex,
      h('button', { class: 'primary mt', onclick: make3 }, 'Buat arsip ujian')),
    h('h3', {}, 'Arsip tersimpan'),
    table(['Judul', 'Berkas', 'Ukuran', 'Dibuat oleh', 'Dibuat', ''], items.map((f) => h('tr', {}, h('td', {}, h('b', {}, f.title)), h('td', {}, f.filename), h('td', {}, `${Math.max(1, Math.round(f.size / 1024))} KB`), h('td', {}, f.author || '—'), h('td', {}, fmtDate(f.createdAt)),
      h('td', { class: 'right nowrap' }, h('button', { class: 'sm primary', onclick: guard(() => download(`/admin/exports/${f.id}/download`, f.filename)) }, 'Unduh'), ' ',
        h('button', { class: 'sm danger', onclick: () => confirmBox(`Hapus arsip "${f.title}"? Berkas di server ikut dihapus.`, async () => { await api('DELETE', '/admin/exports/' + f.id); render(); }) }, 'Hapus'))))));
  function make2() { return make({ kind: 'bank', subtestId: sub.value, usage: usage.value })(); }
  function make3() { return ex.value ? make({ kind: 'exam', examId: Number(ex.value) })() : toast('Belum ada ujian', true); }
};

// ---------------------------------------------------------------- Audit
VIEWS.audit = async () => {
  const { items } = await api('GET', '/admin/audit?limit=300');
  main.append(pageHead('Log Aktivitas', 'Jejak login, perubahan data, dan tindakan pengawas'),
    table(['Waktu', 'Pelaku', 'Aksi', 'Target', 'Detail', 'IP'], items.map((l) => h('tr', {}, h('td', { class: 'nowrap' }, fmtDate(l.at)), h('td', {}, l.actor || '—'), h('td', {}, h('span', { class: 'tag' }, l.action)), h('td', {}, l.target || ''), h('td', {}, l.detail || ''), h('td', {}, l.ip || '')))));
};

// Masuk otomatis dari aplikasi AdaNando: alamat berbentuk /admin/#sso=<token>.
// Token dipindah ke sessionStorage lalu langsung dihapus dari URL / riwayat browser.
(function takeSso() {
  // Cadangan: halaman asal (Referer) yang membuka panel = alamat aplikasi siswa, bila berbeda origin
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && /^https?:$/.test(ref.protocol) && ref.origin !== location.origin) sessionStorage.setItem('ada_app', ref.origin);
  } catch (_) { /* abaikan */ }
  const m = /^#sso=([A-Za-z0-9._-]+)(?:&app=([^&]+))?$/.exec(location.hash);
  if (!m) return;
  token = m[1];
  sessionStorage.setItem('ada_token', token);
  // Alamat aplikasi siswa asal admin masuk: tujuan saat Keluar (hanya http/https)
  try {
    const app = m[2] ? decodeURIComponent(m[2]) : '';
    if (/^https?:\/\/[^\s]+$/.test(app)) sessionStorage.setItem('ada_app', app);
  } catch (_) { /* abaikan */ }
  history.replaceState(null, '', location.pathname + location.search + '#/dashboard');
})();

boot();
})();
