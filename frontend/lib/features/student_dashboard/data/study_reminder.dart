import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import 'results_repository.dart';
import 'study_stats.dart';

/// Pengingat belajar harian: notifikasi "AdaNando" setiap hari pukul 18.00 WIB.
/// Notifikasi lokal (tanpa server), hanya di aplikasi Android. Bila hari ini kamu sudah belajar,
/// notifikasi hari ini dilewati dan baru muncul lagi besok, jadi streak tetap menyala tanpa mengganggu.
class StudyReminder {
  StudyReminder._();

  static final _plugin = FlutterLocalNotificationsPlugin();
  static const _prefKey = 'study_reminder_on';
  static const _id = 1800;
  static bool _ready = false;

  /// Hanya aplikasi Android. Web (iPhone) dan platform lain tidak didukung.
  static bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  static Future<void> _init() async {
    if (_ready || !supported) return;
    tzdata.initializeTimeZones();
    await _plugin.initialize(
      const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')),
    );
    _ready = true;
  }

  static Future<bool> isEnabled() async {
    if (!supported) return false;
    final p = await SharedPreferences.getInstance();
    return p.getBool(_prefKey) ?? false;
  }

  /// Minta izin notifikasi lalu aktifkan. False bila izin ditolak / tidak didukung.
  static Future<bool> enable() async {
    if (!supported) return false;
    await _init();
    final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    final granted = await android?.requestNotificationsPermission();
    if (granted == false) return false;
    final p = await SharedPreferences.getInstance();
    await p.setBool(_prefKey, true);
    await sync();
    return true;
  }

  static Future<void> disable() async {
    if (!supported) return;
    await _init();
    final p = await SharedPreferences.getInstance();
    await p.setBool(_prefKey, false);
    await _plugin.cancel(_id);
  }

  /// Dipanggil saat aplikasi dibuka dan setiap selesai belajar: jadwalkan ulang bila pengingat aktif.
  static Future<void> syncIfEnabled() async {
    if (await isEnabled()) await sync();
  }

  static Future<void> sync() async {
    if (!supported) return;
    try {
      await _init();
      final history = await ResultsRepository().history();
      final stats = StudyStats.compute(history);

      final jakarta = tz.getLocation('Asia/Jakarta');
      final now = tz.TZDateTime.now(jakarta);
      var first = tz.TZDateTime(jakarta, now.year, now.month, now.day, 18);
      if (stats.studiedToday || !first.isAfter(now)) {
        first = first.add(const Duration(days: 1)); // sudah belajar / lewat 18.00 -> mulai besok
      }

      final body = stats.streak > 0
          ? 'Streak ${stats.streak} harimu menunggu! Latihan sebentar yuk biar apinya tetap menyala 🔥'
          : 'Yuk latihan soal hari ini dan nyalakan streak belajarmu 🔥';

      await _plugin.zonedSchedule(
        _id,
        'AdaNando',
        body,
        first,
        const NotificationDetails(
          android: AndroidNotificationDetails(
            'study_reminder',
            'Pengingat Belajar',
            channelDescription: 'Pengingat harian pukul 18.00 WIB untuk menjaga streak belajar',
            importance: Importance.high,
            priority: Priority.high,
          ),
        ),
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
        matchDateTimeComponents: DateTimeComponents.time, // berulang tiap hari pada jam yang sama
      );
    } catch (_) {
      // Gagal menjadwalkan bukan hal fatal; dicoba lagi saat aplikasi dibuka berikutnya.
    }
  }
}
