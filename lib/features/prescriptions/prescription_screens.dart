import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';

// ---------------------------------------------------------------- list

class PrescriptionsScreen extends ConsumerStatefulWidget {
  const PrescriptionsScreen({super.key});
  @override
  ConsumerState<PrescriptionsScreen> createState() =>
      _PrescriptionsScreenState();
}

class _PrescriptionsScreenState extends ConsumerState<PrescriptionsScreen> {
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Prescriptions')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await context.push('/prescriptions/new');
          setState(() => _version++);
        },
        icon: const Icon(Icons.add),
        label: const Text('Prescription'),
      ),
      body: MaxWidth(
        child: Column(
          children: [
            SearchBox(
              hint: 'Patient name or ID',
              onChanged: (v) => setState(() => _q = v),
            ),
            Expanded(
              child: PagedList(
                key: ValueKey('$_q|$_version'),
                emptyIcon: Icons.medication_outlined,
                emptyText: 'No prescriptions',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/prescriptions',
                    query: {'page': page, 'limit': 20, 'search': _q},
                  );
                  return (listFrom(r, ['prescriptions']), totalPagesFrom(r));
                },
                itemBuilder: (c, p) => ListTile(
                  leading: const CircleAvatar(
                    child: Icon(Icons.medication, size: 20),
                  ),
                  title: Text(personName(p.m('patient'))),
                  subtitle: Text(
                    '${p.s('prescriptionNo')} · ${Fmt.date(p.d('createdAt'))}\n'
                    '${p.l('medications').map((m) => m.s('medicationName')).join(', ')}',
                  ),
                  isThreeLine: true,
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.go('/prescriptions/${p.s('id')}'),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- detail

final prescriptionProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = asMap(await ref.read(apiProvider).get('/api/prescriptions/$id'));
  return r.containsKey('data') ? r.m('data') : r;
});

class PrescriptionDetailScreen extends ConsumerWidget {
  const PrescriptionDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Prescription')),
      body: AsyncBody(
        value: ref.watch(prescriptionProvider(id)),
        onRetry: () => ref.invalidate(prescriptionProvider(id)),
        data: (p) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            MaxWidth(
              width: 720,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  CardBox(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          p.s('prescriptionNo'),
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        InfoRow('Patient', personName(p.m('patient'))),
                        InfoRow(
                          'Doctor',
                          personName(p.m('doctor'), doctor: true),
                        ),
                        InfoRow('Date', Fmt.date(p.d('createdAt'))),
                        InfoRow('Valid until', Fmt.date(p.d('validUntil'))),
                        InfoRow('Diagnosis', p.s('diagnosis')),
                        InfoRow('Notes', p.s('notes')),
                      ],
                    ),
                  ),
                  const SectionTitle('Medicines'),
                  Card(
                    child: Column(
                      children: [
                        for (final m in p.l('medications'))
                          ListTile(
                            leading: const Icon(Icons.medication_liquid),
                            title: Text(m.s('medicationName')),
                            subtitle: Text(
                              [
                                m.s('dosage'),
                                m.s('frequency'),
                                m.s('duration'),
                                if (m.sn('instructions') != null)
                                  m.s('instructions'),
                              ].where((e) => e.isNotEmpty).join(' · '),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.person),
                    label: const Text('Open patient'),
                    onPressed: () =>
                        context.go('/patients/${p.s('patientId')}'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- form

class _MedLine {
  _MedLine({
    this.medicationId,
    required String name,
    String dosage = '',
    String frequency = '',
    String duration = '',
  }) : name = TextEditingController(text: name),
       dosage = TextEditingController(text: dosage),
       frequency = TextEditingController(text: frequency),
       duration = TextEditingController(text: duration);
  String? medicationId;
  final TextEditingController name, dosage, frequency, duration;
  final instructions = TextEditingController();

  void dispose() {
    for (final c in [name, dosage, frequency, duration, instructions]) {
      c.dispose();
    }
  }
}

class PrescriptionFormScreen extends ConsumerStatefulWidget {
  const PrescriptionFormScreen({super.key, this.patientId, this.patientName});
  final String? patientId;
  final String? patientName;

  @override
  ConsumerState<PrescriptionFormScreen> createState() =>
      _PrescriptionFormScreenState();
}

class _PrescriptionFormScreenState
    extends ConsumerState<PrescriptionFormScreen> {
  String? _patientId;
  String? _patientName;
  final _diagnosis = TextEditingController();
  final _notes = TextEditingController();
  final _lines = <_MedLine>[];
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _patientId = widget.patientId;
    _patientName = widget.patientName;
  }

  @override
  void dispose() {
    _diagnosis.dispose();
    _notes.dispose();
    for (final l in _lines) {
      l.dispose();
    }
    super.dispose();
  }

  Future<void> _addFromCatalogue(List<Json> meds) async {
    final m = await showModalBottomSheet<Json>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (c) => _MedPicker(meds: meds),
    );
    if (m == null) return;
    setState(
      () => _lines.add(
        _MedLine(
          medicationId: m.sn('id'),
          name: m.s('name'),
          dosage: m.s('defaultDosage'),
          frequency: m.s('defaultFrequency'),
          duration: m.s('defaultDuration'),
        ),
      ),
    );
  }

  Future<void> _save() async {
    if (_patientId == null) {
      showSnack(context, 'Choose a patient', error: true);
      return;
    }
    final meds = _lines.where((l) => l.name.text.trim().isNotEmpty).toList();
    if (meds.isEmpty) {
      showSnack(context, 'Add at least one medicine', error: true);
      return;
    }
    if (meds.any(
      (l) =>
          l.dosage.text.trim().isEmpty ||
          l.frequency.text.trim().isEmpty ||
          l.duration.text.trim().isEmpty,
    )) {
      showSnack(
        context,
        'Fill dosage, frequency and duration for each medicine',
        error: true,
      );
      return;
    }
    setState(() => _busy = true);
    String? newId;
    final ok = await runAction(context, () async {
      final r = asMap(
        await ref.read(apiProvider).post('/api/prescriptions', {
          'patientId': _patientId,
          if (_diagnosis.text.trim().isNotEmpty)
            'diagnosis': _diagnosis.text.trim(),
          if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
          'medications': [
            for (final l in meds)
              {
                'medicationId': ?l.medicationId,
                'medicationName': l.name.text.trim(),
                'dosage': l.dosage.text.trim(),
                'frequency': l.frequency.text.trim(),
                'duration': l.duration.text.trim(),
                if (l.instructions.text.trim().isNotEmpty)
                  'instructions': l.instructions.text.trim(),
              },
          ],
        }),
      );
      newId = r.m('data').sn('id') ?? r.sn('id');
    }, success: 'Prescription saved');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok)
      context.go(newId != null ? '/prescriptions/$newId' : '/prescriptions');
  }

  @override
  Widget build(BuildContext context) {
    final meds = ref.watch(medicationsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('New prescription')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 720,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SectionTitle('Patient'),
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.person_search),
                    title: Text(_patientName ?? 'Choose patient'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      final p = await pickPatient(context);
                      if (p != null) {
                        setState(() {
                          _patientId = p.s('id');
                          _patientName = personName(p);
                        });
                      }
                    },
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _diagnosis,
                  decoration: const InputDecoration(labelText: 'Diagnosis'),
                ),
                SectionTitle(
                  'Medicines',
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextButton.icon(
                        onPressed: meds.hasValue
                            ? () => _addFromCatalogue(meds.value!)
                            : null,
                        icon: const Icon(Icons.playlist_add),
                        label: const Text('From list'),
                      ),
                      TextButton.icon(
                        onPressed: () =>
                            setState(() => _lines.add(_MedLine(name: ''))),
                        icon: const Icon(Icons.add),
                        label: const Text('Custom'),
                      ),
                    ],
                  ),
                ),
                if (_lines.isEmpty)
                  const CardBox(child: Text('No medicines added yet')),
                for (var i = 0; i < _lines.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: CardBox(
                      child: Column(
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].name,
                                  decoration: const InputDecoration(
                                    labelText: 'Medicine',
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.delete_outline),
                                onPressed: () => setState(
                                  () => _lines.removeAt(i).dispose(),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].dosage,
                                  decoration: const InputDecoration(
                                    labelText: 'Dosage',
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].frequency,
                                  decoration: const InputDecoration(
                                    labelText: 'Frequency',
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].duration,
                                  decoration: const InputDecoration(
                                    labelText: 'Duration',
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _lines[i].instructions,
                            decoration: const InputDecoration(
                              labelText: 'Instructions (e.g. after food)',
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                const SizedBox(height: 4),
                TextField(
                  controller: _notes,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Notes'),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Save prescription'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MedPicker extends StatefulWidget {
  const _MedPicker({required this.meds});
  final List<Json> meds;
  @override
  State<_MedPicker> createState() => _MedPickerState();
}

class _MedPickerState extends State<_MedPicker> {
  String _q = '';
  @override
  Widget build(BuildContext context) {
    final list = widget.meds
        .where(
          (m) =>
              m.s('name').toLowerCase().contains(_q) ||
              m.s('genericName').toLowerCase().contains(_q),
        )
        .toList();
    return SizedBox(
      height: MediaQuery.of(context).size.height * 0.75,
      child: Column(
        children: [
          SearchBox(
            hint: 'Search medicines',
            onChanged: (v) => setState(() => _q = v.toLowerCase()),
          ),
          Expanded(
            child: list.isEmpty
                ? const EmptyState(
                    icon: Icons.medication_outlined,
                    text: 'No medicines found',
                  )
                : ListView(
                    children: [
                      for (final m in list)
                        ListTile(
                          title: Text(m.s('name')),
                          subtitle: Text(
                            [
                              m.s('category'),
                              m.s('form'),
                              m.s('defaultDosage'),
                              m.s('defaultFrequency'),
                            ].where((e) => e.isNotEmpty).join(' · '),
                          ),
                          onTap: () => Navigator.pop(context, m),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
