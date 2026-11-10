import 'package:flutter/material.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// Teks soal dengan rumus matematika. Tulis rumus di antara tanda dolar:
/// `$\\frac{a}{b}$` (sebaris) atau `$$ ... $$` (rumus besar). Teks tanpa tanda `$`
/// ditampilkan seperti biasa. Rumus yang salah tulis ditampilkan apa adanya (tidak error).
class MathText extends StatelessWidget {
  const MathText(this.text, {super.key, this.style, this.textAlign});

  final String text;
  final TextStyle? style;
  final TextAlign? textAlign;

  static final RegExp _pattern = RegExp(r'(\$\$[^$]+\$\$|\$[^$\n]+\$)');

  @override
  Widget build(BuildContext context) {
    if (!text.contains(r'$')) {
      return Text(text, style: style, textAlign: textAlign);
    }

    final base = style ?? DefaultTextStyle.of(context).style;
    final spans = <InlineSpan>[];
    var last = 0;
    for (final m in _pattern.allMatches(text)) {
      if (m.start > last) spans.add(TextSpan(text: text.substring(last, m.start)));
      final raw = m.group(0)!;
      final block = raw.length > 4 && raw.startsWith(r'$$');
      final expr = block
          ? raw.substring(2, raw.length - 2)
          : raw.substring(1, raw.length - 1);
      spans.add(
        WidgetSpan(
          alignment: PlaceholderAlignment.middle,
          child: Math.tex(
            expr.trim(),
            textStyle: base,
            mathStyle: block ? MathStyle.display : MathStyle.text,
            onErrorFallback: (error) => Text(raw, style: base),
          ),
        ),
      );
      last = m.end;
    }
    if (last < text.length) spans.add(TextSpan(text: text.substring(last)));

    return Text.rich(
      TextSpan(style: base, children: spans),
      textAlign: textAlign,
    );
  }
}
