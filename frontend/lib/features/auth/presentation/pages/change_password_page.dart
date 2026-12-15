import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';

/// Ganti password. [forced] = true saat akun baru / habis direset admin:
/// siswa tidak bisa memakai fitur lain sebelum selesai.
class ChangePasswordPage extends StatefulWidget {
  const ChangePasswordPage({super.key, this.forced = false});

  final bool forced;

  static Route<void> route() => MaterialPageRoute<void>(
    builder: (_) => const ChangePasswordPage(),
  );

  @override
  State<ChangePasswordPage> createState() => _ChangePasswordPageState();
}

class _ChangePasswordPageState extends State<ChangePasswordPage> {
  final _old = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  String? _error;

  @override
  void initState() {
    super.initState();
    // Daftar syarat password ikut berubah langsung saat mengetik.
    _new.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _old.dispose();
    _new.dispose();
    _confirm.dispose();
    super.dispose();
  }

  /// Aturan sama dengan register_page.dart: 8-72 karakter, ada huruf besar, huruf kecil, dan angka.
  String? _validate(String newPassword, String confirm) {
    if (newPassword.length < 8) return 'Password minimal 8 karakter.';
    if (newPassword.length > 72) return 'Password maksimal 72 karakter.';
    if (!RegExp(r'[A-Z]').hasMatch(newPassword)) {
      return 'Password harus memuat huruf besar.';
    }
    if (!RegExp(r'[a-z]').hasMatch(newPassword)) {
      return 'Password harus memuat huruf kecil.';
    }
    if (!RegExp(r'\d').hasMatch(newPassword)) {
      return 'Password harus memuat angka.';
    }
    if (newPassword != confirm) return 'Konfirmasi password tidak sama.';
    return null;
  }

  Future<void> _save() async {
    final problem = _validate(_new.text, _confirm.text);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() => _error = null);
    final auth = context.read<AuthProvider>();
    final ok = await auth.changePassword(_old.text, _new.text);
    if (!mounted) return;
    if (!ok) {
      setState(() => _error = auth.errorMessage);
      return;
    }
    if (!widget.forced) {
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Password berhasil diganti.')),
      );
    }
    // Bila forced: AuthGate otomatis pindah ke beranda karena mustChangePassword = false.
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return PopScope(
      canPop: !widget.forced,
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: !widget.forced,
          title: Text(widget.forced ? 'Buat Password Baru' : 'Ganti Password'),
          actions: [
            if (widget.forced)
              TextButton(
                onPressed: () => context.read<AuthProvider>().logout(),
                child: const Text('Keluar'),
              ),
          ],
        ),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (widget.forced)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 16),
                        child: Text(
                          'Demi keamanan akunmu, ganti password sementara dari sekolah dengan password baru yang hanya kamu yang tahu.',
                          style: TextStyle(color: AppColors.muted),
                        ),
                      ),
                    TextField(
                      controller: _old,
                      obscureText: true,
                      decoration: InputDecoration(
                        labelText: widget.forced
                            ? 'Password sementara'
                            : 'Password lama',
                        border: const OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _new,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Password baru',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    _PasswordChecklist(password: _new.text),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _confirm,
                      obscureText: true,
                      onSubmitted: (_) => _save(),
                      decoration: const InputDecoration(
                        labelText: 'Ulangi password baru',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        _error!,
                        style: const TextStyle(color: AppColors.danger),
                      ),
                    ],
                    const SizedBox(height: 20),
                    auth.isLoading
                        ? const Center(child: CircularProgressIndicator())
                        : FilledButton(
                            onPressed: _save,
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(0, 50),
                            ),
                            child: const Text('Simpan Password'),
                          ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Daftar syarat password yang tercentang langsung saat mengetik (sama dengan RegisterPage).
class _PasswordChecklist extends StatelessWidget {
  const _PasswordChecklist({required this.password});

  final String password;

  @override
  Widget build(BuildContext context) {
    final rules = <(String, bool)>[
      ('Minimal 8 karakter', password.length >= 8),
      ('Memuat huruf besar (A-Z)', RegExp(r'[A-Z]').hasMatch(password)),
      ('Memuat huruf kecil (a-z)', RegExp(r'[a-z]').hasMatch(password)),
      ('Memuat angka (0-9)', RegExp(r'\d').hasMatch(password)),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (label, ok) in rules)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 2),
            child: Row(
              children: [
                Icon(
                  ok ? Icons.check_circle : Icons.radio_button_unchecked,
                  size: 18,
                  color: ok ? AppColors.success : AppColors.muted,
                ),
                const SizedBox(width: 8),
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 13,
                    color: ok ? AppColors.success : AppColors.muted,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
