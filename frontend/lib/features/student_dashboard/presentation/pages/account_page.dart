import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../core/motion/motion.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/utils/responsive.dart';
import '../../../auth/presentation/pages/change_password_page.dart';
import '../../../auth/presentation/providers/auth_provider.dart';
import '../../../onboarding/onboarding_guide.dart';
import '../../data/bank_lookup.dart';
import '../../data/models/result_entry.dart';
import '../../data/results_repository.dart';
import '../../data/study_reminder.dart';
import '../../data/study_stats.dart';
import '../widgets/logout_dialog.dart';
import 'potensi_page.dart';

/// Halaman akun siswa: profil, ringkasan belajar, capaian belajar (LO), menu pengaturan, dan keluar.
/// Angka diambil dari riwayat latihan asli. Bila belum ada riwayat / sedang offline, ditampilkan contoh data.
class AccountPage extends StatefulWidget {
  const AccountPage({super.key, this.onOpenPotensi});

  /// Dipanggil saat "Lihat Detail di Potensi" ditekan (pindah ke tab Potensi).
  final VoidCallback? onOpenPotensi;

  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _LoItem {
  const _LoItem(this.name, this.detail, this.done, this.started);
  final String name;
  final String detail;
  final bool done; // tuntas
  final bool started; // sudah pernah dipelajari
}

class _AccountData {
  const _AccountData({
    required this.total,
    required this.avgPct,
    required this.streak,
    required this.loPct,
    required this.items,
    required this.sample,
  });
  final int total;
  final int avgPct;
  final int streak;
  final int loPct;
  final List<_LoItem> items;
  final bool sample;

  /// Akun baru / belum ada riwayat: semua nol.
  static const _AccountData empty = _AccountData(
    total: 0,
    avgPct: 0,
    streak: 0,
    loPct: 0,
    sample: false,
    items: [],
  );
}

class _AccountPageState extends State<AccountPage> {
  final _repo = ResultsRepository();
  _AccountData? _data;
  bool _loading = true;
  bool _reminderOn = false;

  @override
  void initState() {
    super.initState();
    StudyReminder.isEnabled().then((v) {
      if (mounted) setState(() => _reminderOn = v);
    });
    studyDataVersion.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    studyDataVersion.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final history = await _repo.history();
      if (!mounted) return;
      setState(() {
        _data = _compute(history);
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _data = _AccountData.empty;
        _loading = false;
      });
    }
  }

  _AccountData _compute(List<ResultEntry> history) {
    final stats = StudyStats.compute(history);
    final perTotal = <String, int>{};
    final perCorrect = <String, int>{};
    for (final e in history) {
      if (e.total <= 0) continue;
      perTotal[e.subtestId] = (perTotal[e.subtestId] ?? 0) + e.total;
      perCorrect[e.subtestId] = (perCorrect[e.subtestId] ?? 0) + e.correct;
    }

    final subtests = BankLookup.allSubtests;
    var sum = 0.0;
    final items = <_LoItem>[];
    for (final s in subtests) {
      final t = perTotal[s.id] ?? 0;
      final acc = t == 0 ? 0.0 : (perCorrect[s.id] ?? 0) / t;
      sum += acc;
      final pct = (acc * 100).round();
      items.add(_LoItem(
        s.name,
        t == 0 ? 'Belum dipelajari' : 'Akurasi $pct% · $t soal',
        t >= 10 && acc >= 0.75,
        t > 0,
      ));
    }
    final loPct = subtests.isEmpty ? 0 : ((sum / subtests.length) * 100).round();

    // sorot: 1 yang tuntas (terbaik), lalu yang sedang dipelajari (akurasi terendah), lalu yang belum dimulai
    final done = items.where((i) => i.done).toList();
    final doing = items.where((i) => i.started && !i.done).toList();
    final notYet = items.where((i) => !i.started).toList();
    final shown = <_LoItem>[
      ...done.take(1),
      ...doing.take(2),
      ...notYet.take(3),
    ].take(3).toList();

    return _AccountData(
      total: stats.totalQuestions,
      avgPct: (stats.accuracy * 100).round(),
      streak: stats.streak,
      loPct: loPct,
      items: shown,
      sample: false,
    );
  }

