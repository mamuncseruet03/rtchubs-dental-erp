import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Where the Dental ERP backend lives.
///
/// Order of precedence:
/// 1. A server address the user saved on the login screen.
/// 2. `--dart-define=API_BASE_URL=http://host:3000` at build time.
/// 3. On web: the page's own origin (the bundled proxy forwards /api to the backend).
///    Elsewhere: the dev PC on the LAN.
class Env {
  static const _defined = String.fromEnvironment('API_BASE_URL');
  static const _prefsKey = 'server_url';
  static const lanDefault = 'http://localhost:3000';

  static String _current = '';

  static String get defaultBaseUrl {
    if (_defined.isNotEmpty) return _defined;
    if (kIsWeb) return Uri.base.origin;
    return lanDefault;
  }

  static String get baseUrl => _current.isNotEmpty ? _current : defaultBaseUrl;

  static Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    _current = prefs.getString(_prefsKey) ?? '';
  }

  static Future<void> setBaseUrl(String url) async {
    final prefs = await SharedPreferences.getInstance();
    var v = url.trim();
    while (v.endsWith('/')) {
      v = v.substring(0, v.length - 1);
    }
    if (v.isEmpty || v == defaultBaseUrl) {
      _current = '';
      await prefs.remove(_prefsKey);
    } else {
      _current = v;
      await prefs.setString(_prefsKey, v);
    }
  }
}
