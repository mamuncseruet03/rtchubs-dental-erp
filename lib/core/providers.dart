import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth.dart';
import 'format.dart';
import 'json.dart';

/// Clinic profile (name, currency). Only admins may read the settings
/// endpoint; others fall back to the name from the login response.
final clinicProvider = FutureProvider<Json>((ref) async {
  final session = ref.watch(sessionProvider);
  try {
    final r = await ref.read(apiProvider).get('/api/settings/clinic');
    final data = asMap(asMap(r)['data']);
    final cur = data.sn('currency');
    if (cur != null) Fmt.currency = cur;
    return data;
  } catch (_) {
    return {'name': session.hospitalName};
  }
});

final doctorsProvider = FutureProvider<List<Json>>((ref) async {
  final r = await ref.read(apiProvider).get('/api/staff/doctors');
  return listFrom(r, ['doctors']);
});

final proceduresProvider = FutureProvider<List<Json>>((ref) async {
  final r = await ref
      .read(apiProvider)
      .get('/api/procedures', query: {'limit': 200});
  return listFrom(r, ['procedures']);
});

final medicationsProvider = FutureProvider<List<Json>>((ref) async {
  final r = await ref
      .read(apiProvider)
      .get('/api/medications', query: {'limit': 200});
  return listFrom(r, ['medications']);
});

final unreadCountProvider = FutureProvider<int>((ref) async {
  final r = await ref.read(apiProvider).get('/api/notifications');
  return asMap(r).i('unreadCount');
});
