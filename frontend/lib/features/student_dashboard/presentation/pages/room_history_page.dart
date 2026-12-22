import 'package:flutter/material.dart';

import '../../../../core/theme/app_theme.dart';
import '../../data/bank_lookup.dart';
import '../../data/models/room.dart';
import '../../data/room_repository.dart';

/// Riwayat Belajar Bareng: skor dan peringkat semua peserta per room.
class RoomHistoryPage extends StatefulWidget {
  const RoomHistoryPage({super.key, this.notice});

  /// Pesan dari server, mis. saat pengumpulan jawaban ditolak.
  final String? notice;

  static Route<void> route() {
    return MaterialPageRoute<void>(builder: (_) => const RoomHistoryPage());
  }

  @override
  State<RoomHistoryPage> createState() => _RoomHistoryPageState();
}

class _RoomHistoryPageState extends State<RoomHistoryPage> {
  late Future<List<RoomState>> _future = RoomRepository().history();

  Future<void> _reload() async {
    final next = RoomRepository().history();
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (_) {
      // Error ditampilkan oleh FutureBuilder.
    }
  }

  String _date(int? ms) {
    if (ms == null) return '-';
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
  }

  Widget _player(RoomState room, RoomPlayer p) {
    final String result;
    if (!p.submitted) {
      result = 'Tidak terkumpul';
    } else if (!room.isFinished) {
      result = 'Sudah kumpul';
    } else {
      result = 'Skor ${p.score} · B ${p.correct} · S ${p.wrong}';
    }
    final rank = room.isFinished && p.submitted ? '${p.rank}. ' : '';
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(
              '$rank${p.name}${p.isMe ? ' (Kamu)' : ''}',
              style: TextStyle(
                fontWeight: p.isMe ? FontWeight.w800 : FontWeight.w500,
                color: AppColors.ink,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(result, style: const TextStyle(color: AppColors.muted)),
        ],
      ),
    );
  }

  Widget _card(RoomState room) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              BankLookup.subtestById(room.subtestId).name,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            Text(
              '${_date(room.startedAt)} · Kode ${room.code} · ${room.questionCount} soal'
              '${room.isFinished ? '' : ' · masih berlangsung'}',
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
            for (final p in room.players) _player(room, p),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Riwayat Mabar')),
      body: RefreshIndicator(
        onRefresh: _reload,
        child: FutureBuilder<List<RoomState>>(
          future: _future,
          builder: (context, snapshot) {
            final items = snapshot.data ?? const <RoomState>[];
            return ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              children: [
                if (widget.notice != null) ...[
                  Text(widget.notice!, style: const TextStyle(color: AppColors.danger)),
                  const SizedBox(height: 12),
                ],
                if (snapshot.connectionState != ConnectionState.done)
                  const Center(child: CircularProgressIndicator())
                else if (snapshot.hasError) ...[
                  const Text('Gagal memuat riwayat.', textAlign: TextAlign.center),
                  TextButton(onPressed: _reload, child: const Text('Coba Lagi')),
                ] else if (items.isEmpty)
                  const Text('Belum ada riwayat mabar.', textAlign: TextAlign.center)
                else
                  for (final room in items) _card(room),
              ],
            );
          },
        ),
      ),
    );
  }
}
