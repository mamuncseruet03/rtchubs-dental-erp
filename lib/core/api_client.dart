import 'package:dio/dio.dart';

import 'env.dart';

export 'json.dart' show Json;

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode, this.code});
  final String message;
  final int? statusCode;
  final String? code;

  bool get isUnauthorized => statusCode == 401;

  @override
  String toString() => message;
}

/// Thin wrapper around Dio that adds the Bearer token and turns backend
/// errors (`{ error: "..." }`) into [ApiException]s.
class ApiClient {
  ApiClient({required this.tokenProvider, required this.onUnauthorized}) {
    _dio = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 120),
        contentType: 'application/json',
        responseType: ResponseType.json,
      ),
    );
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          options.baseUrl = Env.baseUrl;
          options.headers['X-Client'] = 'mobile';
          final token = tokenProvider();
          if (token != null) options.headers['Authorization'] = 'Bearer $token';
          handler.next(options);
        },
      ),
    );
  }

  final String? Function() tokenProvider;
  final void Function() onUnauthorized;
  late final Dio _dio;

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) =>
      _send(() => _dio.get(path, queryParameters: _clean(query)));

  Future<dynamic> post(String path, [Object? body]) =>
      _send(() => _dio.post(path, data: body ?? {}));

  Future<dynamic> upload(String path, FormData form) => _send(
    () => _dio.post(
      path,
      data: form,
      options: Options(contentType: 'multipart/form-data'),
    ),
  );

  Future<dynamic> put(String path, [Object? body]) =>
      _send(() => _dio.put(path, data: body ?? {}));

  Future<dynamic> patch(String path, [Object? body]) =>
      _send(() => _dio.patch(path, data: body ?? {}));

  Future<dynamic> delete(String path) => _send(() => _dio.delete(path));

  Map<String, dynamic>? _clean(Map<String, dynamic>? q) {
    if (q == null) return null;
    final out = <String, dynamic>{};
    q.forEach((k, v) {
      if (v == null) return;
      if (v is String && v.isEmpty) return;
      out[k] = v;
    });
    return out;
  }

  Future<dynamic> _send(Future<Response<dynamic>> Function() call) async {
    try {
      final res = await call();
      return res.data;
    } on DioException catch (e) {
      final status = e.response?.statusCode;
      final data = e.response?.data;
      String message;
      String? code;
      if (data is Map && data['error'] != null) {
        message = data['error'].toString();
        code = data['code']?.toString();
      } else if (data is Map && data['message'] != null) {
        message = data['message'].toString();
      } else if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout) {
        message =
            'Cannot reach the server at ${Env.baseUrl}. Check that it is running and on the same network.';
      } else if (e.type == DioExceptionType.receiveTimeout) {
        message = 'The server took too long to answer. Try again.';
      } else {
        message = 'Request failed${status != null ? ' ($status)' : ''}.';
      }
      if (status == 401 && tokenProvider() != null) onUnauthorized();
      throw ApiException(message, statusCode: status, code: code);
    }
  }
}
