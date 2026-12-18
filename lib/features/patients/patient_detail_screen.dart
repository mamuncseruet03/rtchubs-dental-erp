import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';
import '../dental_chart/dental_chart_view.dart';

final patientProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = await ref.read(apiProvider).get('/api/patients/$id');
  final m = asMap(r);
  return m.containsKey('patient') ? m.m('patient') : m;
});

final patientTimelineProvider = FutureProvider.autoDispose
    .family<List<Json>, String>((ref, id) async {
      final r = await ref.read(apiProvider).get('/api/patients/$id/timeline');
      return listFrom(r, ['events']);
    });

class PatientDetailScreen extends ConsumerWidget {
  const PatientDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final patient = ref.watch(patientProvider(id));
    final session = ref.watch(sessionProvider);

    return AsyncBody(
      value: patient,
      onRetry: () => ref.invalidate(patientProvider(id)),
      data: (p) {
        final name = personName(p);
        final q = 'patientId=$id&patientName=${Uri.encodeComponent(name)}';
        final tabs = <(String, Widget)>[
          ('Overview', _Overview(p: p)),
          ('Dental chart', DentalChartView(patientId: id)),
          ('Visits', _Appointments(list: p.l('appointments'))),
          if (session.can(Area.billing))
            ('Billing', _Invoices(list: p.l('invoices'))),
          ('History', _Timeline(id: id)),
        ];
        return DefaultTabController(
          length: tabs.length,
          child: Scaffold(
            appBar: AppBar(
              title: Text(name),
              actions: [
                IconButton(
                  tooltip: 'Edit',
                  icon: const Icon(Icons.edit_outlined),
                  onPressed: () async {
                    await context.push('/patients/$id/edit');
                    ref.invalidate(patientProvider(id));
                  },
                ),
                PopupMenuButton<String>(
                  onSelected: (v) async {
                    if (v == 'delete') {
                      if (!await confirm(
                        context,
                        'Delete patient?',
                        'This deactivates $name.',
                        ok: 'Delete',
                      ))
                        return;
                      if (!context.mounted) return;
                      final ok = await runAction(
                        context,
                        () => ref.read(apiProvider).delete('/api/patients/$id'),
                        success: 'Patient deleted',
                      );
                      if (ok && context.mounted) context.go('/patients');
                    }
                  },
                  itemBuilder: (_) => [
                    if (session.role == Role.admin)
                      const PopupMenuItem(
                        value: 'delete',
                        child: Text('Delete patient'),
                      ),
                  ],
                ),
              ],
              bottom: TabBar(
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                tabs: [for (final t in tabs) Tab(text: t.$1)],
              ),
            ),
            body: Column(
              children: [
                _Header(p: p, query: q, session: session),
                Expanded(
                  child: TabBarView(children: [for (final t in tabs) t.$2]),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.p, required this.query, required this.session});
  final Json p;
  final String query;
  final Session session;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final mh = p.m('medicalHistory');
    final alerts = <String>[
      if (mh.b('hasAllergies')) 'Allergies',
      if (mh.b('hasDiabetes')) 'Diabetes',
      if (mh.b('hasHypertension')) 'Hypertension',
      if (mh.b('hasHeartDisease')) 'Heart disease',
      if (mh.b('hasBleedingDisorder')) 'Bleeding disorder',
      if (mh.b('isPregnant')) 'Pregnant',
    ];
    return Container(
      width: double.infinity,
      color: cs.surfaceContainerLow,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            [
              p.s('patientId'),
              if (p.sn('age') != null) '${p.s('age')} years',
              if (p.sn('gender') != null) humanize(p.s('gender')),
              if (p.sn('bloodGroup') != null)
                p
                    .s('bloodGroup')
                    .replaceAll('_POSITIVE', '+')
                    .replaceAll('_NEGATIVE', '-'),
            ].join(' · '),
          ),
          if (alerts.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                for (final a in alerts)
                  Chip(
                    avatar: Icon(
                      Icons.warning_amber,
                      size: 16,
                      color: cs.error,
                    ),
                    label: Text(a),
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
          ],
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (p.sn('phone') != null)
                OutlinedButton.icon(
                  onPressed: () => launchUrl(Uri.parse('tel:${p.s('phone')}')),
                  icon: const Icon(Icons.call, size: 18),
                  label: const Text('Call'),
                ),
              FilledButton.tonalIcon(
                onPressed: () => context.go('/appointments/new?$query'),
                icon: const Icon(Icons.add_alarm, size: 18),
                label: const Text('Appointment'),
              ),
              if (session.can(Area.treatments))
                FilledButton.tonalIcon(
                  onPressed: () => context.go('/treatments/new?$query'),
                  icon: const Icon(Icons.healing, size: 18),
                  label: const Text('Treatment'),
                ),
              if (session.can(Area.prescriptions))
                FilledButton.tonalIcon(
                  onPressed: () => context.go('/prescriptions/new?$query'),
                  icon: const Icon(Icons.medication, size: 18),
                  label: const Text('Prescription'),
                ),
              if (session.can(Area.billing))
                FilledButton.tonalIcon(
                  onPressed: () => context.go('/billing/new?$query'),
                  icon: const Icon(Icons.post_add, size: 18),
                  label: const Text('Invoice'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Overview extends StatelessWidget {
  const _Overview({required this.p});
  final Json p;

  @override
  Widget build(BuildContext context) {
    final mh = p.m('medicalHistory');
    String yes(String k) => mh.b(k) ? 'Yes' : 'No';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        MaxWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SectionTitle('Contact'),
              CardBox(
                child: Column(
                  children: [
                    InfoRow('Phone', p.s('phone')),
                    InfoRow('Alternate phone', p.s('alternatePhone')),
                    InfoRow('Email', p.s('email')),
                    InfoRow(
                      'Address',
                      [
                        p.s('address'),
                        p.s('city'),
                        p.s('state'),
                        p.s('pincode'),
                      ].where((e) => e.isNotEmpty).join(', '),
                    ),
                    InfoRow('Date of birth', Fmt.date(p.d('dateOfBirth'))),
                    InfoRow('Occupation', p.s('occupation')),
                    InfoRow('Referred by', p.s('referredBy')),
                    InfoRow(
                      'Emergency contact',
                      [
                        p.s('emergencyContactName'),
                        p.s('emergencyContactRelation'),
                        p.s('emergencyContactPhone'),
                      ].where((e) => e.isNotEmpty).join(' · '),
                    ),
                    InfoRow('Registered', Fmt.date(p.d('createdAt'))),
                  ],
                ),
              ),
              const SectionTitle('Medical history'),
              CardBox(
                child: mh.isEmpty
                    ? const Text('No medical history recorded')
                    : Column(
                        children: [
                          InfoRow(
                            'Allergies',
                            mh.b('hasAllergies')
                                ? [
                                        mh.s('drugAllergies'),
                                        mh.s('foodAllergies'),
                                        mh.s('materialAllergies'),
                                      ]
                                      .where((e) => e.isNotEmpty)
                                      .join(', ')
                                      .ifEmpty('Yes')
                                : 'No',
                          ),
                          InfoRow('Diabetes', yes('hasDiabetes')),
                          InfoRow('Hypertension', yes('hasHypertension')),
                          InfoRow(
                            'Heart disease',
                            mh.b('hasHeartDisease')
                                ? mh.s('heartCondition').ifEmpty('Yes')
                                : 'No',
                          ),
                          InfoRow(
                            'Bleeding disorder',
                            yes('hasBleedingDisorder'),
                          ),
                          InfoRow('Asthma', yes('hasAsthma')),
                          InfoRow('Thyroid', yes('hasThyroid')),
                          InfoRow('Pregnant', yes('isPregnant')),
                          InfoRow('Smoking', humanize(mh.sn('smokingStatus'))),
                          InfoRow(
                            'Alcohol',
                            humanize(mh.sn('alcoholConsumption')),
                          ),
                          InfoRow(
                            'Current medications',
                            mh.s('currentMedications'),
                          ),
                          InfoRow('Other conditions', mh.s('otherConditions')),
                          InfoRow('Notes', mh.s('additionalNotes')),
                        ],
                      ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}

class _Appointments extends StatelessWidget {
  const _Appointments({required this.list});
  final List<Json> list;

  @override
  Widget build(BuildContext context) {
    if (list.isEmpty)
      return const EmptyState(icon: Icons.event_busy, text: 'No appointments');
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        MaxWidth(
          child: Card(
            child: Column(
              children: [
                for (final a in list)
                  ListTile(
                    title: Text(
                      '${Fmt.date(Fmt.calendarDay(a['scheduledDate']))} · ${Fmt.hhmm(a.s('scheduledTime'))}',
                    ),
                    subtitle: Text(
                      '${humanize(a.s('appointmentType'))} · ${personName(a.m('doctor'), doctor: true)}',
                    ),
                    trailing: StatusChip(a.s('status')),
                    onTap: () => context.go('/appointments/${a.s('id')}'),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Invoices extends StatelessWidget {
  const _Invoices({required this.list});
  final List<Json> list;

  @override
  Widget build(BuildContext context) {
    if (list.isEmpty)
      return const EmptyState(icon: Icons.receipt_long, text: 'No invoices');
    final due = list.fold<num>(0, (a, i) => a + i.n('balanceAmount'));
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        MaxWidth(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              CardBox(child: InfoRow('Balance due', Fmt.money(due))),
              const SizedBox(height: 12),
              Card(
                child: Column(
                  children: [
                    for (final i in list)
                      ListTile(
                        title: Text(i.s('invoiceNo')),
                        subtitle: Text(
                          '${Fmt.date(i.d('createdAt'))} · Total ${Fmt.money(i['totalAmount'])}',
                        ),
                        trailing: StatusChip(i.s('status')),
                        onTap: () => context.go('/billing/${i.s('id')}'),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Timeline extends ConsumerWidget {
  const _Timeline({required this.id});
  final String id;

  IconData _icon(String t) => switch (t) {
    'appointment' => Icons.event,
    'payment' => Icons.receipt_long,
    'lab_order' => Icons.biotech,
    'treatment' => Icons.healing,
    'prescription' => Icons.medication,
    'document' => Icons.description,
    _ => Icons.circle,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AsyncBody(
      value: ref.watch(patientTimelineProvider(id)),
      onRetry: () => ref.invalidate(patientTimelineProvider(id)),
      data: (events) {
        if (events.isEmpty)
          return const EmptyState(icon: Icons.history, text: 'No history yet');
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            MaxWidth(
              child: Card(
                child: Column(
                  children: [
                    for (final e in events)
                      ListTile(
                        leading: Icon(_icon(e.s('type'))),
                        title: Text(e.s('title')),
                        subtitle: Text(
                          '${Fmt.date(e.d('date'))} · ${e.s('description')}',
                        ),
                        trailing: e.sn('status') != null
                            ? StatusChip(e.s('status'))
                            : null,
                      ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}
