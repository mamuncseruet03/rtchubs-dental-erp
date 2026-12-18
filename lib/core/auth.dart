import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_client.dart';

enum Role { admin, doctor, receptionist, labTech, accountant }

Role roleFrom(String? v) => switch (v) {
  'ADMIN' => Role.admin,
  'DOCTOR' => Role.doctor,
  'RECEPTIONIST' => Role.receptionist,
  'LAB_TECH' => Role.labTech,
  'ACCOUNTANT' => Role.accountant,
  _ => Role.receptionist,
};

String roleLabel(Role r) => switch (r) {
  Role.admin => 'Admin',
  Role.doctor => 'Doctor',
  Role.receptionist => 'Receptionist',
  Role.labTech => 'Lab technician',
  Role.accountant => 'Accountant',
};

/// App areas, gated by role the same way the web app gates them (proxy.ts).
enum Area {
  dashboard,
  patients,
  appointments,
  treatments,
  prescriptions,
  billing,
  lab,
  inventory,
  staff,
  reports,
}

const _areaRoles = <Area, Set<Role>>{
  Area.billing: {Role.admin, Role.accountant, Role.receptionist},
  Area.lab: {Role.admin, Role.doctor, Role.labTech},
  Area.treatments: {Role.admin, Role.doctor},
  Area.prescriptions: {Role.admin, Role.doctor},
  Area.reports: {Role.admin, Role.accountant, Role.doctor},
  Area.inventory: {Role.admin},
  Area.staff: {Role.admin},
};

class Session {
  Session({required this.token, required this.user});
  final String token;
  final Map<String, dynamic> user;

  String get name => user['name']?.toString() ?? '';
  String get email => user['email']?.toString() ?? '';
  String get hospitalName => user['hospitalName']?.toString() ?? '';
  String? get staffId => user['staffId']?.toString();
  Role get role => roleFrom(user['role']?.toString());

  bool can(Area a) => _areaRoles[a]?.contains(role) ?? true;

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

  String toJson() => jsonEncode({'token': token, 'user': user});

  static Session? fromJson(String? raw) {
    if (raw == null) return null;
    try {
      final m = jsonDecode(raw) as Map<String, dynamic>;
      return Session(
        token: m['token'] as String,
        user: Map<String, dynamic>.from(m['user'] as Map),
      );
    } catch (_) {
      return null;
    }
  }
}

/// Keeps the session in the platform keystore; on web (where the secure
/// storage needs HTTPS) it falls back to local storage.
class SessionStore {
  static const _key = 'session';
  static const _lastEmail = 'last_email';
  final _secure = const FlutterSecureStorage();

  Future<Session?> read() async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      return Session.fromJson(p.getString(_key));
    }
    return Session.fromJson(await _secure.read(key: _key));
  }

  Future<void> write(Session s) async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      await p.setString(_key, s.toJson());
    } else {
      await _secure.write(key: _key, value: s.toJson());
    }
    final p = await SharedPreferences.getInstance();
    await p.setString(_lastEmail, s.email);
  }

  Future<void> clear() async {
    if (kIsWeb) {
      final p = await SharedPreferences.getInstance();
      await p.remove(_key);
    } else {
      await _secure.delete(key: _key);
    }
  }

  Future<String?> lastEmail() async {
    final p = await SharedPreferences.getInstance();
    return p.getString(_lastEmail);
  }
}

class AuthState {
  const AuthState({this.session, this.ready = false, this.expired = false});
  final Session? session;
  final bool ready;
  final bool expired;
  bool get loggedIn => session != null;
}

class AuthController extends Notifier<AuthState> {
  final _store = SessionStore();

  @override
  AuthState build() {
    _restore();
    return const AuthState();
  }

  Future<void> _restore() async {
    final s = await _store.read();
    if (s != null && !s.isExpired) {
      state = AuthState(session: s, ready: true);
    } else {
      if (s != null) await _store.clear();
      state = AuthState(ready: true, expired: s != null);
    }
  }

  Future<void> login(String email, String password) async {
    final api = ref.read(apiProvider);
    final res = await api.post('/api/auth/mobile-token', {
      'email': email.trim(),
      'password': password,
    });
    final map = Map<String, dynamic>.from(res as Map);
    final session = Session(
      token: map['token'] as String,
      user: Map<String, dynamic>.from(map['user'] as Map),
    );
    await _store.write(session);
    state = AuthState(session: session, ready: true);
  }

  Future<void> logout({bool expired = false}) async {
    await _store.clear();
    state = AuthState(ready: true, expired: expired);
  }

  Future<String?> lastEmail() => _store.lastEmail();
}

final authProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);

final apiProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    tokenProvider: () => ref.read(authProvider).session?.token,
    onUnauthorized: () => ref.read(authProvider.notifier).logout(expired: true),
  );
});

/// The signed-in session. Only read this below the login gate.
final sessionProvider = Provider<Session>((ref) {
  final s = ref.watch(authProvider).session;
  if (s == null) throw StateError('Not signed in');
  return s;
});
