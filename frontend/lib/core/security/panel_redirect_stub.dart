import 'package:url_launcher/url_launcher.dart';

class PanelRedirect {
  PanelRedirect._();

  /// Mengembalikan true bila berhasil membuka.
  static Future<bool> go(String url) async {
    try {
      return await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}
