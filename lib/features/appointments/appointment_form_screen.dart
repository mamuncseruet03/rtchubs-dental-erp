import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';
import '../dashboard/dashboard_screen.dart';

final _slotsProvider = FutureProvider.autoDispose
    .family<List<Json>, (String, String)>((ref, k) async {
      final r = await ref
          .read(apiProvider)
          .get(
            '/api/appointments/slots',
            query: {'doctorId': k.$1, 'date': k.$2},
          );
      final m = asMap(r);
      if (m['available'] == false) return const [];
      return m.l('slots');
    });

class AppointmentFormScreen extends ConsumerStatefulWidget {
  const AppointmentFormScreen({super.key, this.patientId, this.patientName});
  final String? patientId;
  final String? patientName;

  @override
  ConsumerState<AppointmentFormScreen> createState() =>
      _AppointmentFormScreenState();
}

class _AppointmentFormScreenState extends ConsumerState<AppointmentFormScreen> {
  String? _patientId;
  String? _patientName;
  String? _doctorId;
  DateTime _date = DateUtils.dateOnly(DateTime.now());
  String? _time;
  String _type = 'CONSULTATION';
  String _priority = 'NORMAL';
  int _duration = 30;
  final _complaint = TextEditingController();
  final _notes = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _patientId = widget.patientId;
    _patientName = widget.patientName;
  }

  @override
  void dispose() {
    _complaint.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_patientId == null || _doctorId == null || _time == null) {
      showSnack(context, 'Choose a patient, a doctor and a time', error: true);
      return;
    }
    setState(() => _busy = true);
    String? newId;
    final ok = await runAction(context, () async {
      final r = asMap(
        await ref.read(apiProvider).post('/api/appointments', {
          'patientId': _patientId,
          'doctorId': _doctorId,
          'scheduledDate': Fmt.apiDate(_date),
          'scheduledTime': _time,
          'duration': _duration,
          'appointmentType': _type,
          'priority': _priority,
          if (_complaint.text.trim().isNotEmpty)
            'chiefComplaint': _complaint.text.trim(),
          if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        }),
      );
      newId = r.sn('id');
    }, success: 'Appointment booked');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      ref.invalidate(todayAppointmentsProvider);
      ref.invalidate(dashboardProvider);
      if (newId != null) {
        context.go('/appointments/$newId');
      } else {
        context.go('/appointments');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final doctors = ref.watch(doctorsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Book appointment')),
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
                const SectionTitle('Doctor'),
                AsyncBody(
                  value: doctors,
                  data: (list) {
                    if (_doctorId == null && list.length == 1) {
                      WidgetsBinding.instance.addPostFrameCallback(
                        (_) => setState(() => _doctorId = list.first.s('id')),
                      );
                    }
                    return DropdownButtonFormField<String>(
                      key: ValueKey(_doctorId),
                      initialValue: _doctorId,
                      decoration: const InputDecoration(labelText: 'Doctor'),
                      items: [
                        for (final d in list)
                          DropdownMenuItem(
                            value: d.s('id'),
                            child: Text(
                              '${personName(d, doctor: true)}${d.sn('specialization') != null ? ' · ${d.s('specialization')}' : ''}',
                            ),
                          ),
                      ],
                      onChanged: (v) => setState(() {
                        _doctorId = v;
                        _time = null;
                      }),
                    );
                  },
                ),
                const SectionTitle('Date and time'),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(44),
                  ),
                  icon: const Icon(Icons.event),
                  label: Text(Fmt.date(_date)),
                  onPressed: () async {
                    final d = await showDatePicker(
                      context: context,
                      initialDate: _date,
                      firstDate: DateUtils.dateOnly(DateTime.now()),
                      lastDate: DateTime(2035),
                    );
                    if (d != null) {
                      setState(() {
                        _date = d;
                        _time = null;
                      });
                    }
                  },
                ),
                const SizedBox(height: 12),
                if (_doctorId == null)
                  const Text('Choose a doctor to see free times.')
                else
                  Consumer(
                    builder: (context, ref, _) {
                      final slots = ref.watch(
                        _slotsProvider((_doctorId!, Fmt.apiDate(_date))),
                      );
                      return AsyncBody(
                        value: slots,
                        data: (list) {
                          if (list.isEmpty)
                            return const Text(
                              'No free times on this day (closed or holiday).',
                            );
                          return Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final s in list)
                                ChoiceChip(
                                  label: Text(Fmt.hhmm(s.s('time'))),
                                  selected: _time == s.s('time'),
                                  onSelected: s.b('available')
                                      ? (_) =>
                                            setState(() => _time = s.s('time'))
                                      : null,
                                ),
                            ],
                          );
                        },
                      );
                    },
                  ),
                const SectionTitle('Details'),
                DropdownButtonFormField<String>(
                  initialValue: _type,
                  decoration: const InputDecoration(labelText: 'Type'),
                  items: [
                    for (final t in [
                      'CONSULTATION',
                      'PROCEDURE',
                      'FOLLOW_UP',
                      'EMERGENCY',
                      'CHECK_UP',
                    ])
                      DropdownMenuItem(value: t, child: Text(humanize(t))),
                  ],
                  onChanged: (v) => setState(() => _type = v!),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        initialValue: _duration,
                        decoration: const InputDecoration(
                          labelText: 'Duration',
                        ),
                        items: [
                          for (final d in [15, 30, 45, 60, 90, 120])
                            DropdownMenuItem(value: d, child: Text('$d min')),
                        ],
                        onChanged: (v) => setState(() => _duration = v!),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _priority,
                        decoration: const InputDecoration(
                          labelText: 'Priority',
                        ),
                        items: [
                          for (final p in ['LOW', 'NORMAL', 'HIGH', 'URGENT'])
                            DropdownMenuItem(
                              value: p,
                              child: Text(humanize(p)),
                            ),
                        ],
                        onChanged: (v) => setState(() => _priority = v!),
                      ),
                    ),
                  ],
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
                  controller: _notes,
                  decoration: const InputDecoration(labelText: 'Notes'),
                  maxLines: 2,
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Book appointment'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
