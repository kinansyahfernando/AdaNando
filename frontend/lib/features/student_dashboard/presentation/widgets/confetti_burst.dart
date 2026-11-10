import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Hujan confetti singkat untuk merayakan hasil bagus. Tidak menghalangi sentuhan.
/// Letakkan di dalam Stack: `if (bagus) const Positioned.fill(child: ConfettiBurst())`.
class ConfettiBurst extends StatefulWidget {
  const ConfettiBurst({super.key, this.count = 70});

  final int count;

  @override
  State<ConfettiBurst> createState() => _ConfettiBurstState();
}

class _Piece {
  _Piece(math.Random r)
    : x = r.nextDouble(),
      drift = (r.nextDouble() - 0.5) * 0.35,
      speed = 0.55 + r.nextDouble() * 0.6,
      size = 6 + r.nextDouble() * 7,
      spin = (r.nextDouble() - 0.5) * 14,
      phase = r.nextDouble() * 0.25,
      color = _colors[r.nextInt(_colors.length)];

  final double x;
  final double drift;
  final double speed;
  final double size;
  final double spin;
  final double phase;
  final Color color;

  static const List<Color> _colors = [
    Color(0xFF2563EB), Color(0xFFF59E0B), Color(0xFF16A34A), Color(0xFFDB2777), Color(0xFF7C3AED), Color(0xFF0EA5E9),
  ];
}

class _ConfettiBurstState extends State<ConfettiBurst> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2800))..forward();
  late final List<_Piece> _pieces = () {
    final r = math.Random(7);
    return List<_Piece>.generate(widget.count, (_) => _Piece(r));
  }();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, _) => CustomPaint(painter: _ConfettiPainter(_pieces, _c.value)),
      ),
    );
  }
}

class _ConfettiPainter extends CustomPainter {
  _ConfettiPainter(this.pieces, this.t);

  final List<_Piece> pieces;
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    for (final p in pieces) {
      final local = ((t - p.phase) / (1 - p.phase)).clamp(0.0, 1.0);
      if (local <= 0) continue;
      final y = -20 + (size.height + 40) * local * p.speed;
      final x = size.width * (p.x + p.drift * local) + math.sin(local * 9 + p.x * 6) * 14;
      final opacity = local > 0.8 ? (1 - local) / 0.2 : 1.0;
      canvas.save();
      canvas.translate(x, y);
      canvas.rotate(p.spin * local);
      final paint = Paint()..color = p.color.withAlpha((opacity.clamp(0.0, 1.0) * 255).round());
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: p.size, height: p.size * 0.55), const Radius.circular(2)),
        paint,
      );
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(covariant _ConfettiPainter old) => old.t != t;
}
