/// Versi web: pengingat tidak didukung (tidak ada notifikasi terjadwal di browser/PWA iPhone).
class StudyReminder {
  StudyReminder._();

  static bool get supported => false;
  static Future<bool> isEnabled() async => false;
  static Future<bool> enable() async => false;
  static Future<void> disable() async {}
  static Future<void> syncIfEnabled() async {}
  static Future<void> sync() async {}
}
