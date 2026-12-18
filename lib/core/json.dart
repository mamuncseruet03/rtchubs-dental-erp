typedef Json = Map<String, dynamic>;

/// Small helpers for reading the backend's JSON safely.
///
/// The API is not uniform: money comes as strings ("1150"), lists are under
/// different keys (`patients`, `data`, ...), nested objects may be null.
extension JsonRead on Map<String, dynamic> {
  String s(String key, [String fallback = '']) {
    final v = this[key];
    if (v == null) return fallback;
    return v.toString();
  }

  String? sn(String key) {
    final v = this[key];
    if (v == null) return null;
    final str = v.toString();
    return str.isEmpty ? null : str;
  }

  num n(String key, [num fallback = 0]) => toNum(this[key]) ?? fallback;

  int i(String key, [int fallback = 0]) =>
      (toNum(this[key]) ?? fallback).toInt();

  bool b(String key, [bool fallback = false]) {
    final v = this[key];
    if (v is bool) return v;
    if (v is String) return v == 'true';
    return fallback;
  }

  Map<String, dynamic> m(String key) {
    final v = this[key];
    if (v is Map) return Map<String, dynamic>.from(v);
    return <String, dynamic>{};
  }

  List<Map<String, dynamic>> l(String key) => asMapList(this[key]);

  DateTime? d(String key) {
    final v = this[key];
    if (v == null) return null;
    return DateTime.tryParse(v.toString())?.toLocal();
  }
}

num? toNum(dynamic v) {
  if (v == null) return null;
  if (v is num) return v;
  return num.tryParse(v.toString());
}

List<Map<String, dynamic>> asMapList(dynamic v) {
  if (v is List) {
    return v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }
  return <Map<String, dynamic>>[];
}

Map<String, dynamic> asMap(dynamic v) {
  if (v is Map) return Map<String, dynamic>.from(v);
  return <String, dynamic>{};
}

/// Finds the list in a list response, whatever key the endpoint used.
List<Map<String, dynamic>> listFrom(
  dynamic res, [
  List<String> keys = const [],
]) {
  if (res is List) return asMapList(res);
  final map = asMap(res);
  for (final k in [...keys, 'data', 'items']) {
    if (map[k] is List) return asMapList(map[k]);
  }
  return const [];
}

/// Reads `pagination.totalPages` or `pagination.pages`.
int totalPagesFrom(dynamic res) {
  final p = asMap(asMap(res)['pagination']);
  return (toNum(p['totalPages'] ?? p['pages']) ?? 1).toInt();
}

String personName(Map<String, dynamic> p, {bool doctor = false}) {
  final first = p['firstName']?.toString() ?? '';
  final last = p['lastName']?.toString() ?? '';
  final name = '$first $last'.trim();
  if (name.isEmpty) return p['name']?.toString() ?? '-';
  return doctor ? 'Dr. $name' : name;
}

/// SCHEDULED → Scheduled, ROOT_CANAL → Root canal
String humanize(String? v) {
  if (v == null || v.isEmpty) return '-';
  final t = v.replaceAll('_', ' ').toLowerCase();
  return t[0].toUpperCase() + t.substring(1);
}
