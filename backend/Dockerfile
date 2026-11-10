FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
# Tabel dibuat / diperbarui otomatis tiap start (aman diulang), lalu server berjalan
CMD ["sh", "-c", "node scripts/migrate.js && node server.js"]
