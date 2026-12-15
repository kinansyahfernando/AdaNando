import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../core/theme/app_theme.dart';
import '../../../onboarding/onboarding_guide.dart';
import '../providers/auth_provider.dart';
import 'login_page.dart' show AuthBrandPanel, AuthLogo;

/// Layar daftar akun siswa. Tampilan senada dengan layar login:
/// layar lebar = dua kolom (panel merek + form), HP = logo di atas kartu form.
class RegisterPage extends StatefulWidget {
  const RegisterPage({super.key});

  @override
  State<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends State<RegisterPage> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  bool _hide = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Daftar syarat password ikut berubah langsung saat mengetik.
    _passwordController.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  /// Aturan sama dengan server: email valid, password 8-72 karakter, ada huruf besar, huruf kecil, dan angka.
  String? _validate(String name, String email, String password, String confirm) {
    if (name.isEmpty || email.isEmpty || password.isEmpty) {
      return 'Nama, email, dan password wajib diisi.';
    }
    if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)) {
      return 'Format email tidak valid.';
    }
    if (password.length < 8) return 'Password minimal 8 karakter.';
    if (password.length > 72) return 'Password maksimal 72 karakter.';
    if (!RegExp(r'[A-Z]').hasMatch(password)) return 'Password harus memuat huruf besar.';
    if (!RegExp(r'[a-z]').hasMatch(password)) return 'Password harus memuat huruf kecil.';
    if (!RegExp(r'\d').hasMatch(password)) return 'Password harus memuat angka.';
    if (password != confirm) return 'Konfirmasi password tidak sama.';
    return null;
  }

  Future<void> _handleRegister() async {
    final provider = context.read<AuthProvider>();
    final name = _nameController.text.trim();
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    final problem = _validate(name, email, password, _confirmController.text);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() => _error = null);

    final registered = await provider.register(name, email, password);
    if (!mounted) return;
    if (!registered) {
      setState(() => _error = provider.errorMessage ?? 'Pendaftaran gagal.');
      return;
    }

    // Akun baru: panduan penggunaan akan tampil sekali saat pertama masuk.
    await OnboardingStore.markPending(email);

    // Akun jadi: langsung masuk supaya tidak perlu mengetik ulang.
    final loggedIn = await provider.login(email, password);
    if (!mounted) return;
    if (!loggedIn) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Pendaftaran berhasil! Silakan masuk.'),
          backgroundColor: AppColors.success,
        ),
      );
    }
    Navigator.of(context).pop(); // AuthGate sudah menampilkan beranda bila login berhasil
  }

  InputDecoration _decoration(String label, IconData icon, {Widget? suffix, String? helper}) {
    return InputDecoration(
      labelText: label,
      helperText: helper,
      prefixIcon: Icon(icon),
      suffixIcon: suffix,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
    );
  }

  Widget _form(AuthProvider auth, {required bool showBrand}) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (showBrand) ...[
          const Center(child: AuthLogo(size: 120)),
          const SizedBox(height: 10),
        ],
        const Text(
          'Buat akun baru ✨',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 4),
        const Text(
          'Daftar gratis dan mulai latihan soal',
          style: TextStyle(color: AppColors.muted),
        ),
        const SizedBox(height: 22),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: AppColors.border),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withAlpha(12),
                blurRadius: 24,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AnimatedSize(
                  duration: const Duration(milliseconds: 250),
                  curve: Curves.easeOutCubic,
                  child: _error == null
                      ? const SizedBox(width: double.infinity)
                      : Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.dangerSoft,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              children: [
                                const Icon(Icons.info_outline, color: AppColors.danger),
                                const SizedBox(width: 10),
                                Expanded(child: Text(_error!)),
                              ],
                            ),
                          ),
                        ),
                ),
                TextField(
                  controller: _nameController,
                  textInputAction: TextInputAction.next,
                  textCapitalization: TextCapitalization.words,
                  autofillHints: const [AutofillHints.name],
                  decoration: _decoration('Nama lengkap', Icons.person_outline),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _emailController,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.email],
                  decoration: _decoration('Email', Icons.mail_outline),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _passwordController,
                  obscureText: _hide,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.newPassword],
                  decoration: _decoration(
                    'Password',
                    Icons.lock_outline,
                    suffix: IconButton(
                      icon: Icon(_hide ? Icons.visibility_off : Icons.visibility),
                      onPressed: () => setState(() => _hide = !_hide),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                _PasswordChecklist(password: _passwordController.text),
                const SizedBox(height: 14),
                TextField(
                  controller: _confirmController,
                  obscureText: _hide,
                  onSubmitted: (_) => _handleRegister(),
                  autofillHints: const [AutofillHints.newPassword],
                  decoration: _decoration('Ulangi password', Icons.lock_reset_outlined),
                ),
                const SizedBox(height: 20),
                auth.isLoading
                    ? const Center(child: CircularProgressIndicator())
                    : FilledButton(
                        onPressed: _handleRegister,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(0, 52),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        child: const Text(
                          'DAFTAR',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                      ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Sudah punya akun? Masuk'),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return Scaffold(
      backgroundColor: AppColors.background,
      body: LayoutBuilder(
        builder: (context, c) {
          final wide = c.maxWidth >= 860;
          if (wide) {
            return Row(
              children: [
                const Expanded(flex: 5, child: AuthBrandPanel()),
                Expanded(
                  flex: 4,
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(32),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 420),
                        child: _form(auth, showBrand: false),
                      ),
                    ),
                  ),
                ),
              ],
            );
          }
          return SafeArea(
            child: Stack(
              children: [
                Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(20),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 440),
                      child: _form(auth, showBrand: true),
                    ),
                  ),
                ),
                Positioned(
                  left: 4,
                  top: 4,
                  child: IconButton(
                    icon: const Icon(Icons.arrow_back_rounded),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Daftar syarat password yang tercentang langsung saat siswa mengetik.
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
