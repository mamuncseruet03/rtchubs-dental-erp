import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';

final patientFormsProvider = FutureProvider.autoDispose<Json>((ref) async {
  final r = await ref.read(patientApiProvider).get('/api/patient-portal/forms');
  return asMap(r);
});

final _templateProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = await ref
      .read(patientApiProvider)
      .get('/api/patient-portal/forms/$id');
  return asMap(r);
});

class PatientFormsScreen extends ConsumerWidget {
  const PatientFormsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientFormsProvider);
    Future<void> reload() async {
      ref.invalidate(patientFormsProvider);
      await ref.read(patientFormsProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('My forms'),
        leading: BackButton(onPressed: () => context.go('/p/profile')),
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: AsyncBody(
          value: value,
          onRetry: reload,
          data: (d) {
            final templates = d.l('availableTemplates');
            final done = d.l('submissions');
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                MaxWidth(
                  width: 700,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const SectionTitle('Forms to fill'),
                      if (templates.isEmpty)
                        const CardBox(child: Text('No forms available.')),
                      for (final t in templates)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: CardBox(
                            child: ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: const Icon(Icons.assignment_outlined),
                              title: Text(t.s('name')),
                              subtitle: t.sn('description') == null
                                  ? null
                                  : Text(t.s('description')),
                              trailing: const Icon(Icons.chevron_right),
                              onTap: () => context.go('/p/forms/${t.s('id')}'),
                            ),
                          ),
                        ),
                      const SectionTitle('Submitted'),
                      if (done.isEmpty)
                        const CardBox(child: Text('Nothing submitted yet.')),
                      for (final s in done)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: CardBox(
                            child: ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: const Icon(
                                Icons.check_circle_outline,
                                color: Colors.green,
                              ),
                              title: Text(s.m('template').s('name')),
                              subtitle: Text(
                                '${Fmt.date(s.d('createdAt'))} · ${s.s('status')}',
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class PatientFormFillScreen extends ConsumerStatefulWidget {
  const PatientFormFillScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<PatientFormFillScreen> createState() => _FillState();
}

class _FillState extends ConsumerState<PatientFormFillScreen> {
  final Map<String, dynamic> _values = {};
  bool _busy = false;
  String? _missing;

  Future<void> _submit(Json template) async {
    final fields = template.l('fields');
    for (final f in fields) {
      final type = f.s('type');
      if (type == 'heading' || type == 'paragraph' || type == 'file') continue;
      if (!f.b('required')) continue;
      final v = _values[f.s('id')];
      final empty =
          v == null || (v is String && v.trim().isEmpty) || v == false;
      if (empty) {
        setState(() => _missing = f.s('id'));
        showSnack(context, '"${f.s('label')}" is required', error: true);
        return;
      }
    }
    setState(() {
      _missing = null;
      _busy = true;
    });
    final ok = await runAction(context, () async {
      await ref.read(patientApiProvider).post('/api/patient-portal/forms', {
        'templateId': widget.id,
        'data': _values,
      });
    }, success: 'Form submitted');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      ref.invalidate(patientFormsProvider);
      context.go('/p/forms');
    }
  }

  Widget _field(Json f) {
    final id = f.s('id');
    final label = f.s('label') + (f.b('required') ? ' *' : '');
    final err = _missing == id ? 'Required' : null;
    switch (f.s('type')) {
      case 'heading':
        return Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(
            f.s('label'),
            style: Theme.of(context).textTheme.titleMedium,
          ),
        );
      case 'paragraph':
        return Text(f.s('label'));
      case 'textarea':
        return TextField(
          maxLines: 3,
          decoration: InputDecoration(
            labelText: label,
            hintText: f.sn('placeholder'),
            errorText: err,
          ),
          onChanged: (v) => _values[id] = v,
        );
      case 'number':
        return TextField(
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: label, errorText: err),
          onChanged: (v) => _values[id] = v,
        );
      case 'date':
        final cur = _values[id] as String?;
        return InkWell(
          onTap: () async {
            final d = await showDatePicker(
              context: context,
              initialDate: DateTime.now(),
              firstDate: DateTime(1900),
              lastDate: DateTime(2100),
            );
            if (d != null) setState(() => _values[id] = Fmt.apiDate(d));
          },
          child: InputDecorator(
            decoration: InputDecoration(
              labelText: label,
              errorText: err,
              suffixIcon: const Icon(Icons.calendar_today_outlined),
            ),
            child: Text(cur ?? 'Pick a date'),
          ),
        );
      case 'select':
        final opts = (f['options'] as List? ?? []).map((e) => '$e').toList();
        return DropdownButtonFormField<String>(
          initialValue: _values[id] as String?,
          decoration: InputDecoration(labelText: label, errorText: err),
          items: [
            for (final o in opts) DropdownMenuItem(value: o, child: Text(o)),
          ],
          onChanged: (v) => setState(() => _values[id] = v),
        );
      case 'radio':
        final opts = (f['options'] as List? ?? []).map((e) => '$e').toList();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label),
            RadioGroup<String>(
              groupValue: _values[id] as String?,
              onChanged: (v) => setState(() => _values[id] = v),
              child: Column(
                children: [
                  for (final o in opts)
                    RadioListTile<String>(
                      value: o,
                      title: Text(o),
                      contentPadding: EdgeInsets.zero,
                    ),
                ],
              ),
            ),
          ],
        );
      case 'checkbox':
        return CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(label),
          value: _values[id] == true,
          onChanged: (v) => setState(() => _values[id] = v == true),
        );
      case 'signature':
        return TextField(
          decoration: InputDecoration(
            labelText: '$label (type your full name)',
            errorText: err,
          ),
          onChanged: (v) => _values[id] = v,
        );
      case 'file':
        return Text(
          '"${f.s('label')}": attach files from the clinic website.',
          style: Theme.of(context).textTheme.bodySmall,
        );
      default:
        return TextField(
          decoration: InputDecoration(
            labelText: label,
            hintText: f.sn('placeholder'),
            errorText: err,
          ),
          onChanged: (v) => _values[id] = v,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(_templateProvider(widget.id));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Fill form'),
        leading: BackButton(onPressed: () => context.go('/p/forms')),
      ),
      body: AsyncBody(
        value: value,
        onRetry: () => ref.invalidate(_templateProvider(widget.id)),
        data: (d) {
          final t = d.m('template');
          final fields = t.l('fields');
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                width: 700,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      t.s('name'),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    if (t.sn('description') != null) Text(t.s('description')),
                    const SizedBox(height: 16),
                    for (final f in fields)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: _field(f),
                      ),
                    const SizedBox(height: 8),
                    FilledButton.icon(
                      onPressed: _busy ? null : () => _submit(t),
                      icon: _busy
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.send),
                      label: const Text('Submit'),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
