import 'package:fl_chart/fl_chart.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

final dashboardProvider = FutureProvider.autoDispose<Json>((ref) async {
  final r = await ref.read(apiProvider).get('/api/dashboard/stats');
  return asMap(asMap(r)['data']);
});

final todayAppointmentsProvider = FutureProvider.autoDispose<List<Json>>((ref) async {
  final r = await ref.read(apiProvider).get('/api/appointments/today');
  return listFrom(r, ['appointments']);
});

class DashboardScreen extends ConsumerWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final stats = ref.watch(dashboardProvider);
    final today = ref.watch(todayAppointmentsProvider);
    final unread = ref.watch(unreadCountProvider).value ?? 0;
    final clinic = ref.watch(clinicProvider).value;

    Future<void> reload() async {
      ref.invalidate(dashboardProvider);
      ref.invalidate(todayAppointmentsProvider);
      ref.invalidate(unreadCountProvider);
      await ref.read(dashboardProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Hello, ${session.name.split(' ').first}'),
          Text(clinic?.s('name', session.hospitalName) ?? session.hospitalName,
              style: Theme.of(context).textTheme.bodySmall),
        ]),
        actions: [
          IconButton(icon: const Icon(Icons.search), onPressed: () => context.go('/search')),
          IconButton(
            icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.notifications_outlined)),
            onPressed: () => context.go('/notifications'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: AsyncBody(
          value: stats,
          onRetry: reload,
          data: (data) => ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                width: 1100,
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  _Kpis(overview: data.m('overview'), showMoney: session.can(Area.billing) || session.can(Area.reports)),
                  const SizedBox(height: 8),
                  _QuickActions(session: session),
                  SectionTitle("Today's appointments",
                      trailing: TextButton(onPressed: () => context.go('/appointments'), child: const Text('See all'))),
                  AsyncBody(
                    value: today,
                    data: (list) => list.isEmpty
                        ? const CardBox(child: Text('No appointments today'))
                        : Card(
                            child: Column(children: [
                              for (final a in list) _ApptTile(a: a),
                            ]),
                          ),
                  ),
                  _Charts(charts: data.m('charts'), showMoney: session.can(Area.billing) || session.can(Area.reports)),
                  _Upcoming(list: data.m('recentActivity').l('upcomingAppointments')),
                  if (session.can(Area.inventory)) _LowStock(list: data.m('recentActivity').l('lowStockItems')),
                ]),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Kpis extends StatelessWidget {
  const _Kpis({required this.overview, required this.showMoney});
  final Json overview;
  final bool showMoney;

  @override
  Widget build(BuildContext context) {
    final cards = <Widget>[
      _Kpi('Patients', '${overview.i('totalPatients')}', '+${overview.i('newPatientsThisMonth')} this month',
          Icons.people, Colors.indigo),
      _Kpi("Today's appointments", '${overview.i('todayAppointments')}',
          '${overview.i('completedAppointmentsToday')} done · ${overview.i('pendingAppointmentsToday')} waiting',
          Icons.event_available, Colors.teal),
      if (showMoney)
        _Kpi("Today's revenue", Fmt.money(overview['todayRevenue']),
            'Month: ${Fmt.money(overview['thisMonthRevenue'])}', Icons.payments, Colors.green),
      if (showMoney)
        _Kpi('Pending payments', Fmt.money(overview['pendingPayments']),
            '${overview.i('pendingAppointments')} appointments pending', Icons.hourglass_bottom, Colors.orange),
    ];
    return LayoutBuilder(builder: (context, c) {
      final cols = c.maxWidth > 900 ? 4 : 2;
      final w = (c.maxWidth - (cols - 1) * 12) / cols;
      return Wrap(spacing: 12, runSpacing: 12, children: [for (final k in cards) SizedBox(width: w, child: k)]);
    });
  }
}

class _Kpi extends StatelessWidget {
  const _Kpi(this.label, this.value, this.sub, this.icon, this.color);
  final String label, value, sub;
  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final tt = Theme.of(context).textTheme;
    return CardBox(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          CircleAvatar(radius: 16, backgroundColor: color.withValues(alpha: 0.12), child: Icon(icon, size: 18, color: color)),
          const SizedBox(width: 8),
          Expanded(child: Text(label, style: tt.labelMedium, maxLines: 2)),
        ]),
        const SizedBox(height: 10),
        FittedBox(fit: BoxFit.scaleDown, child: Text(value, style: tt.headlineSmall?.copyWith(fontWeight: FontWeight.bold))),
        Text(sub, style: tt.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
      ]),
    );
  }
}

class _QuickActions extends StatelessWidget {
  const _QuickActions({required this.session});
  final Session session;

  @override
  Widget build(BuildContext context) {
    final actions = <(String, IconData, String)>[
      ('New appointment', Icons.add_alarm, '/appointments/new'),
      ('New patient', Icons.person_add_alt, '/patients/new'),
      if (session.can(Area.billing)) ('New invoice', Icons.post_add, '/billing/new'),
      if (session.can(Area.prescriptions)) ('Prescription', Icons.medication, '/prescriptions/new'),
    ];
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final a in actions) ActionChip(avatar: Icon(a.$2, size: 18), label: Text(a.$1), onPressed: () => context.go(a.$3)),
    ]);
  }
}

class _ApptTile extends StatelessWidget {
  const _ApptTile({required this.a});
  final Json a;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: SizedBox(
        width: 64,
        child: Text(Fmt.hhmm(a.s('scheduledTime')), style: const TextStyle(fontWeight: FontWeight.w600)),
      ),
      title: Text(personName(a.m('patient'))),
      subtitle: Text('${humanize(a.s('appointmentType'))} · ${personName(a.m('doctor'), doctor: true)}'),
      trailing: StatusChip(a.s('status')),
      onTap: () => context.go('/appointments/${a.s('id')}'),
    );
  }
}

