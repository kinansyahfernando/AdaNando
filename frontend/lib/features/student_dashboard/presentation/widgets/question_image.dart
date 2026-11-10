import 'package:flutter/material.dart';

import '../../../../core/network/dio_client.dart';
import '../../../../core/theme/app_theme.dart';

/// Gambar pada soal / pilihan jawaban. Dimuat dari server, dengan indikator muat,
/// pesan bila gagal, dan ketuk untuk memperbesar.
class QuestionImage extends StatelessWidget {
  const QuestionImage({
    super.key,
    required this.url,
    this.maxHeight = 280,
    this.zoomable = true,
  });

  final String url;
  final double maxHeight;
  final bool zoomable;

  @override
  Widget build(BuildContext context) {
    final full = DioClient.assetUrl(url);

    final image = ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: Image.network(
          full,
          fit: BoxFit.contain,
          loadingBuilder: (context, child, progress) {
            if (progress == null) return child;
            return SizedBox(
              height: 90,
              child: Center(
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  value: progress.expectedTotalBytes == null
                      ? null
                      : progress.cumulativeBytesLoaded /
                            progress.expectedTotalBytes!,
                ),
              ),
            );
          },
          errorBuilder: (context, error, stack) => Container(
            height: 72,
            alignment: Alignment.center,
            color: AppColors.background,
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.broken_image_outlined, color: AppColors.muted),
                SizedBox(width: 8),
                Text('Gambar gagal dimuat', style: TextStyle(color: AppColors.muted)),
              ],
            ),
          ),
        ),
      ),
    );

    if (!zoomable) return image;

    return GestureDetector(
      onTap: () => showDialog<void>(
        context: context,
        builder: (dialogContext) => Dialog(
          insetPadding: const EdgeInsets.all(12),
          child: Stack(
            children: [
              InteractiveViewer(
                minScale: 1,
                maxScale: 5,
                child: Image.network(full, fit: BoxFit.contain),
              ),
              Positioned(
                top: 4,
                right: 4,
                child: IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(dialogContext).pop(),
                ),
              ),
            ],
          ),
        ),
      ),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border),
        ),
        child: image,
      ),
    );
  }
}
