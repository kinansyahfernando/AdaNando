import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../core/security/exam_guard.dart';
import '../../../../core/motion/motion.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/utils/responsive.dart';
import '../../../../core/utils/secure_screen.dart';
import '../../../auth/presentation/providers/auth_provider.dart';
import '../../data/models/tryout.dart';
import '../../data/room_repository.dart' show ApiException;
import '../../data/tryout_repository.dart';
import '../../data/tryout_session.dart';
import 'tryout_result_page.dart';
import 'tryout_section_page.dart';
import '../widgets/fade_slide_in.dart';

/// Mode tampilan daftar ujian: semua (dipisah 2 bagian), hanya Try Out Mandiri,
/// atau hanya Try Out AdaNando (ujian yang dibuat oleh admin/guru).
enum ExamListMode { all, tryout, adanando }

/// Daftar ujian siswa: Try Out Mandiri UTBK (bawaan) dan Try Out AdaNando
/// (ujian yang dibuat oleh admin / guru).
class TryoutStartPage extends StatefulWidget {
  const TryoutStartPage({super.key, this.mode = ExamListMode.all});

  final ExamListMode mode;

  static Route<void> route({ExamListMode mode = ExamListMode.all}) {
    return MaterialPageRoute<void>(builder: (_) => TryoutStartPage(mode: mode));
  }

  @override
  State<TryoutStartPage> createState() => _TryoutStartPageState();
}