class _Charts extends StatelessWidget {
  const _Charts({required this.charts, required this.showMoney});
  final Json charts;
  final bool showMoney;

  @override
  Widget build(BuildContext context) {
    final byStatus = charts.l('appointmentsByStatus');
    final months = charts.l('last6MonthsRevenue');
    final cs = Theme.of(context).colorScheme;
    final children = <Widget>[];

    if (byStatus.isNotEmpty) {
      final maxY = byStatus.map((e) => e.n('count')).fold<num>(0, (a, b) => a > b ? a : b).toDouble();
      children.add(_ChartCard(
        title: 'Appointments by status (this month)',
        child: BarChart(BarChartData(
          maxY: maxY + 1,
          gridData: const FlGridData(show: false),
          borderData: FlBorderData(show: false),
          titlesData: FlTitlesData(
            topTitles: const AxisTitles(),
            rightTitles: const AxisTitles(),
            leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 28, interval: 1)),
            bottomTitles: AxisTitles(
              sideTitles: SideTitles(
                showTitles: true,
                reservedSize: 34,
                getTitlesWidget: (v, meta) {
                  final i = v.toInt();
                  if (i < 0 || i >= byStatus.length) return const SizedBox();
                  return Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(_shortStatus(byStatus[i].s('status')), style: const TextStyle(fontSize: 10)),
                  );
                },
              ),
            ),
          ),
          barGroups: [
            for (var i = 0; i < byStatus.length; i++)
              BarChartGroupData(x: i, barRods: [
                BarChartRodData(
                  toY: byStatus[i].n('count').toDouble(),
                  color: statusColor(byStatus[i].s('status'), cs),
                  width: 18,
                  borderRadius: BorderRadius.circular(4),
                ),
              ]),
          ],
        )),
      ));
    }

    if (showMoney && months.isNotEmpty) {
      children.add(_ChartCard(
        title: 'Revenue, last 6 months',
        child: LineChart(LineChartData(
          gridData: const FlGridData(show: false),
          borderData: FlBorderData(show: false),
          titlesData: FlTitlesData(
            topTitles: const AxisTitles(),
            rightTitles: const AxisTitles(),
            leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 48)),
            bottomTitles: AxisTitles(
              sideTitles: SideTitles(
                showTitles: true,
                interval: 1,
                getTitlesWidget: (v, meta) {
                  final i = v.toInt();
                  if (i < 0 || i >= months.length) return const SizedBox();
                  return Text(months[i].s('month'), style: const TextStyle(fontSize: 10));
                },
              ),
            ),
          ),
          lineBarsData: [
            LineChartBarData(
              isCurved: true,
              color: cs.primary,
              barWidth: 3,
              belowBarData: BarAreaData(show: true, color: cs.primary.withValues(alpha: 0.12)),
              spots: [for (var i = 0; i < months.length; i++) FlSpot(i.toDouble(), months[i].n('revenue').toDouble())],
            ),
          ],
        )),
      ));
    }

    if (children.isEmpty) return const SizedBox();
    return LayoutBuilder(builder: (context, c) {
      final two = c.maxWidth > 800 && children.length == 2;
      return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: two
            ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: children[0]),
                const SizedBox(width: 12),
                Expanded(child: children[1]),
              ])
            : Column(children: [
                for (final w in children) Padding(padding: const EdgeInsets.only(bottom: 12), child: w),
              ]),
      );
    });
  }
}

class _ChartCard extends StatelessWidget {
  const _ChartCard({required this.title, required this.child});
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return CardBox(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 16),
        SizedBox(height: 200, child: child),
      ]),
    );
  }
}

class _Upcoming extends StatelessWidget {
  const _Upcoming({required this.list});
  final List<Json> list;

  @override
  Widget build(BuildContext context) {
    if (list.isEmpty) return const SizedBox();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionTitle('Upcoming'),
      Card(
        child: Column(children: [
          for (final a in list)
            ListTile(
              leading: const Icon(Icons.schedule),
              title: Text(a.s('patientName')),
              subtitle: Text('${Fmt.date(Fmt.calendarDay(a['date']))} · ${Fmt.hhmm(a.s('time'))} · ${a.s('doctorName')}'),
              trailing: StatusChip(a.s('status')),
              onTap: () => context.go('/appointments/${a.s('id')}'),
            ),
        ]),
      ),
    ]);
  }
}

class _LowStock extends StatelessWidget {
  const _LowStock({required this.list});
  final List<Json> list;

  @override
  Widget build(BuildContext context) {
    if (list.isEmpty) return const SizedBox();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionTitle('Low stock',
          trailing: TextButton(onPressed: () => context.go('/inventory'), child: const Text('Inventory'))),
      Card(
        child: Column(children: [
          for (final i in list)
            ListTile(
              leading: Icon(Icons.warning_amber, color: i.n('currentStock') == 0 ? Colors.red : Colors.orange),
              title: Text(i.s('name')),
              trailing: Text('${i.n('currentStock')} / ${i.n('minimumStock')} ${i.s('unit')}'),
            ),
        ]),
      ),
    ]);
  }
}

String _shortStatus(String s) => switch (s) {
      'SCHEDULED' => 'Sched.',
      'CONFIRMED' => 'Conf.',
      'CHECKED_IN' => 'Arrived',
      'IN_PROGRESS' => 'In chair',
      'COMPLETED' => 'Done',
      'CANCELLED' => 'Cancel',
      'NO_SHOW' => 'No-show',
      'RESCHEDULED' => 'Moved',
      _ => humanize(s),
    };
