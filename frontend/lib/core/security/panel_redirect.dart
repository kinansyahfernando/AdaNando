// Pindah ke panel web admin. Web: ganti halaman tanpa jejak riwayat (location.replace);
// platform lain: buka di browser.
export 'panel_redirect_stub.dart' if (dart.library.js_interop) 'panel_redirect_web.dart';
