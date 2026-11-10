import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../auth/presentation/providers/auth_provider.dart';

/// Konfirmasi lalu keluar. Setelah keluar, AuthGate otomatis kembali ke halaman login.
Future<void> confirmAndLogout(BuildContext context) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      icon: const Icon(Icons.logout_rounded),
      title: const Text('Keluar dari akun?'),
      content: const Text('Kamu perlu login lagi untuk melanjutkan belajar.'),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(dialogContext).pop(false),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(dialogContext).pop(true),
          child: const Text('Keluar'),
        ),
      ],
    ),
  );

  if (confirmed != true || !context.mounted) return;
  await context.read<AuthProvider>().logout();
}
