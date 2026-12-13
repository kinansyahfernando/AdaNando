import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/motion/motion.dart';
import '../../core/theme/app_theme.dart';

/// Menandai akun yang BARU mendaftar agar panduan tampil sekali saat pertama masuk.
class OnboardingStore {
  OnboardingStore._();
  static const _key = 'pending_onboarding_email';

  static Future<void> markPending(String email) async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_key, email.trim().toLowerCase());
  }

  /// True (sekali saja) bila akun ini baru mendaftar; penanda langsung dihapus.
  static Future<bool> takePending(String email) async {
    final p = await SharedPreferences.getInstance();
    final saved = p.getString(_key);
    if (saved == null || saved != email.trim().toLowerCase()) return false;
    await p.remove(_key);
    return true;
  }
}

class _Step {
  const _Step(this.icon, this.color, this.title, this.body, this.tips);
  final IconData icon;
  final Color color;
  final String title;
  final String body;
  final List<String> tips;
}

const _steps = <_Step>[
  _Step(
    Icons.waving_hand_rounded,
    Color(0xFF2563EB),
    'Selamat datang di AdaNando!',
    'Teman belajarmu untuk persiapan UTBK. Yuk kenalan dulu dengan fitur-fiturnya, cuma sebentar.',
    ['Latihan soal per subtes', 'Try out dengan waktu & nilai', 'Belajar bareng teman'],
  ),
  _Step(
    Icons.quiz_rounded,
    Color(0xFF0EA5E9),
    'Latihan per subtes',
    'Di Beranda, pilih salah satu dari 7 subtes UTBK lalu mulai mengerjakan soal kapan saja.',
    ['Setiap soal ada pembahasannya', 'Pilih "Campuran" untuk soal acak semua subtes'],
  ),
  _Step(
    Icons.timer_rounded,
    Color(0xFFF59E0B),
    'Try out & ujian',
    'Rasakan suasana ujian sungguhan: soal berurutan, waktu berjalan, dan nilai muncul di akhir.',
    ['Ujian dari gurumu muncul di banner Beranda', 'Jangan tutup aplikasi saat ujian berlangsung'],
  ),
  _Step(
    Icons.groups_rounded,
    Color(0xFF7C3AED),
    'Belajar bareng',
    'Buat atau masuk ke ruang belajar bersama temanmu dan kerjakan soal secara bersamaan.',
    ['Bagikan kode ruangan ke teman', 'Lihat siapa yang paling cepat dan tepat'],
  ),
  _Step(
    Icons.insights_rounded,
    Color(0xFF16A34A),
    'Pantau potensimu',
    'Tab Potensi menampilkan grafik naik-turun nilaimu per subtes supaya tahu mana yang perlu diperkuat.',
    ['Akurasi dan poin tiap sesi tersimpan', 'Riwayat bisa dibahas ulang kapan saja'],
  ),
  _Step(
    Icons.local_fire_department_rounded,
    Color(0xFFEA580C),
    'Jaga streak belajarmu',
    'Belajar setiap hari untuk menyalakan streak dan mengumpulkan lencana. Di menu Akun kamu bisa mengaktifkan pengingat harian.',
    ['Target harian 20 soal', 'Pengingat jam 18.00 WIB di aplikasi Android'],
  ),
];

/// Panduan penggunaan: kartu melayang dengan gerak pegas, tinggal tekan "Oke".
Future<void> showOnboardingGuide(BuildContext context) {
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: false,
    barrierLabel: 'Panduan penggunaan',
    barrierColor: const Color(0x99000000),
    transitionDuration: const Duration(milliseconds: 520),
    pageBuilder: (_, __, ___) => const _GuideDialog(),
    transitionBuilder: (context, anim, _, child) {
      final spring = CurvedAnimation(parent: anim, curve: Curves.easeOutBack, reverseCurve: Curves.easeInCubic);
      return FadeTransition(
        opacity: CurvedAnimation(parent: anim, curve: Curves.easeOut),
        child: ScaleTransition(scale: Tween<double>(begin: 0.86, end: 1).animate(spring), child: child),
      );
    },
  );
}

class _GuideDialog extends StatefulWidget {
  const _GuideDialog();

  @override
  State<_GuideDialog> createState() => _GuideDialogState();
}

class _GuideDialogState extends State<_GuideDialog> {
  final _controller = PageController();
  int _page = 0;
  bool get _last => _page == _steps.length - 1;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _next() {
    if (_last) {
      Navigator.of(context).pop();
      return;
    }
    _controller.nextPage(duration: const Duration(milliseconds: 520), curve: Curves.easeOutCubic);
  }

