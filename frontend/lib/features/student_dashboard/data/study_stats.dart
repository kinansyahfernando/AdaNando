import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'models/result_entry.dart';

/// Dinaikkan setiap ada hasil baru tersimpan, agar kartu progres di beranda memuat ulang.
final ValueNotifier<int> studyDataVersion = ValueNotifier<int>(0);

class StudyBadge {
  const StudyBadge({
    required this.id,
    required this.title,
    required this.description,
    required this.icon,
    required this.unlocked,
  });

  final String id;
  final String title;
  final String description;
  final IconData icon;
  final bool unlocked;
}

/// Statistik belajar (rentetan hari, target harian, lencana) dihitung dari riwayat hasil.
/// Murni logika (tanpa jaringan), jadi mudah diuji.
class StudyStats {
  const StudyStats({
    required this.streak,
    required this.bestStreak,
    required this.studiedToday,
    required this.todayQuestions,
    required this.totalQuestions,
    required this.totalSessions,
    required this.accuracy,
    required this.badges,
  });

  /// Target soal per hari.
  static const int dailyTarget = 20;

  final int streak;
  final int bestStreak;
  final bool studiedToday;
  final int todayQuestions;
  final int totalQuestions;
  final int totalSessions;
  final double accuracy;
  final List<StudyBadge> badges;

  double get todayProgress => (todayQuestions / dailyTarget).clamp(0.0, 1.0);
  bool get todayDone => todayQuestions >= dailyTarget;
  int get remainingToday => (dailyTarget - todayQuestions).clamp(0, dailyTarget);
  int get unlockedCount => badges.where((b) => b.unlocked).length;

  static DateTime _day(DateTime d) => DateTime(d.year, d.month, d.day);

  factory StudyStats.compute(List<ResultEntry> entries, {DateTime? now}) {
    final today = _day(now ?? DateTime.now());
    final perDay = <DateTime, int>{};
    var total = 0;
    var correct = 0;
    var hasTryout = false;

    for (final e in entries) {
      if (e.total <= 0) continue;
      final d = _day(e.date);
      perDay[d] = (perDay[d] ?? 0) + e.total;
      total += e.total;
      correct += e.correct;
      if (e.isTryout) hasTryout = true;
    }

    // Rentetan: hari berturut-turut sampai hari ini (atau kemarin bila hari ini belum belajar)
    final studiedToday = perDay.containsKey(today);
    var cursor = studiedToday ? today : today.subtract(const Duration(days: 1));
    var streak = 0;
    while (perDay.containsKey(cursor)) {
      streak++;
      cursor = cursor.subtract(const Duration(days: 1));
    }

    // Rentetan terbaik sepanjang riwayat
    final days = perDay.keys.toList()..sort();
    var best = 0;
    var run = 0;
    DateTime? prev;
    for (final d in days) {
      run = (prev != null && d.difference(prev).inDays == 1) ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    }

    final accuracy = total == 0 ? 0.0 : correct / total;
    final hitTargetDay = perDay.values.any((v) => v >= dailyTarget);

    final badges = <StudyBadge>[
      StudyBadge(id: 'first', title: 'Langkah Pertama', description: 'Selesaikan sesi belajar pertamamu.', icon: Icons.flag_rounded, unlocked: total > 0),
      StudyBadge(id: 'streak3', title: '3 Hari Beruntun', description: 'Belajar 3 hari berturut-turut.', icon: Icons.local_fire_department_rounded, unlocked: best >= 3),
      StudyBadge(id: 'streak7', title: 'Seminggu Konsisten', description: 'Belajar 7 hari berturut-turut.', icon: Icons.whatshot_rounded, unlocked: best >= 7),
      StudyBadge(id: 'target', title: 'Target Harian', description: 'Capai $dailyTarget soal dalam satu hari.', icon: Icons.task_alt_rounded, unlocked: hitTargetDay),
      StudyBadge(id: 'q100', title: '100 Soal', description: 'Kerjakan total 100 soal.', icon: Icons.quiz_rounded, unlocked: total >= 100),
      StudyBadge(id: 'q500', title: '500 Soal', description: 'Kerjakan total 500 soal.', icon: Icons.military_tech_rounded, unlocked: total >= 500),
      StudyBadge(id: 'acc80', title: 'Teliti', description: 'Akurasi 80% atau lebih (minimal 30 soal).', icon: Icons.verified_rounded, unlocked: total >= 30 && accuracy >= 0.8),
      StudyBadge(id: 'tryout', title: 'Pejuang Try Out', description: 'Selesaikan sebuah Try Out atau ujian.', icon: Icons.emoji_events_rounded, unlocked: hasTryout),
    ];

    return StudyStats(
      streak: streak,
      bestStreak: best,
      studiedToday: studiedToday,
      todayQuestions: perDay[today] ?? 0,
      totalQuestions: total,
      totalSessions: entries.where((e) => e.total > 0).length,
      accuracy: accuracy,
      badges: badges,
    );
  }
}
