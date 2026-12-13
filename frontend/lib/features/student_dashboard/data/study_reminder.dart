// Pintu masuk tunggal untuk pengingat belajar.
// Di aplikasi Android/desktop memakai notifikasi lokal sungguhan; di web (Vercel/iPhone) memakai versi kosong
// supaya paket notifikasi tidak ikut dikompilasi ke web.
export 'study_reminder_stub.dart' if (dart.library.io) 'study_reminder_native.dart';
