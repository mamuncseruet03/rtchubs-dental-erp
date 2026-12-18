import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const appointmentStatuses = [
  'SCHEDULED',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'RESCHEDULED',
];

class AppointmentsScreen extends ConsumerStatefulWidget {
  const AppointmentsScreen({super.key});
  @override
  ConsumerState<AppointmentsScreen> createState() => _AppointmentsScreenState();
}

class _AppointmentsScreenState extends ConsumerState<AppointmentsScreen> {
  DateTime _day = DateUtils.dateOnly(DateTime.now());
  bool _allDays = false;
  String _status = '';
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    final weekStart = _day.subtract(Duration(days: _day.weekday - 1));
    final key = '$_day|$_allDays|$_status|$_q|$_version';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Appointments'),
        actions: [
          IconButton(
            tooltip: 'Pick a date',
            icon: const Icon(Icons.calendar_month),
            onPressed: () async {
              final d = await showDatePicker(
                context: context,
                initialDate: _day,
                firstDate: DateTime(2020),
                lastDate: DateTime(2035),
              );
              if (d != null) {
                setState(() {
                  _day = d;
                  _allDays = false;
                });
              }
            },
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await context.push('/appointments/new');
          setState(() => _version++);
        },
        icon: const Icon(Icons.add),
        label: const Text('Book'),
      ),
      body: MaxWidth(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(
                    value: false,
                    label: Text('By day'),
                    icon: Icon(Icons.today),
                  ),
                  ButtonSegment(
                    value: true,
                    label: Text('All'),
                    icon: Icon(Icons.list),
                  ),
                ],
                selected: {_allDays},
                onSelectionChanged: (s) => setState(() => _allDays = s.first),
              ),
            ),
            if (!_allDays)
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
                child: Row(
                  children: [
                    IconButton(
                      icon: const Icon(Icons.chevron_left),
                      onPressed: () => setState(
                        () => _day = _day.subtract(const Duration(days: 7)),
                      ),
                    ),
                    for (var i = 0; i < 7; i++)
                      _dayChip(weekStart.add(Duration(days: i))),
                    IconButton(
                      icon: const Icon(Icons.chevron_right),
                      onPressed: () => setState(
                        () => _day = _day.add(const Duration(days: 7)),
                      ),
                    ),
                  ],
                ),
              )
            else
              SearchBox(
                hint: 'Patient name, phone or appointment no.',
                onChanged: (v) => setState(() => _q = v),
              ),
            SizedBox(
              height: 48,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: const Text('All statuses'),
                      selected: _status.isEmpty,
                      onSelected: (_) => setState(() => _status = ''),
                    ),
                  ),
                  for (final s in appointmentStatuses)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(humanize(s)),
                        selected: _status == s,
                        onSelected: (_) => setState(() => _status = s),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: PagedList(
                key: ValueKey(key),
                emptyIcon: Icons.event_busy,
                emptyText: _allDays
                    ? 'No appointments'
                    : 'No appointments on ${Fmt.date(_day)}',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/appointments',
                    query: {
                      'page': page,
                      'limit': 30,
                      'status': _status,
                      'search': _q,
                      if (!_allDays) 'date': Fmt.apiDate(_day),
                    },
                  );
                  final items = listFrom(r, ['appointments']);
                  if (!_allDays)
                    items.sort(
                      (a, b) =>
                          a.s('scheduledTime').compareTo(b.s('scheduledTime')),
                    );
                  return (items, totalPagesFrom(r));
                },
                itemBuilder: (c, a) =>
                    AppointmentTile(a: a, showDate: _allDays),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _dayChip(DateTime d) {
    final selected = DateUtils.isSameDay(d, _day);
    final today = DateUtils.isSameDay(d, DateTime.now());
    final cs = Theme.of(context).colorScheme;
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => setState(() => _day = d),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(
            color: selected ? cs.primary : null,
            borderRadius: BorderRadius.circular(12),
            border: today && !selected ? Border.all(color: cs.primary) : null,
          ),
          child: Column(
            children: [
              Text(
                DateFormat('EEE').format(d),
                style: TextStyle(
                  fontSize: 11,
                  color: selected ? cs.onPrimary : cs.onSurfaceVariant,
                ),
              ),
              Text(
                '${d.day}',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  color: selected ? cs.onPrimary : null,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class AppointmentTile extends StatelessWidget {
  const AppointmentTile({super.key, required this.a, this.showDate = false});
  final Json a;
  final bool showDate;

  @override
  Widget build(BuildContext context) {
    final when = showDate
        ? '${Fmt.dateShort(Fmt.calendarDay(a['scheduledDate']))}\n${Fmt.hhmm(a.s('scheduledTime'))}'
        : Fmt.hhmm(a.s('scheduledTime'));
    return ListTile(
      leading: SizedBox(
        width: 64,
        child: Text(when, style: const TextStyle(fontWeight: FontWeight.w600)),
      ),
      title: Text(personName(a.m('patient'))),
      subtitle: Text(
        '${humanize(a.s('appointmentType'))} · ${personName(a.m('doctor'), doctor: true)}'
        '${a.sn('chiefComplaint') != null ? '\n${a.s('chiefComplaint')}' : ''}',
      ),
      isThreeLine: a.sn('chiefComplaint') != null,
      trailing: StatusChip(a.s('status')),
      onTap: () => context.go('/appointments/${a.s('id')}'),
    );
  }
}
