import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const labStatuses = [
  'CREATED',
  'SENT_TO_LAB',
  'IN_PROGRESS',
  'QUALITY_CHECK',
  'READY',
  'DELIVERED',
  'FITTED',
  'REMAKE_REQUIRED',
  'CANCELLED',
];

class LabOrdersScreen extends ConsumerStatefulWidget {
  const LabOrdersScreen({super.key});
  @override
  ConsumerState<LabOrdersScreen> createState() => _LabOrdersScreenState();
}

class _LabOrdersScreenState extends ConsumerState<LabOrdersScreen> {
  String _status = '';
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Lab orders')),
      body: MaxWidth(
        child: Column(
          children: [
            SearchBox(
              hint: 'Order no. or patient',
              onChanged: (v) => setState(() => _q = v),
            ),
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  for (final s in ['', ...labStatuses])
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
                emptyIcon: Icons.biotech_outlined,
                emptyText: 'No lab orders',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/lab-orders',
                    query: {
                      'page': page,
                      'limit': 20,
                      'status': _status,
                      'search': _q,
                    },
                  );
                  return (
                    listFrom(r, ['labOrders', 'orders']),
                    totalPagesFrom(r),
                  );
                },
                itemBuilder: (c, o) {
                  final late =
                      o.d('expectedDate') != null &&
                      o.d('expectedDate')!.isBefore(DateTime.now()) &&
                      ![
                        'DELIVERED',
                        'FITTED',
                        'CANCELLED',
                      ].contains(o.s('status'));
                  return ListTile(
                    leading: const CircleAvatar(
                      child: Icon(Icons.biotech, size: 20),
                    ),
                    title: Text(
                      '${humanize(o.s('workType'))} · ${o.s('patientName', personName(o.m('patient')))}',
                    ),
                    subtitle: Text(
                      '${o.s('orderNumber')} · ${o.s('vendorName', o.m('labVendor').s('name'))}\n'
                      'Expected ${Fmt.date(o.d('expectedDate'))}${late ? ' · LATE' : ''}',
                    ),
                    isThreeLine: true,
                    trailing: StatusChip(o.s('status')),
                    onTap: () async {
                      await context.push('/lab/${o.s('id')}');
                      setState(() => _version++);
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

final labOrderProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = asMap(await ref.read(apiProvider).get('/api/lab-orders/$id'));
  return r.containsKey('data') ? r.m('data') : r;
});

class LabOrderDetailScreen extends ConsumerWidget {
  const LabOrderDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Lab order')),
      body: AsyncBody(
        value: ref.watch(labOrderProvider(id)),
        onRetry: () => ref.invalidate(labOrderProvider(id)),
        data: (o) {
          final vendor = o.m('labVendor');
          final p = o.m('patient');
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
                                  o.s('orderNumber'),
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium,
                                ),
                              ),
                              StatusChip(o.s('status')),
                            ],
                          ),
                          const SizedBox(height: 8),
                          InfoRow('Work', humanize(o.s('workType'))),
                          InfoRow('Patient', personName(p)),
                          InfoRow('Teeth', o.s('toothNumbers')),
                          InfoRow('Shade', o.s('shadeGuide')),
                          InfoRow('Lab', vendor.s('name')),
                          InfoRow('Ordered', Fmt.date(o.d('orderDate'))),
                          InfoRow('Expected', Fmt.date(o.d('expectedDate'))),
                          InfoRow('Received', Fmt.date(o.d('receivedDate'))),
                          InfoRow(
                            'Estimated cost',
                            Fmt.money(o['estimatedCost']),
                          ),
                          InfoRow(
                            'Actual cost',
                            o['actualCost'] == null
                                ? '-'
                                : Fmt.money(o['actualCost']),
                          ),
                          InfoRow('Instructions', o.s('specialInstructions')),
                          InfoRow('Notes', o.s('notes')),
                        ],
                      ),
                    ),
                    const SectionTitle('Update status'),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (final s in labStatuses)
                          ChoiceChip(
                            label: Text(humanize(s)),
                            selected: o.s('status') == s,
                            onSelected: o.s('status') == s
                                ? null
                                : (_) async {
                                    final ok = await runAction(
                                      context,
                                      () => ref.read(apiProvider).patch(
                                        '/api/lab-orders/$id/status',
                                        {'status': s},
                                      ),
                                      success: 'Status set to ${humanize(s)}',
                                    );
                                    if (ok)
                                      ref.invalidate(labOrderProvider(id));
                                  },
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      children: [
                        if (vendor.sn('phone') != null)
                          OutlinedButton.icon(
                            icon: const Icon(Icons.call),
                            label: const Text('Call lab'),
                            onPressed: () => launchUrl(
                              Uri.parse('tel:${vendor.s('phone')}'),
                            ),
                          ),
                        if (p.sn('id') != null)
                          OutlinedButton.icon(
                            icon: const Icon(Icons.person),
                            label: const Text('Open patient'),
                            onPressed: () =>
                                context.go('/patients/${p.s('id')}'),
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
}
