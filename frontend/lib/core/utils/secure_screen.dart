import 'package:flutter/services.dart';

/// Memblokir screenshot & rekam layar (Android, lewat FLAG_SECURE).
/// Di web / platform lain pemanggilan ini diabaikan tanpa error.
class SecureScreen {
  SecureScreen._();

  static const MethodChannel _channel = MethodChannel('adanando/secure');

  static Future<void> enable() => _call('enable');

  static Future<void> disable() => _call('disable');

  /// Android: "mengunci" aplikasi (screen pinning) sehingga tombol Home / Recent tidak
  /// bisa dipakai keluar dari ujian. Sistem meminta persetujuan sekali.
  /// Di web / iOS tidak melakukan apa-apa.
  static Future<void> pinApp() => _call('pin');

  static Future<void> unpinApp() => _call('unpin');

  static Future<void> _call(String method) async {
    try {
      await _channel.invokeMethod<void>(method);
    } catch (_) {
      // Tidak didukung di platform ini (mis. web): abaikan.
    }
  }
}
