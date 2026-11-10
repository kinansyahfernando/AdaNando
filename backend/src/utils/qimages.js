// src/utils/qimages.js
// Gambar pilihan jawaban (option_images di DB) -> array sepanjang jumlah pilihan: URL atau null.
const { parseJson } = require('./http');
const { isOwnUrl } = require('./uploads');

const optionImages = (q) => {
  const n = parseJson(q.options, []).length;
  const arr = parseJson(q.option_images, []);
  return Array.from({ length: n }, (_, i) => (isOwnUrl(arr[i]) ? arr[i] : null));
};

module.exports = { optionImages };