  void _back() {
    _controller.previousPage(duration: const Duration(milliseconds: 420), curve: Curves.easeOutCubic);
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(22),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Material(
              color: AppColors.surface,
              elevation: 12,
              shadowColor: const Color(0x331E3A8A),
              borderRadius: BorderRadius.circular(30),
              clipBehavior: Clip.antiAlias,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 14, 10, 0),
                    child: Row(
                      children: [
                        Text(
                          'Langkah ${_page + 1} dari ${_steps.length}',
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.muted),
                        ),
                        const Spacer(),
                        AnimatedOpacity(
                          opacity: _last ? 0 : 1,
                          duration: const Duration(milliseconds: 200),
                          child: TextButton(
                            onPressed: _last ? null : () => Navigator.of(context).pop(),
                            child: const Text('Lewati'),
                          ),
                        ),
                      ],
                    ),
                  ),
                  SizedBox(
                    height: 330,
                    child: PageView.builder(
                      controller: _controller,
                      itemCount: _steps.length,
                      physics: const SmoothScrollPhysics(),
                      onPageChanged: (i) => setState(() => _page = i),
                      itemBuilder: (_, i) => _StepView(step: _steps[i]),
                    ),
                  ),
                  _Dots(count: _steps.length, index: _page),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
                    child: Row(
                      children: [
                        AnimatedSize(
                          duration: const Duration(milliseconds: 320),
                          curve: Curves.easeOutCubic,
                          child: _page == 0
                              ? const SizedBox.shrink()
                              : Padding(
                                  padding: const EdgeInsets.only(right: 10),
                                  child: OutlinedButton(
                                    onPressed: _back,
                                    style: OutlinedButton.styleFrom(
                                      minimumSize: const Size(0, 52),
                                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                                    ),
                                    child: const Text('Kembali'),
                                  ),
                                ),
                        ),
                        Expanded(
                          child: PressScale(
                            child: FilledButton(
                              onPressed: _next,
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(0, 52),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                              ),
                              child: AnimatedSwitcher(
                                duration: const Duration(milliseconds: 240),
                                transitionBuilder: (c, a) => FadeTransition(
                                  opacity: a,
                                  child: SlideTransition(
                                    position: Tween<Offset>(begin: const Offset(0, 0.4), end: Offset.zero).animate(a),
                                    child: c,
                                  ),
                                ),
                                child: Text(
                                  _last ? 'Mulai Belajar 🚀' : 'Oke',
                                  key: ValueKey<bool>(_last),
                                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Dots extends StatelessWidget {
  const _Dots({required this.count, required this.index});
  final int count;
  final int index;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 0; i < count; i++)
          AnimatedContainer(
            duration: const Duration(milliseconds: 520),
            curve: Curves.elasticOut,
            margin: const EdgeInsets.symmetric(horizontal: 3),
            width: i == index ? 26 : 8,
            height: 8,
            decoration: BoxDecoration(
              color: i == index ? AppColors.primary : AppColors.border,
              borderRadius: BorderRadius.circular(8),
            ),
          ),
      ],
    );
  }
}

class _StepView extends StatelessWidget {
  const _StepView({required this.step});
  final _Step step;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(26, 6, 26, 0),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          TweenAnimationBuilder<double>(
            tween: Tween<double>(begin: 0, end: 1),
            duration: const Duration(milliseconds: 900),
            curve: Curves.elasticOut,
            builder: (context, v, child) => Transform.scale(scale: v.clamp(0.0, 1.4).toDouble(), child: child),
            child: Container(
              width: 88,
              height: 88,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [step.color.withAlpha(235), step.color],
                ),
                boxShadow: [BoxShadow(color: step.color.withAlpha(90), blurRadius: 24, offset: const Offset(0, 10))],
              ),
              child: Icon(step.icon, color: Colors.white, size: 42),
            ),
          ),
          const SizedBox(height: 20),
          StaggerIn(
            index: 1,
            child: Text(
              step.title,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: AppColors.ink, height: 1.2),
            ),
          ),
          const SizedBox(height: 10),
          StaggerIn(
            index: 2,
            child: Text(
              step.body,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 14, height: 1.45, color: AppColors.muted),
            ),
          ),
          const SizedBox(height: 14),
          for (var i = 0; i < step.tips.length; i++)
            StaggerIn(
              index: 3 + i,
              child: Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.check_circle_rounded, size: 17, color: step.color),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        step.tips[i],
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.ink),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
