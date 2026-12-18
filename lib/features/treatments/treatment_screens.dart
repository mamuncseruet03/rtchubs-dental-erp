import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';

// ---------------------------------------------------------------- list

class TreatmentsScreen extends ConsumerStatefulWidget {
  const TreatmentsScreen({super.key});
  @override
  ConsumerState<TreatmentsScreen> createState() => _TreatmentsScreenState();
}

class _TreatmentsScreenState extends ConsumerState<TreatmentsScreen> {
  String _status = '';
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Treatments'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Treatments'),
              Tab(text: 'Treatment plans'),
            ],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () async {
            await context.push('/treatments/new');
            setState(() => _version++);
          },
          icon: const Icon(Icons.add),
          label: const Text('Treatment'),
        ),
        body: TabBarView(
          children: [
            MaxWidth(
              child: Column(
                children: [
                  SearchBox(
                    hint: 'Patient name or ID',
                    onChanged: (v) => setState(() => _q = v),
                  ),
                  SizedBox(
                    height: 44,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      children: [
                        for (final s in [
                          '',
                          'PLANNED',
                          'IN_PROGRESS',
                          'COMPLETED',
                          'CANCELLED',
                        ])
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(s.isEmpty ? 'All' : humanize(s)),
                              selected: _status == s,
                              onSelected: (_) => setState(() => _status = s),
                            ),
                          ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: PagedList(
                      key: ValueKey('$_q|$_status|$_version'),
                      emptyIcon: Icons.healing,
                      emptyText: 'No treatments',
                      fetch: (page) async {
                        final r = await api.get(
                          '/api/treatments',
                          query: {
                            'page': page,
                            'limit': 20,
                            'status': _status,
                            'search': _q,
                          },
                        );
                        return (listFrom(r, ['treatments']), totalPagesFrom(r));
                      },
                      itemBuilder: (c, t) => ListTile(
                        leading: const CircleAvatar(
                          child: Icon(Icons.healing, size: 20),
                        ),
                        title: Text(t.m('procedure').s('name', 'Treatment')),
                        subtitle: Text(
                          '${personName(t.m('patient'))} · ${t.s('treatmentNo')}'
                          '${t.sn('toothNumbers') != null ? ' · Teeth ${t.s('toothNumbers')}' : ''}\n'
                          '${Fmt.date(t.d('createdAt'))} · ${Fmt.money(t['cost'])}',
                        ),
                        isThreeLine: true,
                        trailing: StatusChip(t.s('status')),
                        onTap: () => context.go('/treatments/${t.s('id')}'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            MaxWidth(
              child: PagedList(
                emptyIcon: Icons.assignment_outlined,
                emptyText: 'No treatment plans',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/treatment-plans',
                    query: {'page': page, 'limit': 20},
                  );
                  return (
                    listFrom(r, ['treatmentPlans', 'plans']),
                    totalPagesFrom(r),
                  );
                },
                itemBuilder: (c, p) => ListTile(
                  leading: const CircleAvatar(
                    child: Icon(Icons.assignment_outlined, size: 20),
                  ),
                  title: Text(p.s('title', p.s('planNumber'))),
                  subtitle: Text(
                    '${personName(p.m('patient'))} · ${p.s('planNumber')}\n'
                    'Estimated ${Fmt.money(p['estimatedCost'])} · ${p.l('items').length} items',
                  ),
                  isThreeLine: true,
                  trailing: StatusChip(p.s('status')),
                  onTap: () => context.go('/patients/${p.s('patientId')}'),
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

final treatmentProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = asMap(await ref.read(apiProvider).get('/api/treatments/$id'));
  return r.containsKey('treatment')
      ? r.m('treatment')
      : (r.containsKey('data') ? r.m('data') : r);
});

class TreatmentDetailScreen extends ConsumerWidget {
  const TreatmentDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Treatment')),
      body: AsyncBody(
        value: ref.watch(treatmentProvider(id)),
        onRetry: () => ref.invalidate(treatmentProvider(id)),
        data: (t) {
          final status = t.s('status');
          return ListView(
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
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  t.m('procedure').s('name', 'Treatment'),
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium,
                                ),
                              ),
                              StatusChip(status),
                            ],
                          ),
                          const SizedBox(height: 8),
                          InfoRow('Number', t.s('treatmentNo')),
                          InfoRow('Patient', personName(t.m('patient'))),
                          InfoRow(
                            'Doctor',
                            personName(t.m('doctor'), doctor: true),
                          ),
                          InfoRow('Teeth', t.s('toothNumbers')),
                          InfoRow('Cost', Fmt.money(t['cost'])),
                          InfoRow('Complaint', t.s('chiefComplaint')),
                          InfoRow('Diagnosis', t.s('diagnosis')),
                          InfoRow('Findings', t.s('findings')),
                          InfoRow('Procedure notes', t.s('procedureNotes')),
                          InfoRow('Materials', t.s('materialsUsed')),
                          InfoRow('Complications', t.s('complications')),
                          InfoRow('Started', Fmt.dateTime(t.d('startTime'))),
                          InfoRow('Finished', Fmt.dateTime(t.d('endTime'))),
                          if (t.b('followUpRequired'))
                            InfoRow('Follow-up', Fmt.date(t.d('followUpDate'))),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (status == 'PLANNED')
                          FilledButton.icon(
                            icon: const Icon(Icons.play_arrow),
                            label: const Text('Start treatment'),
                            onPressed: () async {
                              if (await runAction(
                                context,
                                () => api.post('/api/treatments/$id/start'),
                                success: 'Treatment started',
                              )) {
                                ref.invalidate(treatmentProvider(id));
                              }
                            },
                          ),
                        if (status == 'PLANNED' || status == 'IN_PROGRESS')
                          FilledButton.icon(
                            icon: const Icon(Icons.check),
                            label: const Text('Complete'),
                            onPressed: () => _complete(context, ref, t),
                          ),
                        OutlinedButton.icon(
                          icon: const Icon(Icons.person),
                          label: const Text('Open patient'),
                          onPressed: () =>
                              context.go('/patients/${t.s('patientId')}'),
                        ),
                      ],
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

  Future<void> _complete(BuildContext context, WidgetRef ref, Json t) async {
    final notes = TextEditingController(text: t.s('procedureNotes'));
    final materials = TextEditingController(text: t.s('materialsUsed'));
    var followUp = false;
    DateTime? followDate;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) => AlertDialog(
          title: const Text('Complete treatment'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: notes,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Procedure notes',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: materials,
                  decoration: const InputDecoration(
                    labelText: 'Materials used',
                  ),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: followUp,
                  title: const Text('Follow-up needed'),
                  onChanged: (v) => set(() => followUp = v ?? false),
                ),
                if (followUp)
                  OutlinedButton(
                    onPressed: () async {
                      final d = await showDatePicker(
                        context: ctx,
                        initialDate: DateTime.now().add(
                          const Duration(days: 7),
                        ),
                        firstDate: DateTime.now(),
                        lastDate: DateTime(2035),
                      );
                      if (d != null) set(() => followDate = d);
                    },
                    child: Text(
                      followDate == null
                          ? 'Follow-up date'
                          : Fmt.date(followDate),
                    ),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Back'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Complete'),
            ),
          ],
        ),
      ),
    );
    if (ok != true || !context.mounted) return;
    final done = await runAction(
      context,
      () => ref.read(apiProvider).post('/api/treatments/$id/complete', {
        'procedureNotes': notes.text.trim(),
        'materialsUsed': materials.text.trim(),
        'followUpRequired': followUp,
        if (followDate != null) 'followUpDate': Fmt.apiDate(followDate!),
      }),
      success: 'Treatment completed',
    );
    if (done) ref.invalidate(treatmentProvider(id));
  }
}

// ---------------------------------------------------------------- form

class TreatmentFormScreen extends ConsumerStatefulWidget {
  const TreatmentFormScreen({
    super.key,
    this.patientId,
    this.patientName,
    this.appointmentId,
  });
  final String? patientId;
  final String? patientName;
  final String? appointmentId;

  @override
  ConsumerState<TreatmentFormScreen> createState() =>
      _TreatmentFormScreenState();
}

class _TreatmentFormScreenState extends ConsumerState<TreatmentFormScreen> {
  String? _patientId;
  String? _patientName;
  String? _doctorId;
  Json? _procedure;
  final _teeth = TextEditingController();
  final _complaint = TextEditingController();
  final _diagnosis = TextEditingController();
  final _findings = TextEditingController();
  final _cost = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _patientId = widget.patientId;
    _patientName = widget.patientName;
    final s = ref.read(sessionProvider);
    if (s.role == Role.doctor) _doctorId = s.staffId;
  }

  @override
  void dispose() {
    for (final c in [_teeth, _complaint, _diagnosis, _findings, _cost]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_patientId == null || _procedure == null || _doctorId == null) {
      showSnack(
        context,
        'Choose a patient, a procedure and a doctor',
        error: true,
      );
      return;
    }
    setState(() => _busy = true);
    String? newId;
    final ok = await runAction(context, () async {
      final r = asMap(
        await ref.read(apiProvider).post('/api/treatments', {
          'patientId': _patientId,
          'procedureId': _procedure!.s('id'),
          'doctorId': _doctorId,
          'appointmentId': ?widget.appointmentId,
          if (_teeth.text.trim().isNotEmpty) 'toothNumbers': _teeth.text.trim(),
          if (_complaint.text.trim().isNotEmpty)
            'chiefComplaint': _complaint.text.trim(),
          if (_diagnosis.text.trim().isNotEmpty)
            'diagnosis': _diagnosis.text.trim(),
          if (_findings.text.trim().isNotEmpty)
            'findings': _findings.text.trim(),
          'cost': num.tryParse(_cost.text.trim()) ?? _procedure!.n('basePrice'),
        }),
      );
      newId = r.sn('id') ?? r.m('treatment').sn('id') ?? r.m('data').sn('id');
    }, success: 'Treatment added');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) context.go(newId != null ? '/treatments/$newId' : '/treatments');
  }

  @override
  Widget build(BuildContext context) {
    final procedures = ref.watch(proceduresProvider);
    final doctors = ref.watch(doctorsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('New treatment')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 640,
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
                const SectionTitle('Procedure'),
                AsyncBody(
                  value: procedures,
                  data: (list) => Autocomplete<Json>(
                    displayStringForOption: (p) =>
                        '${p.s('name')} · ${Fmt.money(p['basePrice'])}',
                    optionsBuilder: (v) {
                      final q = v.text.toLowerCase();
                      return list.where(
                        (p) =>
                            p.s('name').toLowerCase().contains(q) ||
                            p.s('code').toLowerCase().contains(q),
                      );
                    },
                    onSelected: (p) => setState(() {
                      _procedure = p;
                      _cost.text = p.n('basePrice').toString();
                    }),
                    fieldViewBuilder: (c, ctrl, focus, onSubmit) => TextField(
                      controller: ctrl,
                      focusNode: focus,
                      decoration: const InputDecoration(
                        labelText: 'Search procedure',
                        prefixIcon: Icon(Icons.search),
                      ),
                    ),
                  ),
                ),
                const SectionTitle('Doctor'),
                AsyncBody(
                  value: doctors,
                  data: (list) => DropdownButtonFormField<String>(
                    initialValue: list.any((d) => d.s('id') == _doctorId)
                        ? _doctorId
                        : null,
                    decoration: const InputDecoration(labelText: 'Doctor'),
                    items: [
                      for (final d in list)
                        DropdownMenuItem(
                          value: d.s('id'),
                          child: Text(personName(d, doctor: true)),
                        ),
                    ],
                    onChanged: (v) => setState(() => _doctorId = v),
                  ),
                ),
                const SectionTitle('Clinical details'),
                TextField(
                  controller: _teeth,
                  decoration: const InputDecoration(
                    labelText: 'Teeth (FDI, e.g. 16,17)',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _complaint,
                  decoration: const InputDecoration(
                    labelText: 'Chief complaint',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _diagnosis,
                  decoration: const InputDecoration(labelText: 'Diagnosis'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _findings,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Findings'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _cost,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'Cost (${Fmt.currency})',
                  ),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Save treatment'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
