import 'dart:ui' show PointerDeviceKind;

import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:provider/provider.dart';

import 'core/app_navigator.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/presentation/pages/change_password_page.dart';
import 'features/auth/presentation/pages/login_page.dart';
import 'features/auth/presentation/pages/splash_page.dart';
import 'features/auth/presentation/providers/auth_provider.dart';
import 'features/dashboard/admin/presentation/pages/admin_dashboard_page.dart';
import 'features/student_dashboard/presentation/pages/student_dashboard_page.dart';
import 'features/student_dashboard/presentation/providers/room_provider.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await dotenv.load();
  } catch (_) {
    // Tanpa .env, DioClient memakai alamat bawaan sesuai platform.
  }

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()..init()),
        // State room Belajar Bareng (dipakai lobby, ujian, dan hasil)
        ChangeNotifierProvider(create: (_) => RoomProvider()),
      ],
      child: const MyApp(),
    ),
  );
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'AdaNando',
      navigatorKey: appNavigatorKey,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      // Ukuran font sistem yang ekstrem dibatasi agar tata letak tidak pecah di HP/tablet/web;
      // mouse/trackpad juga boleh menggeser daftar (penting saat web dibuka di laptop).
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(textScaler: mq.textScaler.clamp(minScaleFactor: 0.85, maxScaleFactor: 1.3)),
          child: ScrollConfiguration(
            behavior: const MaterialScrollBehavior().copyWith(
              dragDevices: {
                PointerDeviceKind.touch,
                PointerDeviceKind.mouse,
                PointerDeviceKind.trackpad,
                PointerDeviceKind.stylus,
              },
            ),
            child: child ?? const SizedBox.shrink(),
          ),
        );
      },
      home: const AuthGate(),
    );
  }
}

/// Menentukan layar utama dari status login: splash → login → ganti password
/// (akun baru) → beranda sesuai role.
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  /// Logo tampil minimal selama ini setiap aplikasi baru dibuka.
  static const _minSplash = Duration(milliseconds: 2500);
  bool _splashDone = false;

  @override
  void initState() {
    super.initState();
    Future<void>.delayed(_minSplash, () {
      if (mounted) setState(() => _splashDone = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    final Widget page;
    // Belum sesi tersimpan? Setelah logo: login. Sudah pernah login di perangkat ini
    // (token masih berlaku): langsung ke beranda tanpa login ulang.
    if (!auth.ready || !_splashDone) {
      page = const SplashPage(key: ValueKey('splash'));
    } else if (!auth.isLoggedIn) {
      page = const LoginPage(key: ValueKey('login'));
    } else if (auth.mustChangePassword) {
      page = const ChangePasswordPage(key: ValueKey('change'), forced: true);
    } else if (auth.userRole == 'siswa') {
      page = const StudentDashboardPage(key: ValueKey('student'));
    } else {
      page = const AdminDashboardPage(key: ValueKey('admin'));
    }

    // Perpindahan login <-> beranda memudar halus, bukan berganti mendadak
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 350),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: Tween<Offset>(begin: const Offset(0, 0.02), end: Offset.zero).animate(animation),
          child: child,
        ),
      ),
      child: page,
    );
  }
}