  void _snack(String msg) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _editName(String current) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: AppColors.surface,
      builder: (_) => _EditNameSheet(initial: current),
    );
    if (saved == true) _snack('Nama berhasil diperbarui.');
  }

  Future<void> _toggleReminder(bool on) async {
    if (!StudyReminder.supported) {
      _snack('Pengingat belajar hanya tersedia di aplikasi Android.');
      return;
    }
    if (on) {
      final ok = await StudyReminder.enable();
      if (!mounted) return;
      if (!ok) {
        _snack('Izin notifikasi ditolak. Aktifkan lewat Pengaturan HP agar pengingat bisa muncul.');
        return;
      }
      setState(() => _reminderOn = true);
      _snack('Pengingat aktif: setiap hari pukul 18.00 WIB.');
    } else {
      await StudyReminder.disable();
      if (!mounted) return;
      setState(() => _reminderOn = false);
      _snack('Pengingat belajar dimatikan.');
    }
  }

  void _openHistory() {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => Scaffold(
        appBar: AppBar(title: const Text('Riwayat & Pembahasan')),
        body: const PotensiPage(active: true),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final hPad = horizontalPagePadding(context);

    final name = (auth.userName ?? '').trim().isEmpty ? 'Siswa' : auth.userName!;
    final roleLabel = auth.userRole == 'admin'
        ? 'Admin'
        : auth.userRole == 'guru'
            ? 'Guru'
            : 'Siswa';
    final initial = name.substring(0, 1).toUpperCase();
    final email = auth.userEmail ?? '';

    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(hPad, 20, hPad, 40),
        child: ContentWidth(
          maxWidth: 560,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              StaggerIn(index: 0, child: _ProfileCard(name: name, email: email, role: roleLabel, initial: initial)),
              const SizedBox(height: 14),
              StaggerIn(index: 1, child: _StatsRow(data: _data, loading: _loading)),
              const SizedBox(height: 14),
              StaggerIn(
                index: 2,
                child: _LoCard(
                  data: _data,
                  loading: _loading,
                  onDetail: widget.onOpenPotensi,
                ),
              ),
              const SizedBox(height: 14),
              StaggerIn(
                index: 3,
                child: _MenuCard(rows: [
                  _MenuRow(
                    icon: Icons.person_outline_rounded,
                    title: 'Edit Profil',
                    subtitle: 'Ubah nama tampilanmu',
                    onTap: () => _editName(name),
                  ),
                  _MenuRow(
                    icon: Icons.history_rounded,
                    title: 'Riwayat Latihan & Pembahasan',
                    subtitle: 'Lihat hasil dan bahas soal',
                    onTap: _openHistory,
                  ),
                  _MenuRow(
                    icon: Icons.key_outlined,
                    title: 'Ganti Password',
                    subtitle: 'Perbarui kata sandi akunmu',
                    onTap: () => Navigator.of(context).push(ChangePasswordPage.route()),
                  ),
                  _MenuRow(
                    icon: Icons.notifications_none_rounded,
                    title: 'Pengingat Belajar',
                    subtitle: StudyReminder.supported
                        ? 'Notifikasi setiap hari pukul 18.00 WIB'
                        : 'Tersedia di aplikasi Android',
                    trailing: Switch(
                      value: _reminderOn,
                      onChanged: StudyReminder.supported ? _toggleReminder : null,
                    ),
                    showChevron: false,
                    onTap: () => _toggleReminder(!_reminderOn),
                  ),
                  _MenuRow(
                    icon: Icons.menu_book_rounded,
                    title: 'Panduan Penggunaan',
                    subtitle: 'Kenali semua fitur AdaNando',
                    onTap: () => showOnboardingGuide(context),
                  ),
                ]),
              ),
              const SizedBox(height: 16),
              StaggerIn(
                index: 4,
                child: _LogoutButton(onTap: () => confirmAndLogout(context)),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ profil
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.name, required this.email, required this.role, required this.initial});
  final String name;
  final String email;
  final String role;
  final String initial;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.border),
        boxShadow: const [BoxShadow(color: Color(0x0F1E3A8A), blurRadius: 20, offset: Offset(0, 8))],
      ),
      child: Row(
        children: [
          Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF3B82F6), Color(0xFF1D4ED8)],
              ),
            ),
            child: Text(
              initial,
              style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: Colors.white),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: AppColors.ink),
                ),
                if (email.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
                  ),
                ],
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withAlpha(24),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    role,
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primary),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ statistik 3 kolom
class _StatsRow extends StatelessWidget {
  const _StatsRow({required this.data, required this.loading});
  final _AccountData? data;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    if (loading || data == null) {
      return const Shimmer(
        child: Row(
          children: [
            Expanded(child: SkeletonBox(height: 96, radius: 18)),
            SizedBox(width: 10),
            Expanded(child: SkeletonBox(height: 96, radius: 18)),
            SizedBox(width: 10),
            Expanded(child: SkeletonBox(height: 96, radius: 18)),
          ],
        ),
      );
    }
    final d = data!;
    return Row(
      children: [
        Expanded(child: _StatTile(icon: Icons.quiz_rounded, color: AppColors.primary, value: d.total, suffix: '', label: 'Soal dikerjakan')),
        const SizedBox(width: 10),
        Expanded(child: _StatTile(icon: Icons.stacked_line_chart_rounded, color: AppColors.success, value: d.avgPct, suffix: '%', label: 'Rata-rata skor')),
        const SizedBox(width: 10),
        Expanded(child: _StatTile(icon: Icons.local_fire_department_rounded, color: const Color(0xFFF59E0B), value: d.streak, suffix: ' hari', label: 'Streak belajar')),
      ],
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({required this.icon, required this.color, required this.value, required this.suffix, required this.label});
  final IconData icon;
  final Color color;
  final int value;
  final String suffix;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(color: color.withAlpha(28), borderRadius: BorderRadius.circular(9)),
            child: Icon(icon, size: 18, color: color),
          ),
          const SizedBox(height: 10),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: RollingNumber(
              value: value,
              suffix: suffix,
              style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: AppColors.ink),
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
          ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ capaian belajar (LO)
class _LoCard extends StatelessWidget {
  const _LoCard({required this.data, required this.loading, required this.onDetail});
  final _AccountData? data;
  final bool loading;
  final VoidCallback? onDetail;

