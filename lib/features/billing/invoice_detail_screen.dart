import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const paymentMethods = [
  'CASH',
  'CARD',
  'UPI',
  'BANK_TRANSFER',
  'CHEQUE',
  'WALLET',
  'ONLINE',
  'INSURANCE',
];

final invoiceProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  final r = asMap(await ref.read(apiProvider).get('/api/invoices/$id'));
  return r.containsKey('invoice') ? r.m('invoice') : r;
});

class InvoiceDetailScreen extends ConsumerWidget {
  const InvoiceDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Invoice')),
      body: AsyncBody(
        value: ref.watch(invoiceProvider(id)),
        onRetry: () => ref.invalidate(invoiceProvider(id)),
        data: (inv) {
          final status = inv.s('status');
          final balance = inv.n('balanceAmount');
          final canPay =
              balance > 0 &&
              !['CANCELLED', 'REFUNDED', 'PAID'].contains(status);
          final p = inv.m('patient');
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                width: 760,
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
                                  inv.s('invoiceNo'),
                                  style: Theme.of(context).textTheme.titleLarge,
                                ),
                              ),
                              StatusChip(status),
                            ],
                          ),
                          const SizedBox(height: 8),
                          InkWell(
                            onTap: () => context.go('/patients/${p.s('id')}'),
                            child: InfoRow(
                              'Patient',
                              '${personName(p)} (${p.s('patientId')})',
                            ),
                          ),
                          InfoRow('Date', Fmt.date(inv.d('createdAt'))),
                          InfoRow('Due date', Fmt.date(inv.d('dueDate'))),
                          if (inv.sn('notes') != null)
                            InfoRow('Notes', inv.s('notes')),
                        ],
                      ),
                    ),
                    const SectionTitle('Items'),
                    Card(
                      child: Column(
                        children: [
                          for (final it in inv.l('items'))
                            ListTile(
                              title: Text(it.s('description')),
                              subtitle: Text(
                                '${it.n('quantity')} × ${Fmt.money(it['unitPrice'])}',
                              ),
                              trailing: Text(
                                Fmt.money(it['amount']),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          if (inv.l('items').isEmpty)
                            const ListTile(title: Text('No items')),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    CardBox(
                      child: Column(
                        children: [
                          _Total('Subtotal', inv['subtotal']),
                          if (inv.n('discountAmount') > 0)
                            _Total('Discount', -inv.n('discountAmount')),
                          for (final t in inv.l('taxComponents'))
                            if (t.n('amount') > 0)
                              _Total(
                                '${t.s('label')} ${t.n('rate')}%',
                                t['amount'],
                              ),
                          const Divider(),
                          _Total('Total', inv['totalAmount'], bold: true),
                          _Total('Paid', inv['paidAmount']),
                          _Total(
                            'Balance',
                            inv['balanceAmount'],
                            bold: true,
                            color: balance > 0
                                ? Colors.red.shade700
                                : Colors.green.shade700,
                          ),
                        ],
                      ),
                    ),
                    const SectionTitle('Payments'),
                    if (inv.l('payments').isEmpty)
                      const CardBox(child: Text('No payments yet'))
                    else
                      Card(
                        child: Column(
                          children: [
                            for (final pay in inv.l('payments'))
                              ListTile(
                                leading: const Icon(Icons.payments_outlined),
                                title: Text(Fmt.money(pay['amount'])),
                                subtitle: Text(
                                  '${humanize(pay.s('paymentMethod'))} · ${Fmt.dateTime(pay.d('paymentDate'))}'
                                  '${pay.sn('paymentNo') != null ? ' · ${pay.s('paymentNo')}' : ''}',
                                ),
                                trailing: StatusChip(
                                  pay.s('status', 'COMPLETED'),
                                ),
                              ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        FilledButton.tonalIcon(
                          icon: const Icon(Icons.picture_as_pdf),
                          label: const Text('View PDF'),
                          onPressed: () => context.go('/billing/$id/pdf'),
                        ),
                        if (canPay)
                          FilledButton.icon(
                            icon: const Icon(Icons.add_card),
                            label: const Text('Record payment'),
                            onPressed: () async {
                              final done = await showModalBottomSheet<bool>(
                                context: context,
                                isScrollControlled: true,
                                useSafeArea: true,
                                builder: (_) => _PaymentSheet(
                                  invoiceId: id,
                                  balance: balance,
                                ),
                              );
                              if (done == true)
                                ref.invalidate(invoiceProvider(id));
                            },
                          ),
                        if (status == 'DRAFT')
                          FilledButton.tonalIcon(
                            icon: const Icon(Icons.send),
                            label: const Text('Finalize'),
                            onPressed: () async {
                              if (await runAction(
                                context,
                                () => api.put('/api/invoices/$id', {
                                  'status': 'PENDING',
                                }),
                                success: 'Invoice finalized',
                              )) {
                                ref.invalidate(invoiceProvider(id));
                              }
                            },
                          ),
                        if (inv.l('payments').isEmpty && status != 'CANCELLED')
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Theme.of(context)
                                  .colorScheme
                                  .error,
                            ),
                            icon: const Icon(Icons.cancel_outlined),
                            label: const Text('Cancel invoice'),
                            onPressed: () async {
                              if (!await confirm(
                                context,
                                'Cancel invoice?',
                                'The invoice will be marked as cancelled.',
                                ok: 'Cancel invoice',
                              ))
                                return;
                              if (!context.mounted) return;
                              if (await runAction(
                                context,
                                () => api.put('/api/invoices/$id', {
                                  'status': 'CANCELLED',
                                }),
                                success: 'Invoice cancelled',
                              )) {
                                ref.invalidate(invoiceProvider(id));
                              }
                            },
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

class _Total extends StatelessWidget {
  const _Total(this.label, this.value, {this.bold = false, this.color});
  final String label;
  final dynamic value;
  final bool bold;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(
      fontWeight: bold ? FontWeight.bold : null,
      color: color,
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(child: Text(label, style: style)),
          Text(Fmt.money(value), style: style),
        ],
      ),
    );
  }
}

class _PaymentSheet extends ConsumerStatefulWidget {
  const _PaymentSheet({required this.invoiceId, required this.balance});
  final String invoiceId;
  final num balance;
  @override
  ConsumerState<_PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends ConsumerState<_PaymentSheet> {
  late final _amount = TextEditingController(text: widget.balance.toString());
  final _ref = TextEditingController();
  final _notes = TextEditingController();
  String _method = 'CASH';
  bool _busy = false;

  @override
  void dispose() {
    _amount.dispose();
    _ref.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final amt = num.tryParse(_amount.text.trim());
    if (amt == null || amt <= 0 || amt > widget.balance) {
      showSnack(
        context,
        'Enter an amount between 0 and ${Fmt.money(widget.balance)}',
        error: true,
      );
      return;
    }
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      await ref.read(apiProvider).post(
        '/api/invoices/${widget.invoiceId}/payments',
        {
          'amount': amt,
          'paymentMethod': _method,
          if (_ref.text.trim().isNotEmpty) 'transactionId': _ref.text.trim(),
          if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        },
      );
    }, success: 'Payment of ${Fmt.money(amt)} recorded');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Record payment',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            Text('Balance ${Fmt.money(widget.balance)}'),
            const SizedBox(height: 16),
            TextField(
              controller: _amount,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: InputDecoration(
                labelText: 'Amount (${Fmt.currency})',
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final m in paymentMethods)
                  ChoiceChip(
                    label: Text(humanize(m)),
                    selected: _method == m,
                    onSelected: (_) => setState(() => _method = m),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (_method != 'CASH')
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: TextField(
                  controller: _ref,
                  decoration: const InputDecoration(
                    labelText: 'Transaction / reference no.',
                  ),
                ),
              ),
            TextField(
              controller: _notes,
              decoration: const InputDecoration(labelText: 'Notes'),
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: const Text('Save payment'),
            ),
          ],
        ),
      ),
    );
  }
}
