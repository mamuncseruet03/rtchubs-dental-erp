import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api_client.dart';
import '../../core/env.dart';
import '../../core/patient_auth.dart';

/// Patient sign-in: clinic code + phone number, then the 6-digit code.
class PatientLoginForm extends ConsumerStatefulWidget {
  const PatientLoginForm({super.key, required this.server});

  /// The server address field of the login screen, saved before each request.
  final TextEditingController server;

  @override
  ConsumerState<PatientLoginForm> createState() => _PatientLoginFormState();
}

class _PatientLoginFormState extends ConsumerState<PatientLoginForm> {
  final _clinic = TextEditingController();
  final _phone = TextEditingController();
  final _code = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  String? _error;
  String? _devCode;

  @override
  void initState() {
    super.initState();
    ref.read(patientAuthProvider.notifier).remembered().then((r) {
      if (!mounted) return;
      if (_clinic.text.isEmpty) _clinic.text = r.slug ?? 'demo-dental-clinic';
      if (_phone.text.isEmpty && r.phone != null) _phone.text = r.phone!;
    });
  }

  @override
  void dispose() {
    _clinic.dispose();
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Env.setBaseUrl(widget.server.text);
      await job();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendCode() async {
    if (_clinic.text.trim().isEmpty || _phone.text.trim().length < 10) {
      setState(() => _error = 'Enter the clinic code and your phone number.');
      return;
    }
    await _run(() async {
      final dev = await ref
          .read(patientAuthProvider.notifier)
          .requestCode(_phone.text, _clinic.text);
      if (mounted) {
        setState(() {
          _codeSent = true;
          _devCode = dev;
        });
      }
    });
  }

  Future<void> _verify() async {
    if (_code.text.trim().length < 6) {
      setState(() => _error = 'Enter the 6-digit code.');
      return;
    }
    await _run(
      () => ref
          .read(patientAuthProvider.notifier)
          .verifyCode(_phone.text, _code.text, _clinic.text),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final auth = ref.watch(patientAuthProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (auth.expired)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Your session ended. Please sign in again.',
              textAlign: TextAlign.center,
              style: TextStyle(color: cs.tertiary),
            ),
          ),
        TextField(
          controller: _clinic,
          enabled: !_codeSent && !_busy,
          autocorrect: false,
          textCapitalization: TextCapitalization.none,
          decoration: const InputDecoration(
            labelText: 'Clinic code',
            helperText: 'Ask your clinic if you are not sure',
            prefixIcon: Icon(Icons.local_hospital_outlined),
          ),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _phone,
          enabled: !_codeSent && !_busy,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(
            labelText: 'Phone number',
            prefixIcon: Icon(Icons.phone_outlined),
          ),
          onSubmitted: (_) => _sendCode(),
        ),
        if (_codeSent) ...[
          const SizedBox(height: 14),
          TextField(
            controller: _code,
            keyboardType: TextInputType.number,
            maxLength: 6,
            autofocus: true,
            decoration: InputDecoration(
              labelText: '6-digit code',
              helperText: _devCode != null
                  ? 'Test mode: your code is $_devCode'
                  : 'We sent it to ${_phone.text.trim()}',
              prefixIcon: const Icon(Icons.pin_outlined),
            ),
            onSubmitted: (_) => _verify(),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 8),
          Text(_error!, style: TextStyle(color: cs.error)),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : (_codeSent ? _verify : _sendCode),
          child: _busy
              ? const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Text(_codeSent ? 'Verify and sign in' : 'Send code'),
        ),
        if (_codeSent)
          TextButton(
            onPressed: _busy
                ? null
                : () => setState(() {
                    _codeSent = false;
                    _code.clear();
                    _error = null;
                  }),
            child: const Text('Use a different number'),
          ),
      ],
    );
  }
}
