/// Satu hasil latihan subtes, try out, ujian, atau mabar (untuk halaman Potensi).
class ResultEntry {
  const ResultEntry({
    required this.id,
    required this.subtestId,
    required this.source,
    required this.total,
    required this.correct,
    required this.wrong,
    required this.points,
    required this.createdAt,
  });

  final int id;
  final String subtestId;

  /// 'latihan' | 'tryout' | 'ujian' | 'mabar'
  final String source;
  final int total;
  final int correct;
  final int wrong;
  final int points;

  /// Milidetik epoch.
  final int createdAt;

  int get blank => total - correct - wrong;
  double get accuracy => total == 0 ? 0 : correct / total;
  bool get isTryout => source == 'tryout' || source == 'ujian';
  bool get isMabar => source == 'mabar';
  bool get isPractice => source == 'latihan';
  DateTime get date => DateTime.fromMillisecondsSinceEpoch(createdAt);

  static int _int(dynamic v) {
    if (v is int) return v;
    if (v is num) return v.toInt();
    return int.tryParse('$v') ?? 0;
  }

  factory ResultEntry.fromJson(Map<String, dynamic> json) {
    return ResultEntry(
      id: _int(json['id']),
      subtestId: (json['subtestId'] ?? '').toString(),
      source: (json['source'] ?? 'latihan').toString(),
      total: _int(json['total']),
      correct: _int(json['correct']),
      wrong: _int(json['wrong']),
      points: _int(json['points']),
      createdAt: _int(json['createdAt']),
    );
  }
}

/// Ringkasan satu sesi Try Out Mandiri atau Ujian Sekolah yang sudah selesai.
class TryoutHistoryItem {
  const TryoutHistoryItem({
    required this.attemptId,
    required this.examId,
    required this.title,
    required this.kind,
    required this.total,
    required this.startedAt,
    required this.resultVisible,
    this.endReason,
    this.violations = 0,
    this.finishedAt,
    this.correct,
    this.wrong,
    this.points,
    this.score,
  });

  final int attemptId;
  final int examId;
  final String title;
  final String kind; // 'tryout' | 'sekolah'
  final String? endReason;
  final int violations;
  final int startedAt;
  final int? finishedAt;
  final bool resultVisible;
  final int total;
  final int? correct;
  final int? wrong;
  final int? points;
  final double? score;

  bool get isTryout => kind == 'tryout';
  DateTime get date =>
      DateTime.fromMillisecondsSinceEpoch(finishedAt ?? startedAt);

  static int _int(dynamic v) => ResultEntry._int(v);
  static int? _optInt(dynamic v) => v == null ? null : _int(v);

  factory TryoutHistoryItem.fromJson(Map<String, dynamic> json) {
    final s = json['score'];
    return TryoutHistoryItem(
      attemptId: _int(json['attemptId']),
      examId: _int(json['examId']),
      title: (json['title'] ?? '').toString(),
      kind: (json['kind'] ?? 'sekolah').toString(),
      endReason: json['endReason']?.toString(),
      violations: _int(json['violations']),
      startedAt: _int(json['startedAt']),
      finishedAt: _optInt(json['finishedAt']),
      resultVisible: json['resultVisible'] != false,
      total: _int(json['total']),
      correct: _optInt(json['correct']),
      wrong: _optInt(json['wrong']),
      points: _optInt(json['points']),
      score: s is num ? s.toDouble() : double.tryParse('$s'),
    );
  }
}

/// Paket riwayat Potensi: per subtes + ringkasan sesi Try Out/Ujian.
class ResultsBundle {
  const ResultsBundle({required this.items, required this.tryouts});

  final List<ResultEntry> items;
  final List<TryoutHistoryItem> tryouts;
}
