import 'package:flutter/material.dart';

import '../../../../core/motion/motion.dart';

/// Angka yang menghitung naik dari 0 sampai [value] (untuk skor / poin).
class AnimatedNumber extends StatelessWidget {
  const AnimatedNumber({
    super.key,
    required this.value,
    this.style,
    this.suffix = '',
    this.decimals = 0,
    this.duration = const Duration(milliseconds: 1100),
  });

  final num value;
  final TextStyle? style;
  final String suffix;
  final int decimals;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    // Bilangan bulat: angka berputar seperti odometer. Desimal: hitung naik biasa.
    if (decimals == 0) {
      return RollingNumber(value: value.round(), style: style, suffix: suffix, duration: duration);
    }
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: value.toDouble()),
      duration: duration,
      curve: Curves.easeOutCubic,
      builder: (context, v, _) => Text('${v.toStringAsFixed(decimals)}$suffix', style: style),
    );
  }
}

/// Cincin progres yang terisi perlahan (untuk akurasi / skor).
class AnimatedRing extends StatelessWidget {
  const AnimatedRing({
    super.key,
    required this.value,
    required this.color,
    this.strokeWidth = 10,
    this.backgroundColor = const Color(0xFFE2E8F0),
    this.duration = const Duration(milliseconds: 1200),
  });

  final double value;
  final Color color;
  final double strokeWidth;
  final Color backgroundColor;
  final Duration duration;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: value.clamp(0.0, 1.0)),
      duration: duration,
      curve: Curves.easeOutCubic,
      builder: (context, v, _) => CircularProgressIndicator(
        value: v,
        strokeWidth: strokeWidth,
        backgroundColor: backgroundColor,
        color: color,
      ),
    );
  }
}
