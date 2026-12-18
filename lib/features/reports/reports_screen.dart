import 'package:fl_chart/fl_chart.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const _presets = {
  'today': 'Today',
  'this_week': 'This week',
  'this_month': 'This month',
  'last_month': 'Last month',
  'this_year': 'This year',
};

final _reportProvider = FutureProvider.autoDispose
    .family<Json, (String, String)>((ref, k) async {
      return asMap(
        await ref
            .read(apiProvider)
            .get(
              '/api/reports/analytics',
              query: {'type': k.$1, 'preset': k.$2},
            ),
      );
    });

class ReportsScreen extends ConsumerStatefulWidget {
  const ReportsScreen({super.key});
  @override
  ConsumerState<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends ConsumerState<ReportsScreen> {
  String _preset = 'this_month';

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final tabs = <(String, String)>[
      ('Patients', 'patient'),
      ('Operations', 'operational'),
      ('Clinical', 'clinical'),
      if (session.can(Area.billing) || session.role == Role.admin)
        ('Finance', 'financial'),
    ];
    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Reports'),
          actions: [
            PopupMenuButton<String>(
              initialValue: _preset,
              icon: const Icon(Icons.date_range),
              onSelected: (v) => setState(() => _preset = v),
              itemBuilder: (_) => [
                for (final e in _presets.entries)
                  PopupMenuItem(value: e.key, child: Text(e.value)),
              ],
            ),
          ],
          bottom: TabBar(tabs: [for (final t in tabs) Tab(text: t.$1)]),
        ),
        body: TabBarView(
          children: [
            for (final t in tabs)
              Consumer(
                builder: (context, ref, _) {
                  final key = (t.$2, _preset);
                  return AsyncBody(
                    value: ref.watch(_reportProvider(key)),
                    onRetry: () => ref.invalidate(_reportProvider(key)),
                    data: (d) => ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        MaxWidth(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                _presets[_preset]!,
                                style: Theme.of(context).textTheme.labelLarge,
                              ),
                              const SizedBox(height: 8),
                              ...switch (t.$2) {
                                'patient' => _patient(context, d),
                                'operational' => _ops(d),
                                'clinical' => _clinical(d),
                                _ => _finance(context, d),
                              },
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }

  Widget _stats(List<(String, String)> items) => LayoutBuilder(
    builder: (c, box) {
      final cols = box.maxWidth > 700 ? 4 : 2;
      final w = (box.maxWidth - (cols - 1) * 10) / cols;
      return Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final i in items)
            SizedBox(
              width: w,
              child: CardBox(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(i.$1, style: Theme.of(c).textTheme.labelMedium),
                    const SizedBox(height: 4),
                    FittedBox(
                      child: Text(
                        i.$2,
                        style: Theme.of(c).textTheme.titleLarge
                            ?.copyWith(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      );
    },
  );

  String _pct(dynamic v) => '${(toNum(v) ?? 0).toStringAsFixed(1)}%';

  List<Widget> _patient(BuildContext context, Json d) {
    final demo = d.m('demographics');
    final ages = d.l('ageGroups');
    final colors = [Colors.blue, Colors.pink, Colors.grey];
    final slices = [
      ('Male', demo.n('male')),
      ('Female', demo.n('female')),
      ('Other', demo.n('other')),
    ];
    final total = slices.fold<num>(0, (a, s) => a + s.$2);
    return [
      _stats([
        ('Total patients', '${d.i('totalPatients')}'),
        ('New', '${d.i('newPatients')}'),
        ('Returning', '${d.i('returningPatients')}'),
        ('Retention', _pct(d['retentionRate'])),
      ]),
      if (total > 0) ...[
        const SectionTitle('Gender'),
        CardBox(
          child: SizedBox(
            height: 200,
            child: Row(
              children: [
                Expanded(
                  child: PieChart(
                    PieChartData(
                      sectionsSpace: 2,
                      centerSpaceRadius: 36,
                      sections: [
                        for (var i = 0; i < slices.length; i++)
                          if (slices[i].$2 > 0)
                            PieChartSectionData(
                              value: slices[i].$2.toDouble(),
                              color: colors[i],
                              title: '${slices[i].$2}',
                              titleStyle: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                      ],
                    ),
                  ),
                ),
                Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (var i = 0; i < slices.length; i++)
                      Row(
                        children: [
                          CircleAvatar(radius: 6, backgroundColor: colors[i]),
                          const SizedBox(width: 6),
                          Text(slices[i].$1),
                        ],
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
      if (ages.isNotEmpty) ...[
        const SectionTitle('Age groups'),
        Card(
          child: Column(
            children: [
              for (final a in ages)
                ListTile(
                  title: Text(a.s('label')),
                  trailing: Text('${a.i('count')}'),
                ),
            ],
          ),
        ),
      ],
      if (d.l('acquisitionSources').isNotEmpty) ...[
        const SectionTitle('Where patients come from'),
        Card(
          child: Column(
            children: [
              for (final s in d.l('acquisitionSources'))
                ListTile(
                  title: Text(s.s('source')),
                  trailing: Text('${s.i('count')} · ${_pct(s['percentage'])}'),
                ),
            ],
          ),
        ),
      ],
    ];
  }

  List<Widget> _ops(Json d) => [
    _stats([
      ('Appointments', '${d.i('totalAppointments')}'),
      ('Completed', '${d.i('completedAppointments')}'),
      ('Cancelled', '${d.i('cancelledAppointments')}'),
      ('No-show rate', _pct(d['noShowRate'])),
      ('Chair utilisation', _pct(d['appointmentUtilization'])),
      ('Avg wait', '${d.n('avgWaitTime').round()} min'),
      ('Low stock items', '${d.i('lowStockItems')}'),
    ]),
    if (d.l('staffProductivity').isNotEmpty) ...[
      const SectionTitle('Staff productivity'),
      Card(
        child: Column(
          children: [
            for (final s in d.l('staffProductivity'))
              ListTile(
                title: Text(s.s('name')),
                subtitle: Text(
                  '${humanize(s.s('role'))} · ${s.i('appointmentsHandled')} appointments · ${s.i('treatmentsCompleted')} treatments',
                ),
                trailing: Text(Fmt.money(s['revenue'])),
              ),
          ],
        ),
      ),
    ],
  ];

  List<Widget> _clinical(Json d) => [
    _stats([
      ('Treatments', '${d.i('totalTreatments')}'),
      ('Completed', '${d.i('completedTreatments')}'),
      ('In progress', '${d.i('inProgressTreatments')}'),
      ('Completion', _pct(d['completionRate'])),
    ]),
    if (d.l('commonProcedures').isNotEmpty) ...[
      const SectionTitle('Common procedures'),
      Card(
        child: Column(
          children: [
            for (final p in d.l('commonProcedures'))
              ListTile(
                title: Text(p.s('name', p.s('procedure'))),
                trailing: Text('${p.i('count')}'),
              ),
          ],
        ),
      ),
    ],
    if (d.l('commonProcedures').isEmpty)
      const CardBox(child: Text('No treatments in this period')),
  ];

  List<Widget> _finance(BuildContext context, Json d) {
    final months = d.l('revenueByMonth');
    return [
      _stats([
        ('Revenue', Fmt.money(d['totalRevenue'])),
        ('Expenses', Fmt.money(d['totalExpenses'])),
        ('Avg bill', Fmt.money(d['avgBillValue'])),
        ('Outstanding', Fmt.money(d['outstandingAmount'])),
        ('Collection', _pct(d['collectionEfficiency'])),
      ]),
      if (months.isNotEmpty) ...[
        const SectionTitle('Revenue vs expenses'),
        CardBox(
          child: SizedBox(
            height: 220,
            child: BarChart(
              BarChartData(
                gridData: const FlGridData(show: false),
                borderData: FlBorderData(show: false),
                titlesData: FlTitlesData(
                  topTitles: const AxisTitles(),
                  rightTitles: const AxisTitles(),
                  leftTitles: const AxisTitles(
                    sideTitles: SideTitles(showTitles: true, reservedSize: 52),
                  ),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      getTitlesWidget: (v, m) {
                        final i = v.toInt();
                        return i >= 0 && i < months.length
                            ? Text(
                                months[i].s('month'),
                                style: const TextStyle(fontSize: 10),
                              )
                            : const SizedBox();
                      },
                    ),
                  ),
                ),
                barGroups: [
                  for (var i = 0; i < months.length; i++)
                    BarChartGroupData(
                      x: i,
                      barsSpace: 4,
                      barRods: [
                        BarChartRodData(
                          toY: months[i].n('revenue').toDouble(),
                          color: Colors.green,
                          width: 14,
                        ),
                        BarChartRodData(
                          toY: months[i].n('expenses').toDouble(),
                          color: Colors.red.shade300,
                          width: 14,
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 6),
        const Row(
          children: [
            CircleAvatar(radius: 5, backgroundColor: Colors.green),
            SizedBox(width: 4),
            Text('Revenue'),
            SizedBox(width: 16),
            CircleAvatar(radius: 5, backgroundColor: Colors.redAccent),
            SizedBox(width: 4),
            Text('Expenses'),
          ],
        ),
      ],
      if (d.l('paymentMethodBreakdown').isNotEmpty) ...[
        const SectionTitle('By payment method'),
        Card(
          child: Column(
            children: [
              for (final p in d.l('paymentMethodBreakdown'))
                ListTile(
                  title: Text(humanize(p.s('method'))),
                  trailing: Text(Fmt.money(p['amount'] ?? p['total'])),
                ),
            ],
          ),
        ),
      ],
    ];
  }
}
