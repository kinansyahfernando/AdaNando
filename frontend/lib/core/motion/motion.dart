import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' show FontFeature, ImageFilter, PointerDeviceKind;

import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

import '../theme/app_theme.dart';

/// Pustaka gerak AdaNando (tanpa paket tambahan): spring, stagger, angka berputar,
/// skeleton, liquid glass, transisi tab, dan scroll halus ala Lenis.

// ---------------------------------------------------------------- spring
class Springs {
  static const gentle = SpringDescription(mass: 1, stiffness: 170, damping: 22);
  static const bouncy = SpringDescription(mass: 1, stiffness: 300, damping: 17);
  static const snappy = SpringDescription(mass: 1, stiffness: 420, damping: 30);
}

// ---------------------------------------------------------------- stagger
/// Muncul berurutan (fade + naik + sedikit membesar) dengan gerak pegas.
/// Beri [index] berbeda pada tiap item daftar agar munculnya bergantian.
class StaggerIn extends StatefulWidget {
  const StaggerIn({
    super.key,
    required this.child,
    this.index = 0,
    this.step = const Duration(milliseconds: 70),
    this.offset = 26,
  });

  final Widget child;
  final int index;
  final Duration step;
  final double offset;

  @override
  State<StaggerIn> createState() => _StaggerInState();
}

class _StaggerInState extends State<StaggerIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController.unbounded(vsync: this);
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(widget.step * math.min(widget.index, 12), () {
      if (mounted) _c.animateWith(SpringSimulation(Springs.gentle, 0, 1, 0));
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      child: widget.child,
      builder: (context, child) {
        final v = _c.value;
        final o = v.clamp(0.0, 1.0).toDouble();
        return Opacity(
          opacity: o,
          child: Transform.translate(
            offset: Offset(0, (1 - v) * widget.offset),
            child: Transform.scale(scale: 0.96 + 0.04 * v, child: child),
          ),
        );
      },
    );
  }
}

// ---------------------------------------------------------------- tekan membal
/// Mengecil saat disentuh lalu membal kembali (spring). Tidak mengganggu onTap anaknya.
class PressScale extends StatefulWidget {
  const PressScale({super.key, required this.child, this.scale = 0.96});

  final Widget child;
  final double scale;

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: (_) => _set(true),
      onPointerUp: (_) => _set(false),
      onPointerCancel: (_) => _set(false),
      child: AnimatedScale(
        scale: _down ? widget.scale : 1,
        duration: Duration(milliseconds: _down ? 90 : 520),
        curve: _down ? Curves.easeOut : Curves.elasticOut,
        child: widget.child,
      ),
    );
  }
}

// ---------------------------------------------------------------- angka berputar
/// Angka bergulir seperti odometer: tiap digit berputar ke nilai barunya.
class RollingNumber extends StatelessWidget {
  const RollingNumber({
    super.key,
    required this.value,
    this.style,
    this.suffix = '',
    this.duration = const Duration(milliseconds: 950),
  });

  final int value;
  final TextStyle? style;
  final String suffix;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    final base = style ?? DefaultTextStyle.of(context).style;
    final st = base.copyWith(height: 1.0, fontFeatures: const [FontFeature.tabularFigures()]);
    final fs = st.fontSize ?? 14;
    final h = fs * 1.25;
    final digits = value.abs().toString();
    return Semantics(
      label: '$value$suffix',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          if (value < 0) Text('-', style: st),
          for (var i = 0; i < digits.length; i++)
            _RollingDigit(
              key: ValueKey<int>(digits.length - i),
              digit: int.parse(digits[i]),
              style: st,
              height: h,
              duration: duration,
            ),
          if (suffix.isNotEmpty) Text(suffix, style: st),
        ],
      ),
    );
  }
}

class _RollingDigit extends StatelessWidget {
  const _RollingDigit({
    super.key,
    required this.digit,
    required this.style,
    required this.height,
    required this.duration,
  });

