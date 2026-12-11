FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
# Tabel dibuat / diperbarui otomatis tiap start (aman diulang), lalu server berjalan
# Bila migrasi gagal (mis. database belum terhubung), server tetap menyala supaya alasan gagalnya terbaca di log
# dan /api/v1/health, bukan berhenti total dengan 502 Bad Gateway.
CMD ["sh", "-c", "node scripts/migrate.js || echo '⚠️ Migrasi gagal - lihat pesan di atas'; node server.js"]
