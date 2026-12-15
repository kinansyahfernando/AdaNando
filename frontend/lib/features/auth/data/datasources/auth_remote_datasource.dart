import 'package:dio/dio.dart';
import '../../../../core/network/dio_client.dart';

class AuthRemoteDataSource {
  final Dio _dio = DioClient.instance;

  Future<Map<String, dynamic>> config() async {
    final response = await _dio.get('/auth/config');
    return _handle(response);
  }

  Future<Map<String, dynamic>> login(String identifier, String password) async {
    final response = await _dio.post('/auth/login', data: {
      'identifier': identifier,
      'password': password,
    });
    return _handle(response);
  }

  Future<Map<String, dynamic>> register(String name, String email, String password) async {
    // Role tidak dikirim. Pendaftaran publik otomatis jadi siswa di backend.
    final response = await _dio.post('/auth/register', data: {
      'name': name,
      'email': email,
      'password': password,
    });
    return _handle(response);
  }

  Future<Map<String, dynamic>> me() async {
    final response = await _dio.get('/auth/me');
    return _handle(response);
  }

  Future<Map<String, dynamic>> updateName(String name) async {
    final response = await _dio.patch('/auth/me', data: {'name': name});
    return _handle(response);
  }

  Future<Map<String, dynamic>> changePassword(String oldPassword, String newPassword) async {
    final response = await _dio.post('/auth/change-password', data: {
      'oldPassword': oldPassword,
      'newPassword': newPassword,
    });
    return _handle(response);
  }

  /// Sinyal "aplikasi sedang dibuka" -> status Online di panel admin.
  Future<void> ping() async {
    try {
      await _dio.post('/auth/ping');
    } catch (_) {
      // Abaikan: sinyal berikutnya akan dicoba lagi.
    }
  }

  /// Aplikasi ditutup / masuk latar belakang -> status Offline.
  Future<void> offline() async {
    try {
      await _dio.post('/auth/offline');
    } catch (_) {
      // Tidak masalah bila gagal; status otomatis Offline setelah ±90 detik.
    }
  }

  Future<void> logout() async {
    try {
      await _dio.post('/auth/logout');
    } catch (_) {
      // Tidak masalah bila gagal (mis. offline).
    }
  }

  /// Karena validateStatus < 500, status 4xx tidak dilempar Dio.
  /// Di sini kita lempar sendiri dengan pesan dari backend.
  Map<String, dynamic> _handle(Response response) {
    final code = response.statusCode ?? 0;
    final data = response.data;

    if (code >= 200 && code < 300 && data is Map<String, dynamic>) {
      return data;
    }

    final message = (data is Map && data['message'] != null)
        ? data['message'].toString()
        : 'Terjadi kesalahan (kode $code)';
    throw Exception(message);
  }
}