  @override
  Widget build(BuildContext context) {
    final d = data;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.border),
      ),
      child: loading || d == null
          ? const Shimmer(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SkeletonBox(width: 150, height: 16),
                  SizedBox(height: 14),
                  SkeletonBox(height: 10),
                  SizedBox(height: 18),
                  SkeletonBox(height: 14),
                  SizedBox(height: 10),
                  SkeletonBox(height: 14),
                ],
              ),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Capaian Belajar (LO)',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.ink),
                      ),
                    ),
                    RollingNumber(
                      value: d.loPct,
                      suffix: '% Tercapai',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: AppColors.primary),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TweenAnimationBuilder<double>(
                  tween: Tween<double>(begin: 0, end: (d.loPct / 100).clamp(0.0, 1.0).toDouble()),
                  duration: const Duration(milliseconds: 1100),
                  curve: Curves.easeOutCubic,
                  builder: (context, v, _) => ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(
                      value: v,
                      minHeight: 10,
                      backgroundColor: AppColors.primary.withAlpha(26),
                      color: AppColors.primary,
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                if (d.items.isEmpty)
                  const Text(
                    'Mulai latihan soal untuk melihat capaian belajarmu di sini.',
                    style: TextStyle(fontSize: 13, color: AppColors.muted),
                  ),
                for (var i = 0; i < d.items.length; i++) ...[
                  if (i > 0) const SizedBox(height: 12),
                  _LoRow(item: d.items[i]),
                ],
                if (onDetail != null) ...[
                  const SizedBox(height: 10),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: onDetail,
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        minimumSize: const Size(0, 32),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      child: const Text(
                        'Lihat Detail di Potensi →',
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}

class _LoRow extends StatelessWidget {
  const _LoRow({required this.item});
  final _LoItem item;

  @override
  Widget build(BuildContext context) {
    final IconData icon;
    final Color color;
    final String status;
    if (item.done) {
      icon = Icons.check_circle_rounded;
      color = AppColors.success;
      status = 'Tuntas';
    } else if (item.started) {
      icon = Icons.track_changes_rounded;
      color = AppColors.primary;
      status = 'Sedang Dipelajari';
    } else {
      icon = Icons.radio_button_unchecked_rounded;
      color = AppColors.muted;
      status = 'Belum Dimulai';
    }
    return Row(
      children: [
        Icon(icon, color: color, size: 22),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                item.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.ink),
              ),
              const SizedBox(height: 1),
              Text(item.detail, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            ],
          ),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
          decoration: BoxDecoration(color: color.withAlpha(24), borderRadius: BorderRadius.circular(20)),
          child: Text(status, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: color)),
        ),
      ],
    );
  }
}

