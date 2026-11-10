// src/utils/uploads.js
// Penyimpanan gambar soal di disk server (public/uploads). Aman: tipe file dicek dari ISI file
// (magic bytes, bukan dari nama / header klien), nama file diacak, SVG sengaja tidak diizinkan.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { HttpError } = require('./http');

const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'public', 'uploads');
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB per gambar
const URL_PREFIX = '/uploads/';

/** Kenali tipe gambar dari byte awal. Mengembalikan ekstensi, atau null bila bukan gambar yang diizinkan. */
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  const head = buf.toString('ascii', 0, 6);
  if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Simpan buffer gambar; mengembalikan URL relatif, mis. /uploads/questions/2026/11/ab12….png */
async function saveImage(buffer, folder = 'questions') {
  if (buffer.length > MAX_IMAGE_BYTES) throw new HttpError('Ukuran gambar maksimal 3 MB.', 413);
  const ext = sniffImage(buffer);
  if (!ext) throw new HttpError('Berkas bukan gambar yang didukung (PNG, JPG, GIF, atau WEBP).', 400);

  const now = new Date();
  const rel = path.posix.join(folder, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'));
  const dir = path.join(UPLOAD_ROOT, ...rel.split('/'));
  await fs.promises.mkdir(dir, { recursive: true });

  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  await fs.promises.writeFile(path.join(dir, name), buffer, { flag: 'wx' });
  return `${URL_PREFIX}${rel}/${name}`;
}

/** URL milik kita (/uploads/…) yang bentuknya wajar? Mencegah path traversal / URL luar. */
const isOwnUrl = (u) => typeof u === 'string' && /^\/uploads\/[a-z0-9_\-\/]+\.(png|jpg|gif|webp)$/i.test(u) && !u.includes('..');

async function removeImage(url) {
  if (!isOwnUrl(url)) return;
  try { await fs.promises.unlink(path.join(UPLOAD_ROOT, ...url.slice(URL_PREFIX.length).split('/'))); } catch (_) { /* sudah tidak ada */ }
}

module.exports = { UPLOAD_ROOT, MAX_IMAGE_BYTES, sniffImage, saveImage, removeImage, isOwnUrl };
