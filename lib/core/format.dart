import 'package:flutter/foundation.dart';
import 'package:intl/intl.dart';

import 'json.dart';

class Fmt {
  /// Set from the clinic settings once they load (e.g. BDT, INR).
  static String currency = 'BDT';

  static String money(dynamic v) {
    final n = toNum(v) ?? 0;
    final digits = n % 1 == 0 ? 0 : 2;
    // The web build's bundled font has no taka/rupee glyph; spell those out there.
    final webSymbol = kIsWeb
        ? const {'BDT': 'Tk ', 'INR': 'Rs '}[currency]
        : null;
    final f = webSymbol != null
        ? NumberFormat.currency(
            name: currency,
            symbol: webSymbol,
            decimalDigits: digits,
          )
        : NumberFormat.simpleCurrency(name: currency, decimalDigits: digits);
    return f.format(n);
  }

  static String date(DateTime? d) =>
      d == null ? '-' : DateFormat('d MMM yyyy').format(d);

  static String dateShort(DateTime? d) =>
      d == null ? '-' : DateFormat('d MMM').format(d);

  static String dateTime(DateTime? d) =>
      d == null ? '-' : DateFormat('d MMM yyyy, h:mm a').format(d);

  static String time(DateTime? d) =>
      d == null ? '-' : DateFormat('h:mm a').format(d);

  /// "14:30" → "2:30 PM"
  static String hhmm(String? v) {
    if (v == null || v.isEmpty) return '-';
    final p = v.split(':');
    if (p.length < 2) return v;
    final h = int.tryParse(p[0]) ?? 0;
    final m = int.tryParse(p[1]) ?? 0;
    return DateFormat('h:mm a').format(DateTime(2000, 1, 1, h, m));
  }

  /// Date only, as the API expects: 2026-12-18
  static String apiDate(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

  /// Appointment dates are stored as UTC midnight; read them as calendar days.
  static DateTime? calendarDay(dynamic v) {
    if (v == null) return null;
    final d = DateTime.tryParse(v.toString());
    if (d == null) return null;
    final u = d.toUtc();
    return DateTime(u.year, u.month, u.day);
  }
}