  final int digit;
  final TextStyle style;
  final double height;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    final fs = style.fontSize ?? 14;
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: digit.toDouble()),
      duration: duration,
      curve: Curves.easeOutCubic,
      builder: (context, v, _) {
        return SizedBox(
          width: fs * 0.62,
          height: height,
          child: ClipRect(
            child: OverflowBox(
              alignment: Alignment.topCenter,
              minHeight: 0,
              maxHeight: height * 10,
              child: Transform.translate(
                offset: Offset(0, -v * height),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (var d = 0; d < 10; d++)
                      SizedBox(height: height, child: Center(child: Text('$d', style: style))),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

// ---------------------------------------------------------------- skeleton
class _SlideGradient extends GradientTransform {
  const _SlideGradient(this.p);
  final double p;

  @override
  Matrix4? transform(Rect bounds, {TextDirection? textDirection}) =>
      Matrix4.translationValues(bounds.width * (p * 2 - 1), 0, 0);
}

/// Kilau bergerak untuk semua [SkeletonBox] di dalamnya.
class Shimmer extends StatefulWidget {
  const Shimmer({super.key, required this.child});
  final Widget child;

  @override
  State<Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<Shimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  )..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      child: widget.child,
      builder: (context, child) => ShaderMask(
        blendMode: BlendMode.srcATop,
        shaderCallback: (bounds) => LinearGradient(
          begin: Alignment.centerLeft,
          end: Alignment.centerRight,
          colors: const [Color(0xFFE6EAF1), Color(0xFFF7F9FC), Color(0xFFE6EAF1)],
          stops: const [0.3, 0.5, 0.7],
          transform: _SlideGradient(_c.value),
        ).createShader(bounds),
        child: child,
      ),
    );
  }
}

class SkeletonBox extends StatelessWidget {
  const SkeletonBox({super.key, this.width, this.height = 14, this.radius = 10});
  final double? width;
  final double height;
  final double radius;

  @override
  Widget build(BuildContext context) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(radius)),
      );
}

/// Kerangka daftar kartu saat data dimuat (pengganti lingkaran loading).
class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.count = 6, this.padding = const EdgeInsets.all(16)});
  final int count;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Memuat',
      child: Shimmer(
        child: SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          padding: padding,
          child: Column(
            children: [
              const Align(alignment: Alignment.centerLeft, child: SkeletonBox(width: 160, height: 20)),
              const SizedBox(height: 16),
              for (var i = 0; i < count; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: const Row(
                      children: [
                        SkeletonBox(width: 48, height: 48, radius: 12),
                        SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SkeletonBox(width: 70, height: 11),
                              SizedBox(height: 8),
                              SkeletonBox(height: 15),
                              SizedBox(height: 8),
                              SkeletonBox(width: 190, height: 12),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- liquid glass
/// Kaca cair: blur latar, gradasi tembus pandang, tepi bercahaya, dan bayangan lembut.
class LiquidGlass extends StatelessWidget {
  const LiquidGlass({
    super.key,
    required this.child,
    this.radius = 28,
    this.blur = 22,
    this.padding = EdgeInsets.zero,
  });

  final Widget child;
  final double radius;
  final double blur;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(radius);
    return Container(
      decoration: BoxDecoration(
        borderRadius: r,
        boxShadow: const [
          BoxShadow(color: Color(0x2A1E3A8A), blurRadius: 32, offset: Offset(0, 14)),
          BoxShadow(color: Color(0x14000000), blurRadius: 8, offset: Offset(0, 2)),
        ],
      ),
      child: ClipRRect(
        borderRadius: r,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
          child: Container(
            padding: padding,
            decoration: BoxDecoration(
              borderRadius: r,
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xB3FFFFFF), Color(0x73FFFFFF)],
              ),
              border: Border.all(color: const Color(0xCCFFFFFF), width: 1.2),
            ),
            foregroundDecoration: BoxDecoration(
              borderRadius: r,
              gradient: const LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x66FFFFFF), Color(0x00FFFFFF)],
                stops: [0, 0.55],
              ),
            ),
            child: child,
          ),
        ),
      ),
    );
  }
}

class GlassNavItem {
  const GlassNavItem({required this.icon, required this.selectedIcon, required this.label});
  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

/// Menu bawah liquid glass. Penanda aktif bergerak dengan pegas dan meregang
/// (morph) saat berpindah antar tombol.
class LiquidGlassNavBar extends StatefulWidget {
  const LiquidGlassNavBar({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onSelected,
  });

  final List<GlassNavItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelected;

  @override
  State<LiquidGlassNavBar> createState() => _LiquidGlassNavBarState();
}

class _LiquidGlassNavBarState extends State<LiquidGlassNavBar> with SingleTickerProviderStateMixin {
  late final AnimationController _pos = AnimationController.unbounded(
    vsync: this,
    value: widget.selectedIndex.toDouble(),
  );

  @override
  void didUpdateWidget(covariant LiquidGlassNavBar old) {
    super.didUpdateWidget(old);
    if (old.selectedIndex != widget.selectedIndex) {
      _pos.animateWith(SpringSimulation(
        Springs.bouncy,
        _pos.value,
        widget.selectedIndex.toDouble(),
        _pos.velocity,
      ));
    }
  }

