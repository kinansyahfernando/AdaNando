import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/dio_client.dart';
import 'models/result_entry.dart';
import 'room_repository.dart' show ApiException;
import 'study_stats.dart';

/// Riwayat hasil latihan & try out (untuk halaman Potensi).
class ResultsRepository {
  final Dio _dio = DioClient.instance;

  static const String _pendingKey = 'ada_pending_practice';

  /// Kirim jawaban satu sesi latihan; NILAI dihitung server, bukan dari aplikasi.
  /// Bila koneksi putus, sesi disimpan di perangkat dan dikirim otomatis nanti (tidak hilang).
  Future<void> savePractice(List<({String questionId, int chosenIndex})> answers) async {
    if (answers.isEmpty) return;
    final payload = [
      for (final a in answers) {'questionId': int.tryParse(a.questionId) ?? 0, 'chosenIndex': a.chosenIndex},
    ];
    if (await _send(payload)) {
      studyDataVersion.value++;
      flushPending();
    } else {
      await _enqueue(payload);
    }
  }

  /// true = server memproses (atau menolak permanen karena data tidak valid); false = gagal jaringan.
  Future<bool> _send(List<Map<String, dynamic>> payload) async {
    try {
      final r = await _dio.post('/practice/finish', data: {'answers': payload});
      return (r.statusCode ?? 500) < 500;
    } catch (_) {
      return false;
    }
  }

  Future<void> _enqueue(List<Map<String, dynamic>> payload) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList(_pendingKey) ?? <String>[];
      list.add(jsonEncode(payload));
      await prefs.setStringList(_pendingKey, list);
    } catch (_) {
      // penyimpanan tidak tersedia: abaikan
    }
  }

  /// Kirim ulang sesi latihan yang tertunda. Aman dipanggil kapan saja.
  Future<void> flushPending() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList(_pendingKey) ?? <String>[];
      if (list.isEmpty) return;
      final remaining = <String>[];
      var sentAny = false;
      for (final item in list) {
        final payload = (jsonDecode(item) as List).whereType<Map>().map((m) => m.cast<String, dynamic>()).toList();
        if (await _send(payload)) {
          sentAny = true;
        } else {
          remaining.add(item);
        }
      }
      await prefs.setStringList(_pendingKey, remaining);
      if (sentAny) studyDataVersion.value++;
    } catch (_) {
      // abaikan
    }
  }

  /// Seluruh riwayat per subtes dan sesi try out/ujian.
  Future<ResultsBundle> historyBundle() async {
    final response = await _dio.get('/results/history');
    final code = response.statusCode ?? 0;
    final data = response.data;

    if (code >= 200 && code < 300 && data is Map<String, dynamic>) {
      final items = ((data['items'] as List?) ?? const [])
          .whereType<Map>()
          .map((m) => ResultEntry.fromJson(m.cast<String, dynamic>()))
          .toList();
      final tryouts = ((data['tryouts'] as List?) ?? const [])
          .whereType<Map>()
          .map((m) => TryoutHistoryItem.fromJson(m.cast<String, dynamic>()))
          .toList();
      return ResultsBundle(items: items, tryouts: tryouts);
    }

    final message = (data is Map && data['message'] != null)
        ? data['message'].toString()
        : 'Gagal memuat riwayat (kode $code)';
    throw ApiException(message, code);
  }

  /// Seluruh riwayat per subtes, urut dari yang terlama ke terbaru.
  Future<List<ResultEntry>> history() async => (await historyBundle()).items;
}