class _TryoutStartPageState extends State<TryoutStartPage> {
  final _repo = TryoutRepository();
  List<ExamSummary>? _exams;
  String? _error;
  int? _busyId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  String _readable(Object e) {
    if (e is ApiException) return e.message;
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['message'] != null) {
        return data['message'].toString();
      }
      return 'Tidak bisa terhubung ke server. Periksa koneksi internet / Wi-Fi sekolah.';
    }
    return e.toString().replaceFirst('Exception: ', '');
  }

  Future<void> _load() async {
    try {
      final list = await _repo.listExams();
      if (!mounted) return;
      setState(() {
        _exams = list;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = _readable(e));
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<String?> _askToken() {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        icon: const Icon(Icons.vpn_key_outlined, color: AppColors.primary),
        title: const Text('Token Ujian'),
        content: TextField(
          controller: controller,
          autofocus: true,
          textCapitalization: TextCapitalization.characters,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w800,
            letterSpacing: 4,
          ),
          decoration: InputDecoration(
            hintText: 'TOKEN',
            helperText: 'Minta token ke pengawas / guru',
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
          ),
          onSubmitted: (v) => Navigator.of(dialogContext).pop(v.trim()),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.of(dialogContext).pop(controller.text.trim()),
            child: const Text('Lanjut'),
          ),
        ],
      ),
    );
  }

  Future<bool> _confirmRules(ExamSummary exam) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text(
          exam.title,
          style: const TextStyle(fontWeight: FontWeight.w800),
        ),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: const SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _Rule(
                  icon: Icons.timer_outlined,
                  text:
                      'Bagian dikerjakan berurutan dan tidak bisa kembali. Waktu dihitung oleh server.',
                ),
                SizedBox(height: 12),
                _Rule(
                  icon: Icons.fullscreen_rounded,
                  text:
                      'Tetap di layar ujian sampai selesai. Berpindah tab atau aplikasi, atau keluar dari layar penuh, akan langsung mengakhiri dan mengumpulkan ujianmu.',
                ),
                SizedBox(height: 12),
                _Rule(
                  icon: Icons.cloud_done_outlined,
                  text:
                      'Jawabanmu tersimpan otomatis. Namamu tampil sebagai tanda air.',
                ),
              ],
            ),
          ),
        ),
        actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Mulai Ujian'),
          ),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _start(ExamSummary exam) async {
    if (_busyId != null) return;

    final resuming = exam.isRunning;
    String? token;
    if (!resuming) {
      if (exam.requiresToken) {
        token = await _askToken();
        if (token == null || token.isEmpty || !mounted) return;
      }
      if (!await _confirmRules(exam) || !mounted) return;
    }

    // Layar penuh hanya boleh diminta tepat setelah tap pengguna.
    ExamGuard.requestFullscreen();
    setState(() => _busyId = exam.id);

    final session = TryoutSession();
    try {
      if (resuming) {
        await session.resume(exam.runningAttemptId!);
      } else {
        await session.begin(exam.id, token: token);
      }
    } catch (e) {
      ExamGuard.exitFullscreen();
      if (!mounted) return;
      setState(() => _busyId = null);
      _toast(_readable(e));
      return;
    }

    await SecureScreen.enable(); // blokir screenshot (Android)
    SecureScreen.pinApp(); // kunci aplikasi (Android): Home / Recent tidak bisa dipakai
    if (!mounted) return;
    setState(() => _busyId = null);
    await Navigator.of(context).push(TryoutSectionPage.routeFor(session));
    if (mounted) _load();
  }

  Future<void> _openResult(ExamSummary exam) async {
    final id = exam.lastAttemptId;
    if (id == null) return;
    setState(() => _busyId = exam.id);
    final session = TryoutSession();
    try {
      await session.resume(id);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busyId = null);
      _toast(_readable(e));
      return;
    }
    if (!mounted) return;
    setState(() => _busyId = null);
    await Navigator.of(context).push(TryoutResultPage.route(session));
    if (mounted) _load();
  }

  @override
  Widget build(BuildContext context) {
    final hPad = horizontalPagePadding(context);
    final auth = context.watch<AuthProvider>();

    Widget body;
    if (_error != null && _exams == null) {
      body = Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off, size: 56, color: AppColors.muted),
              const SizedBox(height: 12),
              Text(_error!, textAlign: TextAlign.center),
              const SizedBox(height: 16),
              FilledButton(onPressed: _load, child: const Text('Coba Lagi')),
            ],
          ),
        ),
      );
    } else if (_exams == null) {
      body = const SkeletonList();
    } else {
      final all = _exams!;
      final tryouts = all.where((e) => e.isTryout).toList();
      final adanandos = all.where((e) => !e.isTryout).toList();
      final visible = switch (widget.mode) {
        ExamListMode.tryout => tryouts,
        ExamListMode.adanando => adanandos,
        ExamListMode.all => all,
      };
      final running = visible.where((e) => e.isRunning).length;
      final open = visible.where((e) => e.canStart || e.isRunning).length;

      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(hPad, 16, hPad, 28),
          children: [
            ContentWidth(
              maxWidth: 1000,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _Hero(
                    name: auth.userName ?? '',
                    open: open,
                    running: running,
                    mode: widget.mode,
                  ),
                  const SizedBox(height: 18),
                  if (visible.isEmpty)
                    _Empty(mode: widget.mode)
                  else if (widget.mode == ExamListMode.all) ...[
                    if (tryouts.isNotEmpty) ...[
                      const _SectionTitle(
                        title: 'Try Out Mandiri',
                        subtitle: 'Simulasi UTBK 7 subtes yang bisa diulang kapan saja.',
                      ),
                      const SizedBox(height: 12),
                      _examGrid(tryouts),
                      const SizedBox(height: 24),
                    ],
                    const _SectionTitle(
                      title: 'Try Out AdaNando',
                      subtitle: 'Ujian dan try out yang dibuat oleh admin & guru.',
                    ),
                    const SizedBox(height: 12),
                    if (adanandos.isEmpty)
                      const _Empty(mode: ExamListMode.adanando)
                    else
                      _examGrid(adanandos),
                  ] else
                    _examGrid(visible),
                ],
              ),
            ),
          ],
        ),
      );
    }

    final pageTitle = switch (widget.mode) {
      ExamListMode.tryout => 'Try Out Mandiri',
      ExamListMode.adanando => 'Try Out AdaNando',
      ExamListMode.all => 'Ujian & Try Out',
    };

    return Scaffold(
      appBar: AppBar(
        title: Text(
          pageTitle,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
        ),
      ),
      body: SafeArea(child: body),
    );
  }

  Widget _examGrid(List<ExamSummary> list) {
    return LayoutBuilder(
      builder: (context, c) {
        final cols = c.maxWidth >= 760 ? 2 : 1;
        const gap = 14.0;
        final w = (c.maxWidth - gap * (cols - 1)) / cols;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (var i = 0; i < list.length; i++)
              SizedBox(
                width: w,
                child: FadeSlideIn(
                  delay: Duration(milliseconds: 70 * i),
                  child: _ExamCard(
                    exam: list[i],
                    busy: _busyId == list[i].id,
                    onStart: () => _start(list[i]),
                    onResult: () => _openResult(list[i]),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          subtitle,
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
      ],
    );
  }
}

String _fmtDate(int? ms) {
  if (ms == null) return '-';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
}

class _Hero extends StatelessWidget {
  const _Hero({
    required this.name,
    required this.open,
    required this.running,
    required this.mode,
  });

  final String name;
  final int open;
  final int running;
  final ExamListMode mode;

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= Breakpoints.compact;
    final first = name.trim().isEmpty ? 'Pejuang' : name.trim().split(' ').first;

    return Container(
      padding: EdgeInsets.all(wide ? 26 : 18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF7C3AED), Color(0xFF2563EB)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF2563EB).withAlpha(50),
            blurRadius: 20,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Semangat, $first! 🔥',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: wide ? 26 : 20,
                    fontWeight: FontWeight.w800,
                    height: 1.2,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Kerjakan dengan tenang dan jujur. Soal dan pilihan jawaban diacak berbeda untuk tiap peserta.',
                  style: TextStyle(color: Colors.white70, height: 1.4),
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _Pill(
                      icon: Icons.assignment_outlined,
                      label: '$open ujian tersedia',
                    ),
                    if (running > 0)
                      _Pill(
                        icon: Icons.play_circle_outline,
                        label: '$running sedang berjalan',
                      ),
                  ],
                ),
              ],
            ),
          ),
          if (wide) ...[
            const SizedBox(width: 16),
            const Icon(Icons.emoji_events_rounded, size: 84, color: Colors.white24),
          ],
        ],
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withAlpha(40),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: Colors.white),
          const SizedBox(width: 6),
          Text(
            label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({this.mode = ExamListMode.all});

  final ExamListMode mode;

  @override
  Widget build(BuildContext context) {
    final title = mode == ExamListMode.adanando
        ? 'Belum ada ujian Try Out AdaNando'
        : 'Belum ada ujian yang tersedia';
    final sub = mode == ExamListMode.adanando
        ? 'Ujian yang dibuat admin atau guru akan muncul di sini.'
        : 'Hubungi gurumu bila seharusnya ada.';
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        children: [
          const Icon(Icons.inbox_outlined, size: 48, color: AppColors.muted),
          const SizedBox(height: 10),
          Text(
            title,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(
            sub,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted),
          ),
        ],
      ),
    );
  }
}