  @override
  void dispose() {
    _pos.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.items.length;
    return SafeArea(
      top: false,
      minimum: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            // bola warna lembut di belakang kaca supaya efek blur terlihat
            Positioned(
              left: -24,
              bottom: -14,
              child: IgnorePointer(child: _Blob(color: AppColors.primary.withAlpha(70), size: 150)),
            ),
            Positioned(
              right: -24,
              top: -14,
              child: IgnorePointer(child: _Blob(color: const Color(0xFF8B5CF6).withAlpha(60), size: 140)),
            ),
            LiquidGlass(
              radius: 30,
              padding: const EdgeInsets.all(6),
              child: LayoutBuilder(
                builder: (context, c) {
                  final w = c.maxWidth / n;
                  return SizedBox(
                    height: 60,
                    child: Stack(
                      children: [
                        AnimatedBuilder(
                          animation: _pos,
                          builder: (context, _) {
                            final p = _pos.value;
                            final dist = math.min((p - widget.selectedIndex).abs(), 1.0);
                            final width = (w - 6) * (1 + 0.5 * dist); // meregang saat bergerak
                            final left = p * w + (w - width) / 2;
                            return Positioned(
                              left: left,
                              width: width,
                              top: 3 + 4 * dist,
                              bottom: 3 + 4 * dist,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(24),
                                  gradient: LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: [AppColors.primary.withAlpha(52), AppColors.primary.withAlpha(22)],
                                  ),
                                  border: Border.all(color: Colors.white.withAlpha(190)),
                                  boxShadow: [BoxShadow(color: AppColors.primary.withAlpha(46), blurRadius: 14)],
                                ),
                              ),
                            );
                          },
                        ),
                        Row(
                          children: [
                            for (var i = 0; i < n; i++)
                              Expanded(
                                child: _GlassNavButton(
                                  item: widget.items[i],
                                  selected: i == widget.selectedIndex,
                                  onTap: () => widget.onSelected(i),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Blob extends StatelessWidget {
  const _Blob({required this.color, required this.size});
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size * 0.6,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(colors: [color, color.withAlpha(0)]),
        ),
      );
}

class _GlassNavButton extends StatelessWidget {
  const _GlassNavButton({required this.item, required this.selected, required this.onTap});
  final GlassNavItem item;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppColors.primary : AppColors.muted;
    return Semantics(
      button: true,
      selected: selected,
      label: item.label,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedScale(
              scale: selected ? 1.15 : 1,
              duration: const Duration(milliseconds: 500),
              curve: Curves.elasticOut,
              child: Icon(selected ? item.selectedIcon : item.icon, color: color, size: 24),
            ),
            const SizedBox(height: 3),
            AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 220),
              style: TextStyle(
                fontSize: 11,
                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                color: color,
              ),
              child: Text(item.label, maxLines: 1, overflow: TextOverflow.fade, softWrap: false),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- transisi tab
/// Satu halaman tab: halaman aktif memudar masuk + naik, halaman lama memudar keluar (exit animation).
/// Semua tab tetap hidup di memori sehingga posisi scroll dan datanya tidak hilang.
class TabPane extends StatelessWidget {
  const TabPane({super.key, required this.active, required this.child});
  final bool active;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      ignoring: !active,
      child: AnimatedOpacity(
        opacity: active ? 1 : 0,
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOutCubic,
        child: AnimatedSlide(
          offset: active ? Offset.zero : const Offset(0, 0.018),
          duration: const Duration(milliseconds: 320),
          curve: Curves.easeOutCubic,
          child: TickerMode(enabled: active, child: child),
        ),
      ),
    );
  }
}

/// Konten yang muncul/hilang dengan ukuran berubah mulus (layout animation).
class AnimatedReveal extends StatelessWidget {
  const AnimatedReveal({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => AnimatedSize(
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeOutCubic,
        alignment: Alignment.topCenter,
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 220),
          transitionBuilder: (c, a) => FadeTransition(opacity: a, child: c),
          child: child,
        ),
      );
}

// ---------------------------------------------------------------- scroll halus (ala Lenis)
/// Scroll dengan inersia panjang dan pegas lembut di ujung daftar, sama di semua perangkat.
class SmoothScrollPhysics extends BouncingScrollPhysics {
  const SmoothScrollPhysics({super.parent});

  @override
  SmoothScrollPhysics applyTo(ScrollPhysics? ancestor) => SmoothScrollPhysics(parent: buildParent(ancestor));

  @override
  SpringDescription get spring => const SpringDescription(mass: 0.5, stiffness: 100, damping: 15);
}

class SmoothScrollBehavior extends MaterialScrollBehavior {
  const SmoothScrollBehavior();

  @override
  Set<PointerDeviceKind> get dragDevices => {
        PointerDeviceKind.touch,
        PointerDeviceKind.mouse,
        PointerDeviceKind.trackpad,
        PointerDeviceKind.stylus,
      };

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const SmoothScrollPhysics();

  @override
  Widget buildOverscrollIndicator(BuildContext context, Widget child, ScrollableDetails details) => child;
}