// ------------------------------------------------------------------ menu pengaturan
class _MenuRow {
  const _MenuRow({required this.icon, required this.title, required this.subtitle, required this.onTap, this.trailing, this.showChevron = true});
  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final bool showChevron;
  final VoidCallback onTap;
}

class _MenuCard extends StatelessWidget {
  const _MenuCard({required this.rows});
  final List<_MenuRow> rows;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 66, color: AppColors.border),
            InkWell(
              onTap: rows[i].onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                child: Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: AppColors.primary.withAlpha(22),
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: Icon(rows[i].icon, color: AppColors.primary, size: 21),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            rows[i].title,
                            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.ink),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            rows[i].subtitle,
                            style: const TextStyle(fontSize: 12, color: AppColors.muted),
                          ),
                        ],
                      ),
                    ),
                    if (rows[i].trailing != null) rows[i].trailing!,
                    if (rows[i].showChevron) ...[const SizedBox(width: 6), const Icon(Icons.chevron_right_rounded, color: AppColors.muted)],
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ keluar
class _LogoutButton extends StatelessWidget {
  const _LogoutButton({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressScale(
      child: Material(
        color: AppColors.dangerSoft,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            height: 54,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.danger.withAlpha(90)),
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.logout_rounded, color: AppColors.danger, size: 20),
                SizedBox(width: 10),
                Text('Keluar', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppColors.danger)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ edit nama
class _EditNameSheet extends StatefulWidget {
  const _EditNameSheet({required this.initial});
  final String initial;

  @override
  State<_EditNameSheet> createState() => _EditNameSheetState();
}

class _EditNameSheetState extends State<_EditNameSheet> {
  late final TextEditingController _c = TextEditingController(text: widget.initial == 'Siswa' ? '' : widget.initial);
  String? _error;

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _c.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (name.length < 2) {
      setState(() => _error = 'Nama minimal 2 karakter.');
      return;
    }
    final auth = context.read<AuthProvider>();
    final ok = await auth.updateName(name);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => _error = auth.errorMessage ?? 'Gagal menyimpan nama.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final loading = context.watch<AuthProvider>().isLoading;
    return Padding(
      padding: EdgeInsets.fromLTRB(22, 4, 22, 22 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('Edit Profil', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: AppColors.ink)),
          const SizedBox(height: 4),
          const Text('Nama ini tampil di aplikasi dan pada tanda air saat ujian.', style: TextStyle(fontSize: 12.5, color: AppColors.muted)),
          const SizedBox(height: 16),
          TextField(
            controller: _c,
            autofocus: true,
            maxLength: 60,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _save(),
            decoration: InputDecoration(
              labelText: 'Nama lengkap',
              prefixIcon: const Icon(Icons.person_outline_rounded),
              errorText: _error,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
            ),
          ),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: loading ? null : _save,
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, 52),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            ),
            child: loading
                ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                : const Text('Simpan', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }
}
