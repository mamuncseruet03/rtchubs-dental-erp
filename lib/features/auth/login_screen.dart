import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_client.dart';
import '../../core/auth.dart';
import '../../core/env.dart';
import 'patient_login_form.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _server = TextEditingController(text: Env.baseUrl);
  bool _busy = false;
  bool _obscure = true;
  bool _showServer = false;
  bool _patient = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    ref.read(authProvider.notifier).lastEmail().then((e) {
      if (e != null && _email.text.isEmpty && mounted) _email.text = e;
    });
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _server.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Env.setBaseUrl(_server.text);
      await ref.read(authProvider.notifier).login(_email.text, _password.text);
    } on ApiException catch (e) {
      setState(
        () => _error = e.code == 'PASSWORD_CHANGE_REQUIRED'
            ? 'You need to set a new password first. Sign in once on the web app, choose a new password, then come back.'
            : e.message,
      );
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final cs = Theme.of(context).colorScheme;
    if (!auth.ready)
      return const Scaffold(body: Center(child: CircularProgressIndicator()));

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Image.asset(
                        'assets/logo.png',
                        width: 150,
                        height: 150,
                        semanticLabel: 'Digital DentAP',
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      _patient
                          ? 'Sign in to your patient account'
                          : 'Sign in with your clinic account',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: cs.onSurfaceVariant),
                    ),
                    const SizedBox(height: 20),
                    SegmentedButton<bool>(
                      segments: const [
                        ButtonSegment(
                          value: false,
                          icon: Icon(Icons.badge_outlined),
                          label: Text('Staff'),
                        ),
                        ButtonSegment(
                          value: true,
                          icon: Icon(Icons.person_outline),
                          label: Text('Patient'),
                        ),
                      ],
                      selected: {_patient},
                      onSelectionChanged: (v) => setState(() {
                        _patient = v.first;
                        _error = null;
                      }),
                    ),
                    const SizedBox(height: 24),
                    if (_patient)
                      PatientLoginForm(server: _server)
                    else ...[
                      if (auth.expired)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Text(
                            'Your session ended. Please sign in again.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: cs.tertiary),
                          ),
                        ),
                      TextFormField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.email],
                        decoration: const InputDecoration(
                          labelText: 'Email',
                          prefixIcon: Icon(Icons.email_outlined),
                        ),
                        validator: (v) => (v == null || !v.contains('@'))
                            ? 'Enter your email'
                            : null,
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: _password,
                        obscureText: _obscure,
                        autofillHints: const [AutofillHints.password],
                        decoration: InputDecoration(
                          labelText: 'Password',
                          prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            icon: Icon(
                              _obscure
                                  ? Icons.visibility
                                  : Icons.visibility_off,
                            ),
                            onPressed: () =>
                                setState(() => _obscure = !_obscure),
                          ),
                        ),
                        validator: (v) => (v == null || v.length < 6)
                            ? 'Enter your password'
                            : null,
                        onFieldSubmitted: (_) => _submit(),
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Text(_error!, style: TextStyle(color: cs.error)),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _busy ? null : _submit,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                        ),
                        child: _busy
                            ? const SizedBox(
                                width: 22,
                                height: 22,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Text('Sign in'),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: () => launchUrl(
                          Uri.parse('${Env.baseUrl}/forgot-password'),
                        ),
                        child: const Text('Forgot password?'),
                      ),
                    ],
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: () =>
                          setState(() => _showServer = !_showServer),
                      icon: const Icon(Icons.dns_outlined, size: 18),
                      label: Text(
                        _showServer ? 'Hide server' : 'Server: ${Env.baseUrl}',
                      ),
                    ),
                    if (_showServer)
                      TextFormField(
                        controller: _server,
                        keyboardType: TextInputType.url,
                        decoration: const InputDecoration(
                          labelText: 'Server address',
                          helperText: 'For example http://192.168.31.75:3000',
                        ),
                        validator: (v) {
                          final u = Uri.tryParse(v?.trim() ?? '');
                          if (u == null || !u.hasScheme || u.host.isEmpty)
                            return 'Enter a full address with http://';
                          return null;
                        },
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
