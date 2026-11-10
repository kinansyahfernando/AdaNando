import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import 'models/subtest.dart';
import 'subtest_catalog.dart';

const String mixSubtestId = 'mix';

/// Pilihan "Campuran": soal acak dari semua subtes.
const Subtest mixSubtest = Subtest(
  id: mixSubtestId,
  code: 'MIX',
  name: 'Campuran Semua Subtes',
  description: 'Soal acak dari seluruh subtes UTBK.',
  icon: Icons.shuffle,
  color: AppColors.bareng,
);

/// Katalog tampilan subtes. Soal TIDAK disimpan di aplikasi: semua soal dan kunci
/// jawaban berada di server (lihat repository latihan / ujian / room).
class BankLookup {
  BankLookup._();

  static List<Subtest> get allSubtests => [
    for (final c in SubtestCatalog.categories) ...c.subtests,
  ];

  /// Urutan pilihan di layar: Campuran dulu, lalu semua subtes.
  static List<Subtest> get choices => [mixSubtest, ...allSubtests];

  static Subtest subtestById(String id) {
    if (id == mixSubtestId) return mixSubtest;
    for (final s in allSubtests) {
      if (s.id == id) return s;
    }
    return mixSubtest;
  }

  /// Subtes untuk tampilan ujian. Mapel buatan sekolah (bukan UTBK) tidak ada di
  /// katalog, jadi dibuatkan tampilan umum dari nama yang dikirim server.
  static Subtest forSection(String id, String name) {
    for (final s in allSubtests) {
      if (s.id == id) return s;
    }
    final code = name.trim().isEmpty
        ? id.toUpperCase()
        : name
              .trim()
              .split(RegExp(r'\s+'))
              .map((w) => w.isEmpty ? '' : w[0])
              .take(4)
              .join()
              .toUpperCase();
    return Subtest(
      id: id,
      code: code,
      name: name,
      description: name,
      icon: Icons.school_outlined,
      color: AppColors.primary,
    );
  }
}
