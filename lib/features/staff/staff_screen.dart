import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

final _attendanceProvider = FutureProvider.autoDispose<Json>((ref) async {
  return asMap(await ref.read(apiProvider).get('/api/staff/attendance/today'));
});

class StaffScreen extends ConsumerStatefulWidget {
  const StaffScreen({super.key});
  @override
  ConsumerState<StaffScreen> createState() => _StaffScreenState();
}

class _StaffScreenState extends ConsumerState<StaffScreen> {
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Staff'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Attendance today'),
              Tab(text: 'Team'),
              Tab(text: 'Leaves'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _AttendanceTab(),
            MaxWidth(
              child: Column(
                children: [
                  SearchBox(
                    hint: 'Name or employee ID',
                    onChanged: (v) => setState(() => _q = v),
                  ),
                  Expanded(
                    child: PagedList(
                      key: ValueKey('$_q|$_version'),
                      emptyIcon: Icons.badge_outlined,
                      emptyText: 'No staff',
                      fetch: (page) async {
                        final r = await api.get(
                          '/api/staff',
                          query: {'page': page, 'limit': 30, 'search': _q},
                        );
                        return (listFrom(r, ['staff']), totalPagesFrom(r));
                      },
                      itemBuilder: (c, s) => ListTile(
                        leading: CircleAvatar(
                          child: Text(personName(s).characters.first),
                        ),
                        title: Text(personName(s)),
                        subtitle: Text(
                          '${humanize(s.m('user').s('role'))} · ${s.s('employeeId')}'
                          '${s.sn('specialization') != null ? ' · ${s.s('specialization')}' : ''}',
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (!s.b('isActive', true))
                              const StatusChip('INACTIVE'),
                            if (s.sn('phone') != null)
                              IconButton(
                                icon: const Icon(Icons.call),
                                onPressed: () =>
                                    launchUrl(Uri.parse('tel:${s.s('phone')}')),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            MaxWidth(
              child: PagedList(
                emptyIcon: Icons.beach_access_outlined,
                emptyText: 'No leave requests',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/staff/leaves',
                    query: {'page': page, 'limit': 20},
                  );
                  return (listFrom(r, ['leaves']), totalPagesFrom(r));
                },
                itemBuilder: (c, l) => ListTile(
                  leading: const Icon(Icons.beach_access),
                  title: Text(
                    '${personName(l.m('staff'))} · ${humanize(l.s('leaveType'))}',
                  ),
                  subtitle: Text(
                    '${Fmt.date(l.d('startDate'))} – ${Fmt.date(l.d('endDate'))}\n${l.s('reason')}',
                  ),
                  isThreeLine: true,
                  trailing: l.s('status') == 'PENDING'
                      ? Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(
                              tooltip: 'Approve',
                              icon: const Icon(
                                Icons.check_circle,
                                color: Colors.green,
                              ),
                              onPressed: () => _decide(l.s('id'), 'APPROVED'),
                            ),
                            IconButton(
                              tooltip: 'Reject',
                              icon: const Icon(Icons.cancel, color: Colors.red),
                              onPressed: () => _decide(l.s('id'), 'REJECTED'),
                            ),
                          ],
                        )
                      : StatusChip(l.s('status')),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _decide(String id, String status) async {
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/api/staff/leaves/$id', {
        'status': status,
      }),
      success: 'Leave ${humanize(status).toLowerCase()}',
    );
    if (ok) setState(() => _version++);
  }
}

class _AttendanceTab extends ConsumerWidget {
  static const _statuses = [
    'PRESENT',
    'LATE',
    'HALF_DAY',
    'ABSENT',
    'ON_LEAVE',
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AsyncBody(
      value: ref.watch(_attendanceProvider),
      onRetry: () => ref.invalidate(_attendanceProvider),
      data: (d) {
        final sum = d.m('summary');
        final date = d.s('date');
        return RefreshIndicator(
          onRefresh: () async => ref.invalidate(_attendanceProvider),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        Chip(label: Text('Present ${sum.i('present')}')),
                        Chip(label: Text('Late ${sum.i('late')}')),
                        Chip(label: Text('Absent ${sum.i('absent')}')),
                        Chip(label: Text('On leave ${sum.i('onLeave')}')),
                        Chip(label: Text('Not marked ${sum.i('notMarked')}')),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Card(
                      child: Column(
                        children: [
                          for (final s in d.l('staff'))
                            ListTile(
                              title: Text(personName(s)),
                              subtitle: Text(
                                '${humanize(s.m('user').s('role'))}'
                                '${s.sn('clockIn') != null ? ' · In ${Fmt.time(s.d('clockIn'))}' : ''}'
                                '${s.sn('clockOut') != null ? ' · Out ${Fmt.time(s.d('clockOut'))}' : ''}',
                              ),
                              trailing: PopupMenuButton<String>(
                                tooltip: 'Mark attendance',
                                onSelected: (st) async {
                                  final now = DateTime.now()
                                      .toUtc()
                                      .toIso8601String();
                                  final ok = await runAction(
                                    context,
                                    () => ref.read(apiProvider).post(
                                      '/api/staff/attendance',
                                      {
                                        'staffId': s.s('id'),
                                        'date': date.isEmpty
                                            ? Fmt.apiDate(DateTime.now())
                                            : date,
                                        'status': st,
                                        if (st == 'PRESENT' ||
                                            st == 'LATE' ||
                                            st == 'HALF_DAY')
                                          'clockIn': s.sn('clockIn') ?? now,
                                      },
                                    ),
                                    success:
                                        '${personName(s)}: ${humanize(st)}',
                                  );
                                  if (ok) ref.invalidate(_attendanceProvider);
                                },
                                itemBuilder: (_) => [
                                  for (final st in _statuses)
                                    PopupMenuItem(
                                      value: st,
                                      child: Text(humanize(st)),
                                    ),
                                ],
                                child: Padding(
                                  padding: const EdgeInsets.all(8),
                                  child: s.sn('todayStatus') != null
                                      ? StatusChip(s.s('todayStatus'))
                                      : const Chip(label: Text('Mark')),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
