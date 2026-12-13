import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../core/motion/motion.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/utils/responsive.dart';
import '../../../auth/presentation/providers/auth_provider.dart';
import '../../../onboarding/onboarding_guide.dart';
import '../../data/study_reminder.dart';
import '../../data/study_stats.dart';
import 'account_page.dart';
import 'belajar_bareng_page.dart';
import 'potensi_page.dart';
import 'student_home_page.dart';
import '../widgets/logout_dialog.dart';

/// Kerangka utama siswa: menu bawah di HP, menu samping di layar lebar.
/// Tab: Beranda (pilih subtes) · Belajar Bareng · Potensi · Akun.
class StudentDashboardPage extends StatefulWidget {
  const StudentDashboardPage({super.key});

  @override
  State<StudentDashboardPage> createState() => _StudentDashboardPageState();
}

class _StudentDashboardPageState extends State<StudentDashboardPage> {
  int _index = 0;

  @override
  void initState() {
    super.initState();
    studyDataVersion.addListener(_syncReminder);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _syncReminder();
      _maybeShowGuide();
    });
  }

  @override
  void dispose() {
    studyDataVersion.removeListener(_syncReminder);
    super.dispose();
  }

  // Jadwalkan ulang pengingat 18.00 WIB (dilewati hari ini bila sudah belajar)
  void _syncReminder() => StudyReminder.syncIfEnabled();

  // Panduan penggunaan: hanya untuk akun yang baru saja mendaftar, sekali saja
  Future<void> _maybeShowGuide() async {
    final email = context.read<AuthProvider>().userEmail;
    if (email == null || email.isEmpty) return;
    final isNew = await OnboardingStore.takePending(email);
    if (isNew && mounted) await showOnboardingGuide(context);
  }

  void _goTo(int index) => setState(() => _index = index);

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final useRail = width >= Breakpoints.compact;

    // Semua tab tetap hidup; yang aktif memudar masuk, yang lama memudar keluar (TabPane)
    final tabs = <Widget>[
      StudentHomePage(onOpenBelajarBareng: () => _goTo(1)),
      const BelajarBarengPage(),
      PotensiPage(active: _index == 2),
      AccountPage(onOpenPotensi: () => _goTo(2)),
    ];
    final pages = Stack(
      fit: StackFit.expand,
      children: [
        for (var i = 0; i < tabs.length; i++) TabPane(active: _index == i, child: tabs[i]),
      ],
    );

    if (useRail) {
      return Scaffold(
        body: Row(
          children: [
            SafeArea(
              child: NavigationRail(
                selectedIndex: _index,
                onDestinationSelected: _goTo,
                extended: width >= Breakpoints.expanded,
                labelType: width >= Breakpoints.expanded
                    ? NavigationRailLabelType.none
                    : NavigationRailLabelType.all,
                backgroundColor: AppColors.surface,
                trailing: Expanded(
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: IconButton(
                        tooltip: 'Keluar',
                        color: AppColors.danger,
                        icon: const Icon(Icons.logout_rounded),
                        onPressed: () => confirmAndLogout(context),
                      ),
                    ),
                  ),
                ),
                destinations: const [
                  NavigationRailDestination(
                    icon: Icon(Icons.home_outlined),
                    selectedIcon: Icon(Icons.home_rounded),
                    label: Text('Beranda'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(Icons.groups_outlined),
                    selectedIcon: Icon(Icons.groups),
                    label: Text('Belajar Bareng'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(Icons.insights_outlined),
                    selectedIcon: Icon(Icons.insights),
                    label: Text('Potensi'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(Icons.person_outline),
                    selectedIcon: Icon(Icons.person),
                    label: Text('Akun'),
                  ),
                ],
              ),
            ),
            const VerticalDivider(width: 1, color: AppColors.border),
            Expanded(child: pages),
          ],
        ),
      );
    }

    return Scaffold(
      body: pages,
      bottomNavigationBar: LiquidGlassNavBar(
        selectedIndex: _index,
        onSelected: _goTo,
        items: const [
          GlassNavItem(icon: Icons.home_outlined, selectedIcon: Icons.home_rounded, label: 'Beranda'),
          GlassNavItem(icon: Icons.groups_outlined, selectedIcon: Icons.groups, label: 'Bareng'),
          GlassNavItem(icon: Icons.insights_outlined, selectedIcon: Icons.insights, label: 'Potensi'),
          GlassNavItem(icon: Icons.person_outline, selectedIcon: Icons.person, label: 'Akun'),
        ],
      ),
    );
  }
}
