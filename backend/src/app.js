// src/app.js
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');

const env = require('./config/env');
const { apiLimiter } = require('./middlewares/limits');
const { authenticate, requirePasswordChanged, requireRole } = require('./middlewares/auth');
const { notFound, errorHandler } = require('./middlewares/errors');

const app = express();
if (env.trustProxy) app.set('trust proxy', /^\d+$/.test(env.trustProxy) ? Number(env.trustProxy) : env.trustProxy);
app.disable('x-powered-by');

// ---------- Header keamanan ----------
// CSP dimatikan global karena Flutter Web memakai WebAssembly/CanvasKit; panel admin punya CSP sendiri (di bawah).
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(compression());

// ---------- CORS ----------
// Aplikasi & API satu alamat (same-origin) tidak butuh CORS. Origin lain harus didaftarkan di CORS_ORIGINS.
// Saat development, localhost / 127.0.0.1 diizinkan.
// CORS_ORIGINS boleh memakai bintang untuk satu bagian alamat, mis. https://adanando-*-ada-nando.vercel.app
// (alamat preview Vercel berganti tiap deploy). Bintang hanya cocok untuk huruf/angka/strip, bukan titik atau garis miring.
const originPatterns = env.corsOrigins.map((p) =>
  p.includes('*')
    ? new RegExp('^' + p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+') + '$', 'i')
    : p
);
const originAllowed = (origin) => originPatterns.some((p) => (typeof p === 'string' ? p === origin : p.test(origin)));

const corsOptions = {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    const dev = !env.isProd && (/^https?:\/\/localhost(:\d+)?$/.test(origin) || /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin));
    if (dev || originAllowed(origin)) return cb(null, true);
    return cb(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  optionsSuccessStatus: 204,
};
app.use('/api', cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

// ---------- Log ringkas (tanpa isi body / token) ----------
app.use('/api', (req, res, next) => {
  const t = Date.now();
  res.on('finish', () => {
    if (req.originalUrl.includes('/health')) return;
    console.log(`[${new Date().toISOString()}] ${req.ip} ${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - t}ms`);
  });
  next();
});

// ---------- API ----------
const api = express.Router();
api.use(apiLimiter);
api.get('/health', (req, res) => res.json({ success: true, message: 'AdaNando API hidup', time: new Date().toISOString() }));
// Waktu server: dipakai aplikasi untuk menyelaraskan timer
api.get('/time', (req, res) => res.json({ now: Date.now() }));

api.use('/auth', require('./modules/auth/auth.routes'));
api.use('/rooms', require('./modules/rooms/rooms.routes'));
api.use('/results', require('./modules/results/results.routes'));
api.use('/practice', require('./modules/practice/practice.routes'));
const { examsRouter, attemptsRouter } = require('./modules/attempts/attempts.routes');
api.use('/exams', examsRouter);
api.use('/attempts', attemptsRouter);
api.use('/announcements', require('./modules/announcements/announcements.routes').publicRouter);

api.use('/question-reports', require('./modules/reports/questionReports.routes').publicRouter);

// Panel guru / admin
const staff = express.Router();
staff.use(authenticate, requirePasswordChanged, requireRole('admin', 'guru', 'pengawas'));
staff.use('/users', require('./modules/users/users.routes'));
staff.use('/subjects', require('./modules/subjects/subjects.routes'));
staff.use('/question-reports', require('./modules/reports/questionReports.routes').staff);
staff.use('/questions', require('./modules/questions/questions.routes'));
staff.use('/exams', require('./modules/exams/exams.routes'));
staff.use('/potensi', require('./modules/reports/potensi.routes'));
staff.use('/exports', require('./modules/exports/exports.routes'));
staff.use('/announcements', require('./modules/announcements/announcements.routes').staff);
staff.use('/rooms', require('./modules/rooms/rooms.routes').adminRouter);
staff.use('/', require('./modules/reports/dashboard.routes'));
api.use('/admin', staff);

app.use('/api/v1', api);
app.use('/api', (req, res) => notFound(req, res));

// ---------- Gambar soal: /uploads/... (CORS agar Flutter Web boleh memuatnya) ----------
app.use('/uploads', cors(corsOptions), (req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  next();
}, express.static(path.join(__dirname, '..', 'public', 'uploads'), { index: false, dotfiles: 'deny' }));

// ---------- Panel admin (web) di /admin ----------
const adminDir = path.join(__dirname, '..', 'public', 'admin');
app.use('/admin', (req, res, next) => {
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  res.setHeader('Cache-Control', 'no-cache');
  next();
}, express.static(adminDir));

// ---------- Aplikasi siswa (Flutter Web / PWA) di "/" ----------
let webServed = false;
if (env.webDir) {
  const webDir = path.resolve(env.webDir);
  if (fs.existsSync(path.join(webDir, 'index.html'))) {
    webServed = true;
    app.use(express.static(webDir, {
      setHeaders: (res, file) => {
        // File kunci Flutter jangan di-cache lama supaya update langsung terpakai
        if (/(index\.html|flutter_service_worker\.js|flutter_bootstrap\.js|version\.json|manifest\.json)$/.test(file)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.get(/^\/(?!api|admin).*/, (req, res) => res.sendFile(path.join(webDir, 'index.html')));
    console.log(`🌐 Aplikasi web disajikan dari ${webDir}`);
  } else {
    console.warn(`⚠️ WEB_DIR=${webDir} tidak berisi index.html. Jalankan "flutter build web" dulu.`);
  }
}

// Tanpa aplikasi web yang disajikan, alamat utama langsung mengarah ke panel guru/admin
if (!webServed) app.get('/', (req, res) => res.redirect('/admin/'));
app.locals.webServed = webServed;

app.use(notFound);
app.use(errorHandler);

module.exports = app;
