import 'package:flutter/material.dart';

import '../../../../core/theme/app_theme.dart';
import '../../data/announcement_repository.dart';

/// Pengumuman terbaru dari guru. Tidak tampil sama sekali bila belum ada.
class AnnouncementsCard extends StatefulWidget {
  const AnnouncementsCard({super.key});

  @override
  State<AnnouncementsCard> createState() => _AnnouncementsCardState();
}

class _AnnouncementsCardState extends State<AnnouncementsCard> {
  List<Announcement> _items = const [];

  @override
  void initState() {
    super.initState();
    AnnouncementRepository().latest().then((list) {
      if (mounted) setState(() => _items = list);
    });
  }

  String _date(DateTime d) {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(d.day)}/${two(d.month)}/${d.year}';
  }

  @override
  Widget build(BuildContext context) {
    if (_items.isEmpty) return const SizedBox.shrink();

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF7ED),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFFED7AA)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.campaign_outlined, color: Color(0xFFEA580C)),
              SizedBox(width: 8),
              Text(
                'Pengumuman',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: AppColors.ink),
              ),
            ],
          ),
          for (final a in _items) ...[
            const SizedBox(height: 10),
            Text(a.title, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.ink)),
            const SizedBox(height: 2),
            Text(a.body, style: const TextStyle(color: AppColors.ink, height: 1.4)),
            const SizedBox(height: 2),
            Text(_date(a.createdAt), style: const TextStyle(fontSize: 12, color: AppColors.muted)),
          ],
        ],
      ),
    );
  }
}
