// lib/core/network/dio_client.dart
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';

class DioClient {
  DioClient._();

  /// Token JWT. Diisi setelah login: DioClient.setToken(token)
  static String? _token;
  static void setToken(String? token) => _token = token;
  static void clearToken() => _token = null;

  /// Token saat ini (dipakai untuk masuk otomatis ke panel web admin).
  static String? get token => _token;

  /// Dipanggil saat server menolak token (sesi habis / login di perangkat lain /
  /// akun dinonaktifkan). Diisi oleh AuthProvider.
  static void Function(String message)? onUnauthorized;

  static String get baseUrl {
    // 1. JIKA DI WEB (PRODUCTION / VERCEL)
    // kReleaseMode bernilai true jika di-build oleh Vercel.
    if (kIsWeb && kReleaseMode) {
      return 'https://adanando-production.up.railway.app/api/v1';
    }

    // 2. JIKA DI WEB (DEBUG / flutter run -d chrome)
    // Saat ngoding di laptop, otomatis nembak ke backend lokal.
    if (kIsWeb) {
      return 'http://127.0.0.1:8080/api/v1'; // Sesuaikan 8080 dengan port backend lokal Anda
    }

    // 3. JIKA DI ANDROID (APK), PAKAI .env
    if (dotenv.isInitialized) {
      final fromEnv = dotenv.maybeGet('API_BASE_URL');
      if (fromEnv != null && fromEnv.trim().isNotEmpty) return fromEnv.trim();
    }

    // 4. Cadangan untuk Emulator Android
    if (defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:8080/api/v1'; 
    }
    
    // 5. Fallback
    return 'http://127.0.0.1:8080/api/v1';
  }

  /// Alamat lengkap untuk berkas milik server (gambar soal, mis. /uploads/…).
  /// Alamat yang sudah lengkap (http…) dikembalikan apa adanya.
  static String assetUrl(String path) {
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    final origin = baseUrl.replaceFirst(RegExp(r'/api/v1/?$'), '');
    return path.startsWith('/') ? '$origin$path' : '$origin/$path';
  }

  /// Singleton Dio, dibuat sekali saat pertama dipakai (lazy).
  static final Dio instance = _build();

  static Dio _build() {
    final dio = Dio(
      BaseOptions(
        baseUrl: baseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 20),
        sendTimeout: const Duration(seconds: 20),
        headers: const {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        // 4xx tidak dilempar sebagai exception, jadi pesan error backend bisa dibaca
        validateStatus: (status) => status != null && status < 500,
      ),
    );

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (_token != null && _token!.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $_token';
          }
          handler.next(options);
        },
        onResponse: (response, handler) {
          // 401 selain di layar login = sesi dicabut server
          final isLogin = response.requestOptions.path.contains('/auth/login');
          if (response.statusCode == 401 && !isLogin && _token != null) {
            final data = response.data;
            final msg = (data is Map && data['message'] != null)
                ? data['message'].toString()
                : 'Sesi berakhir. Silakan login ulang.';
            onUnauthorized?.call(msg);
          }
          handler.next(response);
        },
      ),
    );

    if (kDebugMode) {
      debugPrint('🌐 DioClient baseUrl: ${dio.options.baseUrl}');
      // Body tidak dicatat agar password / token tidak muncul di log.
      dio.interceptors.add(
        LogInterceptor(
          requestBody: false,
          responseBody: false,
          error: true,
          logPrint: (o) => debugPrint(o.toString()),
        ),
      );
    }

    return dio;
  }
}