class _ExamCard extends StatelessWidget {
  const _ExamCard({
    required this.exam,
    required this.busy,
    required this.onStart,
    required this.onResult,
  });

  final ExamSummary exam;
  final bool busy;
  final VoidCallback onStart;
  final VoidCallback onResult;

  @override
  Widget build(BuildContext context) {
    final color = exam.isTryout ? AppColors.bareng : AppColors.primary;
    final minutes = (exam.totalSeconds / 60).round();

    String? statusText;
    Color statusColor = AppColors.muted;
    IconData statusIcon = Icons.info_outline;
    if (exam.isRunning) {
      statusText = 'Sedang berjalan, lanjutkan';
      statusColor = AppColors.success;
      statusIcon = Icons.play_circle_outline;
    } else if (exam.phase == 'upcoming') {
      statusText = 'Dimulai ${_fmtDate(exam.startAt)}';
      statusColor = AppColors.penalaran;
      statusIcon = Icons.schedule;
    } else if (exam.phase == 'ended') {
      statusText = 'Sudah berakhir';
      statusIcon = Icons.event_busy_outlined;
    } else if (exam.lastStatus == 'finished') {
      statusText = 'Sudah pernah dikerjakan';
      statusColor = AppColors.success;
      statusIcon = Icons.check_circle_outline;
    }

    final hasResult = exam.lastAttemptId != null && !exam.isRunning;
    final canStart = exam.isRunning || exam.canStart;

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withAlpha(10),
            blurRadius: 14,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(width: 6, color: color),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: color.withAlpha(28),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            exam.isTryout
                                ? Icons.emoji_events_outlined
                                : Icons.assignment_outlined,
                            color: color,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            exam.title,
                            style: const TextStyle(
                              fontSize: 16.5,
                              fontWeight: FontWeight.w800,
                              color: AppColors.ink,
                              height: 1.25,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if ((exam.description ?? '').isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        exam.description!,
                        style: const TextStyle(
                          color: AppColors.muted,
                          fontSize: 13.5,
                          height: 1.35,
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        _Chip(Icons.quiz_outlined, '${exam.totalQuestions} soal'),
                        _Chip(Icons.timer_outlined, '$minutes menit'),
                        _Chip(Icons.layers_outlined, '${exam.sections} bagian'),
                        if (exam.requiresToken)
                          const _Chip(Icons.vpn_key_outlined, 'Pakai token'),
                        if (exam.endAt != null)
                          _Chip(Icons.event_outlined, 'Tutup ${_fmtDate(exam.endAt)}'),
                      ],
                    ),
                    if (exam.sectionList.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      for (final (i, line) in exam.sectionList.indexed)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Text(
                            '${i + 1}. $line',
                            style: const TextStyle(
                              color: AppColors.ink,
                              fontSize: 13,
                              height: 1.35,
                            ),
                          ),
                        ),
                    ],
                    if (statusText != null) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Icon(statusIcon, size: 16, color: statusColor),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              statusText,
                              style: TextStyle(
                                color: statusColor,
                                fontWeight: FontWeight.w700,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        if (canStart)
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: busy ? null : onStart,
                              icon: busy
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : Icon(
                                      exam.isRunning
                                          ? Icons.play_circle_outline
                                          : Icons.play_arrow_rounded,
                                    ),
                              label: Text(exam.isRunning
                                  ? 'Lanjutkan'
                                  : (hasResult ? 'Kerjakan Ulang' : 'Mulai')),
                              style: FilledButton.styleFrom(
                                backgroundColor: color,
                                minimumSize: const Size(0, 46),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                            ),
                          ),
                        if (hasResult) ...[
                          if (canStart) const SizedBox(width: 8),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: busy ? null : onResult,
                              icon: const Icon(Icons.bar_chart_rounded),
                              label: const Text('Lihat Hasil'),
                              style: OutlinedButton.styleFrom(
                                minimumSize: const Size(0, 46),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.icon, this.label);

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: AppColors.muted),
          const SizedBox(width: 5),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
        ],
      ),
    );
  }
}

class _Rule extends StatelessWidget {
  const _Rule({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: AppColors.primary.withAlpha(24),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 19, color: AppColors.primary),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(text, style: const TextStyle(fontSize: 13.5, height: 1.4)),
          ),
        ),
      ],
    );
  }
}
