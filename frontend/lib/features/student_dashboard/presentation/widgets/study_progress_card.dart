import 'package:flutter/material.dart';

import '../../../../core/theme/app_theme.dart';
import '../../data/models/result_entry.dart';
import '../../data/results_repository.dart';
import '../../data/study_stats.dart';

/// Rentetan hari belajar, target harian, dan lencana. Tampil di beranda siswa.
class StudyProgressCard extends StatefulWidget {
  const StudyProgressCard({super.key});

  @override
  State<StudyProgressCard> createState() => _StudyProgressCardState();
}

class _StudyProgressCardState extends State<StudyProgressCard> {
  final _repo = ResultsRepository();
  StudyStats? _stats;

  @override
  void initState() {
    super.initState();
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
      await _repo.flushPending(); // kirim hasil latihan yang tertunda saat offline
      final List<ResultEntry> history = await _repo.history();
      if (!mounted) return;
      setState(() => _stats = StudyStats.compute(history));
    } catch (_) {
      // Offline / gagal: kartu tidak ditampilkan (bukan masalah besar).
    }
  }

  void _showBadge(StudyBadge b) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        icon: Icon(b.icon, size: 44, color: b.unlocked ? const Color(0xFFF59E0B) : AppColors.muted),
        title: Text(b.title),
        content: Text(b.unlocked ? '${b.description}\n\nLencana ini sudah kamu dapatkan 🎉' : '${b.description}\n\nBelum terbuka. Terus belajar!'),
        actions: [TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Tutup'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = _stats;
    if (s == null) return const SizedBox.shrink();

    final String message;
    if (s.todayDone) {
      message = 'Target hari ini tercapai. Hebat! 🎉';
    } else if (!s.studiedToday && s.streak > 0) {
      message = 'Belajar hari ini untuk menjaga rentetanmu! 🔥';
    } else if (s.studiedToday) {
      message = 'Kerjakan ${s.remainingToday} soal lagi untuk mencapai target.';
    } else {
      message = 'Mulai belajar hari ini, ${StudyStats.dailyTarget} soal saja cukup.';
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border),
        boxShadow: [BoxShadow(color: Colors.black.withAlpha(10), blurRadius: 14, offset: const Offset(0, 6))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  color: (s.streak > 0 ? const Color(0xFFF97316) : AppColors.muted).withAlpha(30),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(
                  Icons.local_fire_department_rounded,
                  color: s.streak > 0 ? const Color(0xFFF97316) : AppColors.muted,
                  size: 28,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.streak > 0 ? '${s.streak} hari beruntun' : 'Belum ada rentetan',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: AppColors.ink),
                    ),
                    const SizedBox(height: 2),
                    Text(message, style: const TextStyle(color: AppColors.muted, fontSize: 13, height: 1.3)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Text(
                'Target hari ini',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: AppColors.ink),
              ),
              const Spacer(),
              Text(
                '${s.todayQuestions.clamp(0, 9999)} / ${StudyStats.dailyTarget} soal',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: AppColors.muted),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: TweenAnimationBuilder<double>(
              tween: Tween<double>(begin: 0, end: s.todayProgress),
              duration: const Duration(milliseconds: 900),
              curve: Curves.easeOutCubic,
              builder: (context, v, _) => LinearProgressIndicator(
                value: v,
                minHeight: 10,
                backgroundColor: AppColors.border,
                color: s.todayDone ? AppColors.success : AppColors.primary,
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              const Text('Lencana', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: AppColors.ink)),
              const Spacer(),
              Text('${s.unlockedCount} / ${s.badges.length}', style: const TextStyle(fontSize: 13, color: AppColors.muted)),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final b in s.badges)
                Tooltip(
                  message: b.title,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => _showBadge(b),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 300),
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: b.unlocked ? const Color(0xFFFEF3C7) : AppColors.background,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: b.unlocked ? const Color(0xFFF59E0B) : AppColors.border),
                      ),
                      child: Icon(b.icon, color: b.unlocked ? const Color(0xFFD97706) : AppColors.muted.withAlpha(120), size: 24),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
