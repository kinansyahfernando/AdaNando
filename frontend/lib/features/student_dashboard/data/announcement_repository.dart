import 'package:dio/dio.dart';

import '../../../core/network/dio_client.dart';

class Announcement {
  const Announcement({required this.id, required this.title, required this.body, required this.createdAt});

  final int id;
  final String title;
  final String body;
  final DateTime createdAt;
}

/// Pengumuman dari guru / admin untuk siswa.
class AnnouncementRepository {
  final Dio _dio = DioClient.instance;

  /// Gagal memuat bukan masalah besar: kembalikan daftar kosong.
  Future<List<Announcement>> latest() async {
    try {
      final response = await _dio.get('/announcements');
      final data = response.data;
      if ((response.statusCode ?? 0) != 200 || data is! Map) return const [];
      return [
        for (final e in (data['items'] as List? ?? const []))
          if (e is Map)
            Announcement(
              id: (e['id'] as num).toInt(),
              title: (e['title'] ?? '').toString(),
              body: (e['body'] ?? '').toString(),
              createdAt: DateTime.fromMillisecondsSinceEpoch((e['createdAt'] as num?)?.toInt() ?? 0),
            ),
      ];
    } catch (_) {
      return const [];
    }
  }
}
