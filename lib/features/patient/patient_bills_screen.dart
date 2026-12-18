import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/env.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';
import '../billing/invoice_pdf_screen.dart';
import 'patient_notifications.dart';
import 'patient_providers.dart';

class PatientBillsScreen extends ConsumerWidget {
  const PatientBillsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientBillsProvider);
    Future<void> reload() async {
      ref.invalidate(patientBillsProvider);
      await ref.read(patientBillsProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('My bills'),
        actions: const [NotificationBell()],
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: AsyncBody(
          value: value,
          onRetry: reload,
          data: (list) {
            if (list.isEmpty) {
              return ListView(
                children: const [
                  SizedBox(
                    height: 360,
                    child: EmptyState(
                      icon: Icons.receipt_long_outlined,
                      text: 'No bills yet.',
                    ),
                  ),
                ],
              );
            }
            final due = list
                .where(
                  (i) => ['PENDING', 'PARTIALLY_PAID'].contains(i.s('status')),
                )
                .fold<num>(0, (a, i) => a + i.n('balanceAmount'));
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                MaxWidth(
                  width: 700,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      CardBox(
                        child: Row(
                          children: [
                            const Icon(Icons.account_balance_wallet_outlined),
                            const SizedBox(width: 12),
                            const Expanded(child: Text('Total balance due')),
                            Text(
                              Fmt.money(due),
                              style: Theme.of(context).textTheme.titleLarge
                                  ?.copyWith(
                                    fontWeight: FontWeight.bold,
                                    color: due > 0
                                        ? Colors.orange.shade800
                                        : Colors.green.shade700,
                                  ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      for (final inv in list)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Card(
                            child: ListTile(
                              leading: const Icon(Icons.receipt_long),
                              title: Text(inv.s('invoiceNo')),
                              subtitle: Text(Fmt.date(inv.d('createdAt'))),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    Fmt.money(inv['totalAmount']),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  StatusChip(inv.s('status')),
                                ],
                              ),
                              onTap: () =>
                                  context.go('/p/bills/${inv.s('id')}'),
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
      ),
    );
  }
}

Json? _find(List<Json> list, String id) {
  for (final i in list) {
    if (i.s('id') == id) return i;
  }
  return null;
}

class PatientBillDetailScreen extends ConsumerWidget {
  const PatientBillDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bills = ref.watch(patientBillsProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bill'),
        leading: BackButton(onPressed: () => context.go('/p/bills')),
      ),
      body: AsyncBody(
        value: bills,
        onRetry: () => ref.invalidate(patientBillsProvider),
        data: (list) {
          final inv = _find(list, id);
          if (inv == null)
            return const EmptyState(
              icon: Icons.search_off,
              text: 'Bill not found.',
            );
          final balance = inv.n('balanceAmount');
          final status = inv.s('status');
          final links = inv.l('paymentLinks');
          final canPay =
              balance > 0 && ['PENDING', 'PARTIALLY_PAID'].contains(status);
          final payments = inv.l('payments');
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                width: 700,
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
                          InfoRow('Date', Fmt.date(inv.d('createdAt'))),
                          InfoRow('Due date', Fmt.date(inv.d('dueDate'))),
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
                            const ListTile(title: Text('No itemised lines')),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    CardBox(
                      child: Column(
                        children: [
                          _Line('Subtotal', inv['subtotal']),
                          if (inv.n('discountAmount') > 0)
                            _Line('Discount', -inv.n('discountAmount')),
                          for (final t in inv.l('taxComponents'))
                            if (t.n('amount') > 0)
                              _Line(
                                '${t.s('label')} ${t.n('rate')}%',
                                t['amount'],
                              ),
                          const Divider(),
                          _Line('Total', inv['totalAmount'], bold: true),
                          _Line('Paid', inv['paidAmount']),
                          _Line(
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
                    if (payments.isNotEmpty) ...[
                      const SectionTitle('Payments'),
                      Card(
                        child: Column(
                          children: [
                            for (final p in payments)
                              ListTile(
                                leading: const Icon(Icons.payments_outlined),
                                title: Text(Fmt.money(p['amount'])),
                                subtitle: Text(
                                  '${humanize(p.s('paymentMethod'))} · ${Fmt.dateTime(p.d('paymentDate'))}',
                                ),
                                trailing: StatusChip(
                                  p.s('status', 'COMPLETED'),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        FilledButton.icon(
                          icon: const Icon(Icons.picture_as_pdf),
                          label: const Text('View / download / print'),
                          onPressed: () => context.go('/p/bills/$id/pdf'),
                        ),
                        if (canPay)
                          FilledButton.tonalIcon(
                            icon: const Icon(Icons.payment),
                            label: const Text('Pay online'),
                            onPressed: links.isEmpty
                                ? () => showSnack(
                                    context,
                                    'Online payment is not set up for this bill. Please pay at the clinic.',
                                  )
                                : () => launchUrl(
                                    Uri.parse(
                                      '${Env.baseUrl}/pay/${links.first.s('token')}',
                                    ),
                                    mode: LaunchMode.externalApplication,
                                  ),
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

class _Line extends StatelessWidget {
  const _Line(this.label, this.value, {this.bold = false, this.color});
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

/// The bill as a PDF with Download and Print, same renderer staff use.
class PatientBillPdfScreen extends ConsumerWidget {
  const PatientBillPdfScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bills = ref.watch(patientBillsProvider);
    final clinic = ref.watch(patientClinicProvider);
    final session = ref.watch(patientSessionProvider);
    final inv = bills.value == null ? null : _find(bills.value!, id);
    final c = clinic.value;
    if (inv != null && c != null) {
      final name = session.name.split(' ');
      final withPatient = {
        ...inv,
        'patient': {
          'firstName': name.first,
          'lastName': name.skip(1).join(' '),
          'patientId': session.patientNo,
          'phone': session.phone,
        },
      };
      return InvoicePdfView(
        key: ValueKey('${inv.s('id')}-${inv.s('updatedAt')}'),
        invoice: withPatient,
        clinic: c,
        onBack: () => context.go('/p/bills/$id'),
      );
    }
    return Scaffold(
      appBar: AppBar(
        title: const Text('Invoice PDF'),
        leading: BackButton(onPressed: () => context.go('/p/bills/$id')),
      ),
      body: AsyncBody(
        value: bills,
        onRetry: () => ref.invalidate(patientBillsProvider),
        data: (_) => AsyncBody(
          value: clinic,
          onRetry: () => ref.invalidate(patientClinicProvider),
          data: (_) =>
              const EmptyState(icon: Icons.search_off, text: 'Bill not found.'),
        ),
      ),
    );
  }
}
