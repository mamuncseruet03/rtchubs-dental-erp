import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_client.dart';
import 'json.dart';

/// A signed-in patient (phone + one-time code login on the clinic's backend).
class PatientSession {
  PatientSession({
    required this.token,
    required this.patient,
    required this.clinicSlug,
  });
  final String token;
  final Json patient;
  final String clinicSlug;

  String get name => patient.s('name');
  String get firstName => name.split(' ').first;
  String get phone => patient.s('phone');
  String? get email => patient.sn('email');
  String get patientNo => patient.s('patientId');

  bool get isExpired {
    try {
      final parts = token.split('.');
      if (parts.length != 3) return false;
      final payload = jsonDecode(
        utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
      );
      final exp = payload['exp'];
      if (exp is! num) return false;
      return DateTime.now().millisecondsSinceEpoch ~/ 1000 >= exp;
    } catch (_) {
      return false;
    }
  }

  String toJson() => jsonEncode({
    'token': token,
    'patient': patient,
    'clinicSlug': clinicSlug,
  });

  static PatientSession? fromJson(String? raw) {
    if (raw == null) return null;
    try {
      final m = jsonDecode(raw) as Map<String, dynamic>;
      return PatientSession(
        token: m['token'] as String,
        patient: Map<String, dynamic>.from(m['patient'] as Map),
        clinicSlug: m['clinicSlug'] as String,
      );
    } catch (_) {
      return null;
    }
  }
}

class PatientSessionStore {
  static const _key = 'patient_session';
  static const _slugKey = 'patient_clinic_slug';
  static const _phoneKey = 'patient_last_phone';
  final _secure = const FlutterSecureStorage();

  Future<PatientSession?> read() async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      return PatientSession.fromJson(p.getString(_key));
    }
    return PatientSession.fromJson(await _secure.read(key: _key));
  }

  Future<void> write(PatientSession s) async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      await p.setString(_key, s.toJson());
    } else {
      await _secure.write(key: _key, value: s.toJson());
    }
    final p = await SharedPreferences.getInstance();
    await p.setString(_slugKey, s.clinicSlug);
    await p.setString(_phoneKey, s.phone);
  }

  Future<void> clear() async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      await p.remove(_key);
    } else {
      await _secure.delete(key: _key);
    }
  }

  Future<({String? slug, String? phone})> remembered() async {
    final p = await SharedPreferences.getInstance();
    return (slug: p.getString(_slugKey), phone: p.getString(_phoneKey));
  }
}

class PatientAuthState {
  const PatientAuthState({
    this.session,
    this.ready = false,
    this.expired = false,
  });
  final PatientSession? session;
  final bool ready;
  final bool expired;
  bool get loggedIn => session != null;
}

class PatientAuthController extends Notifier<PatientAuthState> {
  final _store = PatientSessionStore();

  @override
  PatientAuthState build() {
    _restore();
    return const PatientAuthState();
  }

  Future<void> _restore() async {
    final s = await _store.read();
    if (s != null && !s.isExpired) {
      state = PatientAuthState(session: s, ready: true);
    } else {
      if (s != null) await _store.clear();
      state = PatientAuthState(ready: true, expired: s != null);
    }
  }

  ApiClient get _anon => ref.read(patientApiProvider);

  /// Asks the backend to text a 6-digit code. Returns the code only when the
  /// backend is not in production (it then has no SMS gateway to rely on).
  Future<String?> requestCode(String phone, String clinicSlug) async {
    final res = await _anon.post('/api/patient-portal/auth/send-otp', {
      'phone': phone.trim(),
      'hospitalSlug': clinicSlug.trim(),
    });
    final otp = asMap(res)['otp'];
    return otp?.toString();
  }

  Future<void> verifyCode(String phone, String code, String clinicSlug) async {
    final res = asMap(
      await _anon.post('/api/patient-portal/auth/verify-otp', {
        'phone': phone.trim(),
        'otp': code.trim(),
        'hospitalSlug': clinicSlug.trim(),
      }),
    );
    final token = res['token']?.toString();
    if (token == null)
      throw ApiException('The server did not return a sign-in token.');
    final session = PatientSession(
      token: token,
      patient: res.m('patient'),
      clinicSlug: clinicSlug.trim(),
    );
    await _store.write(session);
    state = PatientAuthState(session: session, ready: true);
  }

  Future<void> logout({bool expired = false}) async {
    await _store.clear();
    state = PatientAuthState(ready: true, expired: expired);
  }

  Future<({String? slug, String? phone})> remembered() => _store.remembered();
}

final patientAuthProvider =
    NotifierProvider<PatientAuthController, PatientAuthState>(
      PatientAuthController.new,
    );

/// API client that signs requests with the patient's token.
final patientApiProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    tokenProvider: () => ref.read(patientAuthProvider).session?.token,
    onUnauthorized: () =>
        ref.read(patientAuthProvider.notifier).logout(expired: true),
  );
});

/// The signed-in patient. Only read this below the patient login gate.
final patientSessionProvider = Provider<PatientSession>((ref) {
  final s = ref.watch(patientAuthProvider).session;
  if (s == null) throw StateError('Patient not signed in');
  return s;
});
