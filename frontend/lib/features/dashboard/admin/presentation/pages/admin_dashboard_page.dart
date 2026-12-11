import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../../core/network/dio_client.dart';
import '../../../../../core/security/panel_redirect.dart';
import '../../../../../core/theme/app_theme.dart';
import '../../../../auth/presentation/providers/auth_provider.dart';

/// Admin / guru / pengawas langsung dibawa ke Panel Web begitu login (juga saat sesi dipulihkan).
/// Layar ini hanya berupa indikator memuat sekejap; tombol manual baru muncul bila
/// perpindahan tidak berhasil dalam beberapa detik.
class AdminDashboardPage extends StatefulWidget {
  const AdminDashboardPage({super.key});

  @override
  State<AdminDashboardPage> createState() => _AdminDashboardPageState();
}

class _AdminDashboardPageState extends State<AdminDashboardPage> {
  bool _showFallback = false;

  /// Alamat panel = alamat server API dengan akhiran /admin.
  String get _panelUrl =>
      DioClient.baseUrl.replaceFirst(RegExp(r'/api/v1/?$'), '/admin/');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _open());
    Future<void>.delayed(const Duration(seconds: 4), () {
      if (mounted) setState(() => _showFallback = true);
    });
  }

  Future<void> _open() async {
    final token = DioClient.token;
    // Token dibawa lewat #fragment (tidak dikirim ke server; panel langsung menghapusnya dari URL)
    // Alamat aplikasi ini ikut dikirim agar panel tahu ke mana harus kembali saat admin menekan Keluar
    final app = Uri.base.scheme.startsWith('http')
        ? '&app=${Uri.encodeComponent(Uri.base.origin)}'
        : '';
    final url = (token != null && token.isNotEmpty)
        ? '$_panelUrl#sso=$token$app'
        : _panelUrl;
    final ok = await PanelRedirect.go(url);
    if (!ok && mounted) setState(() => _showFallback = true);
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(24),
                  child: Image.asset(
                    'assets/images/logo_mark.png',
                    width: 110,
                    height: 110,
                    errorBuilder: (c, e, s) => const Icon(Icons.school_rounded, size: 80, color: AppColors.primary),
                  ),
                ),
                const SizedBox(height: 22),
                Text(
                  'Halo, ${auth.userName ?? ''}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Membuka Panel Admin…',
                  style: TextStyle(color: AppColors.muted),
                ),
                const SizedBox(height: 18),
                const SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 3)),
                if (_showFallback) ...[
                  const SizedBox(height: 28),
                  FilledButton.icon(
                    onPressed: _open,
                    icon: const Icon(Icons.open_in_new),
                    label: const Text('Buka Panel Admin'),
                  ),
                  const SizedBox(height: 10),
                  SelectableText(_panelUrl, style: const TextStyle(color: AppColors.primary, fontWeight: FontWeight.w700)),
                  TextButton(
                    onPressed: () => context.read<AuthProvider>().logout(),
                    child: const Text('Keluar'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
