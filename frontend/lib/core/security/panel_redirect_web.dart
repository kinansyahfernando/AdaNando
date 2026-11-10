import 'dart:js_interop';

@JS('adaGoTo')
external void _goTo(String url);

class PanelRedirect {
  PanelRedirect._();

  static Future<bool> go(String url) async {
    try {
      _goTo(url);
      return true;
    } catch (_) {
      return false;
    }
  }
}
