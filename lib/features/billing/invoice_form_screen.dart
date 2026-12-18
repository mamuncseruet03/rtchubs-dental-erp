import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';

class _Line {
  _Line({
    this.treatmentId,
    required String description,
    num qty = 1,
    num price = 0,
  }) : description = TextEditingController(text: description),
       qty = TextEditingController(text: qty.toString()),
       price = TextEditingController(text: price.toString());
  final String? treatmentId;
  final TextEditingController description, qty, price;

  num get total =>
      (num.tryParse(qty.text) ?? 0) * (num.tryParse(price.text) ?? 0);

  void dispose() {
    description.dispose();
    qty.dispose();
    price.dispose();
  }
}

class InvoiceFormScreen extends ConsumerStatefulWidget {
  const InvoiceFormScreen({super.key, this.patientId, this.patientName});
  final String? patientId;
  final String? patientName;

  @override
  ConsumerState<InvoiceFormScreen> createState() => _InvoiceFormScreenState();
}

class _InvoiceFormScreenState extends ConsumerState<InvoiceFormScreen> {
  String? _patientId;
  String? _patientName;
  final _lines = <_Line>[];
  List<Json> _unbilled = const [];
  String _discountType = 'FIXED';
  final _discount = TextEditingController(text: '0');
  final _notes = TextEditingController();
  bool _finalize = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _patientId = widget.patientId;
    _patientName = widget.patientName;
    if (_patientId != null) _loadUnbilled();
  }

  @override
  void dispose() {
    for (final l in _lines) {
      l.dispose();
    }
    _discount.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _loadUnbilled() async {
    try {
      final r = await ref
          .read(apiProvider)
          .get(
            '/api/billing/unbilled-treatments',
            query: {'patientId': _patientId},
          );
      if (mounted) setState(() => _unbilled = listFrom(r, ['treatments']));
    } catch (_) {
      if (mounted) setState(() => _unbilled = const []);
    }
  }

  String _tid(Json t) => t.s('treatmentId', t.s('id'));
  num _price(Json t) => toNum(t['unitPrice']) ?? toNum(t['cost']) ?? 0;

  num get _subtotal => _lines.fold<num>(0, (a, l) => a + l.total);
  num get _discountAmount {
    final d = num.tryParse(_discount.text) ?? 0;
    return _discountType == 'PERCENTAGE' ? _subtotal * d / 100 : d;
  }

  Future<void> _addProcedure(List<Json> procs) async {
    final p = await showModalBottomSheet<Json>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _ProcedurePicker(procs: procs),
    );
    if (p != null)
      setState(
        () => _lines.add(
          _Line(description: p.s('name'), price: p.n('basePrice')),
        ),
      );
  }

  Future<void> _save() async {
    if (_patientId == null) {
      showSnack(context, 'Choose a patient', error: true);
      return;
    }
    final items = _lines
        .where((l) => l.description.text.trim().isNotEmpty && l.total >= 0)
        .toList();
    if (items.isEmpty) {
      showSnack(context, 'Add at least one item', error: true);
      return;
    }
    setState(() => _busy = true);
    String? newId;
    final ok = await runAction(context, () async {
      final r = asMap(
        await ref.read(apiProvider).post('/api/invoices', {
          'patientId': _patientId,
          'items': [
            for (final l in items)
              {
                'treatmentId': ?l.treatmentId,
                'description': l.description.text.trim(),
                'quantity': num.tryParse(l.qty.text) ?? 1,
                'unitPrice': num.tryParse(l.price.text) ?? 0,
              },
          ],
          'discountType': _discountType,
          'discountValue': num.tryParse(_discount.text) ?? 0,
          'status': _finalize ? 'PENDING' : 'DRAFT',
          if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        }),
      );
      newId = r.sn('id') ?? r.m('invoice').sn('id') ?? r.m('data').sn('id');
    }, success: 'Invoice created');
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) context.go(newId != null ? '/billing/$newId' : '/billing');
  }

  @override
  Widget build(BuildContext context) {
    final procs = ref.watch(proceduresProvider);
    final unbilledLeft = _unbilled
        .where((t) => !_lines.any((l) => l.treatmentId == _tid(t)))
        .toList();

    return Scaffold(
      appBar: AppBar(title: const Text('New invoice')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 760,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SectionTitle('Patient'),
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.person_search),
                    title: Text(_patientName ?? 'Choose patient'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      final p = await pickPatient(context);
                      if (p != null) {
                        setState(() {
                          _patientId = p.s('id');
                          _patientName = personName(p);
                          _unbilled = const [];
                        });
                        _loadUnbilled();
                      }
                    },
                  ),
                ),
                if (unbilledLeft.isNotEmpty) ...[
                  const SectionTitle('Unbilled treatments'),
                  Card(
                    child: Column(
                      children: [
                        for (final t in unbilledLeft)
                          ListTile(
                            leading: const Icon(Icons.healing),
                            title: Text(
                              t.m('procedure').s('name', t.s('treatmentNo')),
                            ),
                            subtitle: Text(
                              '${t.s('treatmentNo')} · ${Fmt.date(t.d('completedAt') ?? t.d('createdAt'))}'
                              '${t.sn('toothNumbers') != null ? ' · Teeth ${t.s('toothNumbers')}' : ''}',
                            ),
                            trailing: TextButton(
                              child: Text('Add ${Fmt.money(_price(t))}'),
                              onPressed: () => setState(
                                () => _lines.add(
                                  _Line(
                                    treatmentId: _tid(t),
                                    description: t.s(
                                      'description',
                                      t
                                          .m('procedure')
                                          .s(
                                            'name',
                                            'Treatment ${t.s('treatmentNo')}',
                                          ),
                                    ),
                                    qty: t.n('quantity', 1),
                                    price: _price(t),
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
                SectionTitle(
                  'Items',
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextButton.icon(
                        onPressed: procs.hasValue
                            ? () => _addProcedure(procs.value!)
                            : null,
                        icon: const Icon(Icons.playlist_add),
                        label: const Text('Procedure'),
                      ),
                      TextButton.icon(
                        onPressed: () =>
                            setState(() => _lines.add(_Line(description: ''))),
                        icon: const Icon(Icons.add),
                        label: const Text('Custom'),
                      ),
                    ],
                  ),
                ),
                if (_lines.isEmpty) const CardBox(child: Text('No items yet')),
                for (var i = 0; i < _lines.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: CardBox(
                      child: Column(
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].description,
                                  decoration: const InputDecoration(
                                    labelText: 'Description',
                                  ),
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.delete_outline),
                                onPressed: () => setState(
                                  () => _lines.removeAt(i).dispose(),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              SizedBox(
                                width: 80,
                                child: TextField(
                                  controller: _lines[i].qty,
                                  keyboardType: TextInputType.number,
                                  decoration: const InputDecoration(
                                    labelText: 'Qty',
                                  ),
                                  onChanged: (_) => setState(() {}),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TextField(
                                  controller: _lines[i].price,
                                  keyboardType:
                                      const TextInputType.numberWithOptions(
                                        decimal: true,
                                      ),
                                  decoration: const InputDecoration(
                                    labelText: 'Unit price',
                                  ),
                                  onChanged: (_) => setState(() {}),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Text(
                                Fmt.money(_lines[i].total),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                const SectionTitle('Discount'),
                Row(
                  children: [
                    SegmentedButton<String>(
                      segments: [
                        ButtonSegment(
                          value: 'FIXED',
                          label: Text(Fmt.currency),
                        ),
                        const ButtonSegment(
                          value: 'PERCENTAGE',
                          label: Text('%'),
                        ),
                      ],
                      selected: {_discountType},
                      onSelectionChanged: (s) =>
                          setState(() => _discountType = s.first),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: _discount,
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                        ),
                        decoration: const InputDecoration(
                          labelText: 'Discount',
                        ),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _notes,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Notes'),
                ),
                const SizedBox(height: 12),
                CardBox(
                  child: Column(
                    children: [
                      Row(
                        children: [
                          const Expanded(child: Text('Subtotal')),
                          Text(Fmt.money(_subtotal)),
                        ],
                      ),
                      if (_discountAmount > 0)
                        Row(
                          children: [
                            const Expanded(child: Text('Discount')),
                            Text('- ${Fmt.money(_discountAmount)}'),
                          ],
                        ),
                      const SizedBox(height: 4),
                      Text(
                        'Tax is added by the server using the clinic\'s tax settings.',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _finalize,
                  title: const Text('Finalize now'),
                  subtitle: const Text('Off saves it as a draft'),
                  onChanged: (v) => setState(() => _finalize = v),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Create invoice'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ProcedurePicker extends StatefulWidget {
  const _ProcedurePicker({required this.procs});
  final List<Json> procs;
  @override
  State<_ProcedurePicker> createState() => _ProcedurePickerState();
}

class _ProcedurePickerState extends State<_ProcedurePicker> {
  String _q = '';
  @override
  Widget build(BuildContext context) {
    final list = widget.procs
        .where(
          (p) =>
              p.s('name').toLowerCase().contains(_q) ||
              p.s('category').toLowerCase().contains(_q),
        )
        .toList();
    return SizedBox(
      height: MediaQuery.of(context).size.height * 0.75,
      child: Column(
        children: [
          SearchBox(
            hint: 'Search procedures',
            onChanged: (v) => setState(() => _q = v.toLowerCase()),
          ),
          Expanded(
            child: ListView(
              children: [
                for (final p in list)
                  ListTile(
                    title: Text(p.s('name')),
                    subtitle: Text(humanize(p.s('category'))),
                    trailing: Text(Fmt.money(p['basePrice'])),
                    onTap: () => Navigator.pop(context, p),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
