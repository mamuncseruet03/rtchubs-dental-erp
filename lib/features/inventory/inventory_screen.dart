import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

final _alertsProvider = FutureProvider.autoDispose<Json>((ref) async {
  return asMap(await ref.read(apiProvider).get('/api/inventory/alerts'));
});

class InventoryScreen extends ConsumerStatefulWidget {
  const InventoryScreen({super.key});
  @override
  ConsumerState<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends ConsumerState<InventoryScreen> {
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Inventory'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Items'),
              Tab(text: 'Alerts'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            MaxWidth(
              child: Column(
                children: [
                  SearchBox(
                    hint: 'Item name or SKU',
                    onChanged: (v) => setState(() => _q = v),
                  ),
                  Expanded(
                    child: PagedList(
                      key: ValueKey('$_q|$_version'),
                      emptyIcon: Icons.inventory_2_outlined,
                      emptyText: 'No items',
                      fetch: (page) async {
                        final r = await api.get(
                          '/api/inventory/items',
                          query: {'page': page, 'limit': 30, 'search': _q},
                        );
                        return (listFrom(r, ['items']), totalPagesFrom(r));
                      },
                      itemBuilder: (c, it) => ListTile(
                        leading: CircleAvatar(
                          backgroundColor: _stockColor(it)
                              .withValues(alpha: 0.15),
                          child: Icon(
                            Icons.inventory_2,
                            color: _stockColor(it),
                            size: 20,
                          ),
                        ),
                        title: Text(it.s('name')),
                        subtitle: Text(
                          '${it.s('sku')} · ${it.s('categoryName', it.m('category').s('name'))}\n'
                          'Min ${it.n('minimumStock')} · Reorder at ${it.n('reorderLevel')} · ${Fmt.money(it['purchasePrice'])}/${it.s('unit')}',
                        ),
                        isThreeLine: true,
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '${it.n('currentStock')}',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                                color: _stockColor(it),
                              ),
                            ),
                            Text(
                              it.s('unit'),
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                        onTap: () async {
                          final done = await showModalBottomSheet<bool>(
                            context: context,
                            isScrollControlled: true,
                            useSafeArea: true,
                            builder: (_) => _StockSheet(item: it),
                          );
                          if (done == true) {
                            ref.invalidate(_alertsProvider);
                            setState(() => _version++);
                          }
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),
            AsyncBody(
              value: ref.watch(_alertsProvider),
              onRetry: () => ref.invalidate(_alertsProvider),
              data: (r) {
                final list = r.l('data');
                final sum = r.m('summary');
                return ListView(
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
                              Chip(
                                label: Text(
                                  'Out of stock: ${sum.i('outOfStock')}',
                                ),
                              ),
                              Chip(
                                label: Text('Low stock: ${sum.i('lowStock')}'),
                              ),
                              Chip(
                                label: Text(
                                  'Expiring soon: ${sum.i('expiringSoon')}',
                                ),
                              ),
                              Chip(label: Text('Expired: ${sum.i('expired')}')),
                            ],
                          ),
                          const SizedBox(height: 12),
                          if (list.isEmpty)
                            const EmptyState(
                              icon: Icons.check_circle_outline,
                              text: 'No stock alerts',
                            )
                          else
                            Card(
                              child: Column(
                                children: [
                                  for (final a in list)
                                    ListTile(
                                      leading: Icon(
                                        Icons.warning_amber,
                                        color:
                                            a.s('alertType') == 'OUT_OF_STOCK'
                                            ? Colors.red
                                            : Colors.orange,
                                      ),
                                      title: Text(a.s('itemName')),
                                      subtitle: Text(
                                        '${humanize(a.s('alertType'))} · ${a.n('currentStock')} / ${a.n('minimumStock')} ${a.s('unit')}',
                                      ),
                                      trailing: StatusChip(a.s('alertType')),
                                    ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Color _stockColor(Json it) {
    final cur = it.n('currentStock');
    if (cur <= 0) return Colors.red.shade600;
    if (cur <= it.n('minimumStock')) return Colors.orange.shade700;
    return Colors.green.shade600;
  }
}

class _StockSheet extends ConsumerStatefulWidget {
  const _StockSheet({required this.item});
  final Json item;
  @override
  ConsumerState<_StockSheet> createState() => _StockSheetState();
}

class _StockSheetState extends ConsumerState<_StockSheet> {
  String _type = 'PURCHASE';
  final _qty = TextEditingController();
  final _notes = TextEditingController();
  bool _busy = false;

  static const _types = {
    'PURCHASE': 'Stock in (purchase)',
    'ADJUSTMENT_IN': 'Adjust up',
    'CONSUMPTION': 'Used in clinic',
    'ADJUSTMENT_OUT': 'Adjust down',
    'DAMAGED': 'Damaged',
    'EXPIRED': 'Expired',
  };

  @override
  void dispose() {
    _qty.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final q = num.tryParse(_qty.text.trim());
    if (q == null || q <= 0) {
      showSnack(context, 'Enter a quantity', error: true);
      return;
    }
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      await ref.read(apiProvider).post('/api/inventory/transactions', {
        'itemId': widget.item.s('id'),
        'type': _type,
        'quantity': q,
        if (_type == 'PURCHASE') 'unitPrice': widget.item.n('purchasePrice'),
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
    }, success: 'Stock updated');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final it = widget.item;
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
            Text(it.s('name'), style: Theme.of(context).textTheme.titleLarge),
            Text(
              'In stock: ${it.n('currentStock')} ${it.s('unit')} · ${it.s('storageLocation')}',
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final e in _types.entries)
                  ChoiceChip(
                    label: Text(e.value),
                    selected: _type == e.key,
                    onSelected: (_) => setState(() => _type = e.key),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _qty,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: 'Quantity (${it.s('unit')})',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notes,
              decoration: const InputDecoration(labelText: 'Notes'),
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }
}
