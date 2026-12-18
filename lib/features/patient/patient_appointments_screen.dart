import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';
import 'patient_home_screen.dart';
import 'patient_notifications.dart';
import 'patient_providers.dart';

class PatientAppointmentsScreen extends ConsumerWidget {
  const PatientAppointmentsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My visits'),
          actions: const [NotificationBell()],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Upcoming'),
              Tab(text: 'Past'),
            ],
          ),
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () => context.go('/p/appointments/book'),
          icon: const Icon(Icons.add),
          label: const Text('Book visit'),
        ),
        body: const TabBarView(
          children: [
            _List(filter: 'upcoming'),
            _List(filter: 'past'),
          ],
        ),
      ),
    );
  }
}

class _List extends ConsumerWidget {
  const _List({required this.filter});
  final String filter;

  Future<void> _cancel(BuildContext context, WidgetRef ref, Json a) async {
    if (!await confirm(
      context,
      'Cancel this visit?',
      'You can book another time afterwards.',
      ok: 'Cancel visit',
    ))
      return;
    if (!context.mounted) return;
    final ok = await runAction(
      context,
      () => ref.read(patientApiProvider).patch(
        '/api/patient-portal/appointments/${a.s('id')}',
        {'action': 'cancel'},
      ),
      success: 'Visit cancelled',
    );
    if (ok) {
      ref.invalidate(patientAppointmentsProvider('upcoming'));
      ref.invalidate(patientAppointmentsProvider('past'));
      ref.invalidate(patientDashboardProvider);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientAppointmentsProvider(filter));
    Future<void> reload() async {
      ref.invalidate(patientAppointmentsProvider(filter));
      await ref.read(patientAppointmentsProvider(filter).future);
    }

    return RefreshIndicator(
      onRefresh: reload,
      child: AsyncBody(
        value: value,
        onRetry: reload,
        data: (list) {
          if (list.isEmpty) {
            return ListView(
              children: [
                SizedBox(
                  height: 360,
                  child: EmptyState(
                    icon: Icons.event_busy_outlined,
                    text: filter == 'upcoming'
                        ? 'No upcoming visits.\nTap "Book visit" to schedule one.'
                        : 'No past visits yet.',
                  ),
                ),
              ],
            );
          }
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
            children: [
              MaxWidth(
                width: 700,
                child: Column(
                  children: [
                    for (final a in list)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Card(
                          child: Column(
                            children: [
                              AppointmentTile(a: a),
                              if (a.sn('chiefComplaint') != null)
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    16,
                                    0,
                                    16,
                                    8,
                                  ),
                                  child: Align(
                                    alignment: Alignment.centerLeft,
                                    child: Text(
                                      'Reason: ${a.s('chiefComplaint')}',
                                    ),
                                  ),
                                ),
                              if ([
                                'SCHEDULED',
                                'CONFIRMED',
                              ].contains(a.s('status')))
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: Padding(
                                    padding: const EdgeInsets.only(
                                      right: 8,
                                      bottom: 6,
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        TextButton.icon(
                                          onPressed: () => context.go(
                                            '/p/appointments/book',
                                            extra: a,
                                          ),
                                          icon: const Icon(
                                            Icons.edit_calendar_outlined,
                                            size: 18,
                                          ),
                                          label: const Text('Reschedule'),
                                        ),
                                        TextButton.icon(
                                          onPressed: () =>
                                              _cancel(context, ref, a),
                                          icon: const Icon(
                                            Icons.cancel_outlined,
                                            size: 18,
                                          ),
                                          label: const Text('Cancel'),
                                          style: TextButton.styleFrom(
                                            foregroundColor: Theme.of(context)
                                                .colorScheme
                                                .error,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                            ],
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
    );
  }
}

/// Book a visit: pick a doctor, a day, then a free time slot.
class PatientBookScreen extends ConsumerStatefulWidget {
  const PatientBookScreen({super.key, this.reschedule});

  /// When set, an existing visit is moved instead of a new one booked.
  final Json? reschedule;
  @override
  ConsumerState<PatientBookScreen> createState() => _PatientBookScreenState();
}

class _PatientBookScreenState extends ConsumerState<PatientBookScreen> {
  String? _doctorId;
  late DateTime _date = DateTime.now();
  String? _time;
  String _type = 'CONSULTATION';
  final _reason = TextEditingController();
  bool _busy = false;

  bool get _resched => widget.reschedule != null;

  @override
  void initState() {
    super.initState();
    if (_resched) _doctorId = widget.reschedule!.sn('doctorId');
  }

  static const _types = {
    'CONSULTATION': 'Consultation',
    'CHECK_UP': 'Check-up',
    'FOLLOW_UP': 'Follow-up',
    'PROCEDURE': 'Procedure',
    'EMERGENCY': 'Emergency',
  };

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _book() async {
    if (_doctorId == null || _time == null) return;
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      if (_resched) {
        await ref.read(patientApiProvider).patch(
          '/api/patient-portal/appointments/${widget.reschedule!.s('id')}',
          {'action': 'reschedule', 'date': Fmt.apiDate(_date), 'time': _time},
        );
        return;
      }
      await ref.read(patientApiProvider).post(
        '/api/patient-portal/appointments',
        {
          'doctorId': _doctorId,
          'date': Fmt.apiDate(_date),
          'time': _time,
          'type': _type,
          if (_reason.text.trim().isNotEmpty)
            'chiefComplaint': _reason.text.trim(),
        },
      );
    }, success: _resched ? 'Visit moved' : 'Visit booked');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      ref.invalidate(patientAppointmentsProvider('upcoming'));
      ref.invalidate(patientDashboardProvider);
      ref.invalidate(patientNotificationsProvider);
      context.go('/p/appointments');
    }
  }

  @override
  Widget build(BuildContext context) {
    final doctors = ref.watch(patientDoctorsProvider);
    final cs = Theme.of(context).colorScheme;
    final today = DateTime.now();
    final days = [
      for (var i = 0; i < 14; i++)
        DateTime(today.year, today.month, today.day + i),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(_resched ? 'Reschedule visit' : 'Book a visit'),
        leading: BackButton(onPressed: () => context.go('/p/appointments')),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 700,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!_resched) const SectionTitle('1. Choose a doctor'),
                if (!_resched)
                  AsyncBody(
                    value: doctors,
                    onRetry: () => ref.invalidate(patientDoctorsProvider),
                    data: (list) => list.isEmpty
                        ? const CardBox(
                            child: Text(
                              'No doctors are available for booking.',
                            ),
                          )
                        : Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              for (final d in list)
                                ChoiceChip(
                                  avatar: const Icon(
                                    Icons.medical_services_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    personName(d, doctor: true) +
                                        (d.sn('specialization') != null
                                            ? ' · ${d.s('specialization')}'
                                            : ''),
                                  ),
                                  selected: _doctorId == d.s('id'),
                                  onSelected: (_) => setState(() {
                                    _doctorId = d.s('id');
                                    _time = null;
                                  }),
                                ),
                            ],
                          ),
                  ),
                SectionTitle(
                  _resched ? '1. Choose a new day' : '2. Choose a day',
                ),
                SizedBox(
                  height: 78,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: days.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, i) {
                      final d = days[i];
                      final sel =
                          d.year == _date.year &&
                          d.month == _date.month &&
                          d.day == _date.day;
                      return InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => setState(() {
                          _date = d;
                          _time = null;
                        }),
                        child: Container(
                          width: 62,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(14),
                            color: sel ? cs.primary : cs.surface,
                            border: Border.all(
                              color: sel ? cs.primary : cs.outlineVariant,
                            ),
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                [
                                  'Mon',
                                  'Tue',
                                  'Wed',
                                  'Thu',
                                  'Fri',
                                  'Sat',
                                  'Sun',
                                ][d.weekday - 1],
                                style: TextStyle(
                                  fontSize: 12,
                                  color: sel
                                      ? cs.onPrimary
                                      : cs.onSurfaceVariant,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${d.day}',
                                style: TextStyle(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                  color: sel ? cs.onPrimary : cs.onSurface,
                                ),
                              ),
                              Text(
                                Fmt.dateShort(d).split(' ').last,
                                style: TextStyle(
                                  fontSize: 11,
                                  color: sel
                                      ? cs.onPrimary
                                      : cs.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
                SectionTitle(
                  _resched ? '2. Choose a new time' : '3. Choose a time',
                ),
                if (_doctorId == null)
                  const CardBox(
                    child: Text('Pick a doctor first to see free times.'),
                  )
                else
                  _Slots(
                    query: (doctorId: _doctorId!, date: Fmt.apiDate(_date)),
                    selected: _time,
                    onPick: (t) => setState(() => _time = t),
                  ),
                if (!_resched) const SectionTitle('4. Details'),
                if (!_resched)
                  DropdownButtonFormField<String>(
                    initialValue: _type,
                    decoration: const InputDecoration(
                      labelText: 'Type of visit',
                    ),
                    items: [
                      for (final e in _types.entries)
                        DropdownMenuItem(value: e.key, child: Text(e.value)),
                    ],
                    onChanged: (v) => setState(() => _type = v ?? _type),
                  ),
                if (!_resched) const SizedBox(height: 12),
                if (!_resched)
                  TextField(
                    controller: _reason,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Reason (optional)',
                      hintText: 'For example tooth pain',
                    ),
                  ),
                const SizedBox(height: 20),
                FilledButton.icon(
                  onPressed: (_busy || _doctorId == null || _time == null)
                      ? null
                      : _book,
                  icon: _busy
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.check),
                  label: Text(
                    _time == null
                        ? 'Pick a time'
                        : '${_resched ? 'Move to' : 'Confirm for'} ${Fmt.hhmm(_time)}',
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Slots extends ConsumerWidget {
  const _Slots({
    required this.query,
    required this.selected,
    required this.onPick,
  });
  final SlotQuery query;
  final String? selected;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientSlotsProvider(query));
    return AsyncBody(
      value: value,
      onRetry: () => ref.invalidate(patientSlotsProvider(query)),
      data: (d) {
        final slots = d.l('slots').where((s) => s.b('available')).toList();
        if (d['available'] == false || slots.isEmpty) {
          return CardBox(
            child: Text(
              d.sn('reason') ?? 'No free times on this day. Try another day.',
            ),
          );
        }
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final s in slots)
              ChoiceChip(
                label: Text(Fmt.hhmm(s.s('time'))),
                selected: selected == s.s('time'),
                onSelected: (_) => onPick(s.s('time')),
              ),
          ],
        );
      },
    );
  }
}
