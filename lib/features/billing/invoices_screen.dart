import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const invoiceStatuses = [
  'DRAFT',
  'PENDING',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
  'REFUNDED',
];

final _billingSummaryProvider = FutureProvider.autoDispose<Json>((ref) async {
  final r = await ref
      .read(apiProvider)
      .get(
        '/api/billing/reports',
        query: {'type': 'summary', 'preset': 'this_month'},
      );
  return asMap(r).m('summary');
});

class InvoicesScreen extends ConsumerStatefulWidget {
  const InvoicesScreen({super.key});
  @override
  ConsumerState<InvoicesScreen> createState() => _InvoicesScreenState();
}

class _InvoicesScreenState extends ConsumerState<InvoicesScreen> {
  String _status = '';
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    final summary = ref.watch(_billingSummaryProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Billing')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await context.push('/billing/new');
          ref.invalidate(_billingSummaryProvider);
          setState(() => _version++);
        },
        icon: const Icon(Icons.post_add),
        label: const Text('New invoice'),
      ),
      body: MaxWidth(
        child: Column(
          children: [
            if (summary.hasValue)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Row(
                  children: [
                    _Mini(
                      'Billed this month',
                      Fmt.money(summary.value!['totalBilled']),
                    ),
                    const SizedBox(width: 8),
                    _Mini(
                      'Collected',
                      Fmt.money(summary.value!['totalCollected']),
                    ),
                    const SizedBox(width: 8),
                    _Mini(
                      'Outstanding',
                      Fmt.money(summary.value!['totalOutstanding']),
                    ),
                  ],
                ),
              ),
            SearchBox(
              hint: 'Invoice no. or patient',
              onChanged: (v) => setState(() => _q = v),
            ),
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  for (final s in ['', ...invoiceStatuses])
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
                emptyIcon: Icons.receipt_long,
                emptyText: 'No invoices',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/invoices',
                    query: {
                      'page': page,
                      'limit': 20,
                      'status': _status,
                      'search': _q,
                    },
                  );
                  return (listFrom(r, ['invoices']), totalPagesFrom(r));
                },
                itemBuilder: (c, i) => ListTile(
                  leading: const CircleAvatar(
                    child: Icon(Icons.receipt_long, size: 20),
                  ),
                  title: Text(
                    '${i.s('invoiceNo')} · ${personName(i.m('patient'))}',
                  ),
                  subtitle: Text(
                    '${Fmt.date(i.d('createdAt'))} · Total ${Fmt.money(i['totalAmount'])}'
                    '${i.n('balanceAmount') > 0 ? ' · Due ${Fmt.money(i['balanceAmount'])}' : ''}',
                  ),
                  trailing: StatusChip(i.s('status')),
                  onTap: () async {
                    await context.push('/billing/${i.s('id')}');
                    ref.invalidate(_billingSummaryProvider);
                    setState(() => _version++);
                  },
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Mini extends StatelessWidget {
  const _Mini(this.label, this.value);
  final String label, value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: CardBox(
        padding: const EdgeInsets.all(10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: Theme.of(context).textTheme.labelSmall,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            FittedBox(
              child: Text(
                value,
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
