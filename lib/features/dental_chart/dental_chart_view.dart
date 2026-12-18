import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

const toothConditions = [
  'HEALTHY',
  'CARIES',
  'FILLED',
  'CROWN',
  'BRIDGE',
  'IMPLANT',
  'ROOT_CANAL',
  'EXTRACTION',
  'MISSING',
  'FRACTURED',
  'SENSITIVE',
  'MOBILITY',
  'ABSCESS',
  'PERIODONTAL',
];

Color conditionColor(String c) => switch (c) {
  'HEALTHY' => Colors.green,
  'CARIES' => Colors.brown,
  'FILLED' => Colors.blueGrey,
  'CROWN' => Colors.amber.shade700,
  'BRIDGE' => Colors.orange,
  'IMPLANT' => Colors.indigo,
  'ROOT_CANAL' => Colors.purple,
  'EXTRACTION' || 'MISSING' => Colors.grey,
  'FRACTURED' || 'ABSCESS' => Colors.red,
  'SENSITIVE' => Colors.pink,
  'MOBILITY' || 'PERIODONTAL' => Colors.deepOrange,
  _ => Colors.teal,
};

final dentalChartProvider = FutureProvider.autoDispose
    .family<List<Json>, String>((ref, patientId) async {
      final r = await ref
          .read(apiProvider)
          .get('/api/dental-chart', query: {'patientId': patientId});
      return listFrom(r, ['entries']);
    });

/// FDI tooth chart: upper right 18→11, upper left 21→28, lower left 31→38, lower right 48→41.
class DentalChartView extends ConsumerWidget {
  const DentalChartView({super.key, required this.patientId});
  final String patientId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final entries = ref.watch(dentalChartProvider(patientId));
    return AsyncBody(
      value: entries,
      onRetry: () => ref.invalidate(dentalChartProvider(patientId)),
      data: (list) {
        // Latest entry per tooth decides its colour.
        final byTooth = <int, List<Json>>{};
        for (final e in list) {
          byTooth.putIfAbsent(e.i('toothNumber'), () => []).add(e);
        }
        for (final l in byTooth.values) {
          l.sort(
            (a, b) => (b.d('createdAt') ?? DateTime(0)).compareTo(
              a.d('createdAt') ?? DateTime(0),
            ),
          );
        }

        Widget tooth(int n) {
          final cond = byTooth[n]?.first.s('condition');
          final color = cond == null ? null : conditionColor(cond);
          return Expanded(
            child: Padding(
              padding: const EdgeInsets.all(2),
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () =>
                    _openTooth(context, ref, n, byTooth[n] ?? const []),
                child: Container(
                  height: 52,
                  decoration: BoxDecoration(
                    color: color?.withValues(alpha: 0.18),
                    border: Border.all(
                      color:
                          color ?? Theme.of(context).colorScheme.outlineVariant,
                      width: color == null ? 1 : 2,
                    ),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        cond == 'MISSING' || cond == 'EXTRACTION'
                            ? Icons.close
                            : Icons.circle_outlined,
                        size: 16,
                        color: color ?? Theme.of(context).colorScheme.outline,
                      ),
                      Text(
                        '$n',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        }

        Widget row(List<int> left, List<int> right) => Row(
          children: [
            ...left.map(tooth),
            Container(
              width: 2,
              height: 48,
              color: Theme.of(context).colorScheme.outline,
            ),
            ...right.map(tooth),
          ],
        );

        final used = byTooth.values.map((l) => l.first.s('condition')).toSet();

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            MaxWidth(
              width: 760,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Upper', textAlign: TextAlign.center),
                  row(
                    [18, 17, 16, 15, 14, 13, 12, 11],
                    [21, 22, 23, 24, 25, 26, 27, 28],
                  ),
                  const Divider(height: 24, thickness: 2),
                  row(
                    [48, 47, 46, 45, 44, 43, 42, 41],
                    [31, 32, 33, 34, 35, 36, 37, 38],
                  ),
                  const Text('Lower', textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  Text(
                    'Tap a tooth to record a finding.',
                    style: Theme.of(context).textTheme.bodySmall,
                    textAlign: TextAlign.center,
                  ),
                  if (used.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 12,
                      runSpacing: 6,
                      alignment: WrapAlignment.center,
                      children: [
                        for (final c in used)
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              CircleAvatar(
                                radius: 6,
                                backgroundColor: conditionColor(c),
                              ),
                              const SizedBox(width: 4),
                              Text(
                                humanize(c),
                                style: const TextStyle(fontSize: 12),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ],
                  const SectionTitle('Findings'),
                  if (list.isEmpty)
                    const CardBox(child: Text('No findings recorded'))
                  else
                    Card(
                      child: Column(
                        children: [
                          for (final e in list)
                            ListTile(
                              leading: CircleAvatar(
                                backgroundColor: conditionColor(
                                  e.s('condition'),
                                ).withValues(alpha: 0.2),
                                child: Text(
                                  e.s('toothNumber'),
                                  style: const TextStyle(fontSize: 12),
                                ),
                              ),
                              title: Text(humanize(e.s('condition'))),
                              subtitle: Text(
                                [
                                  if (e.sn('severity') != null)
                                    humanize(e.s('severity')),
                                  Fmt.date(e.d('createdAt')),
                                  if (e.sn('notes') != null) e.s('notes'),
                                ].join(' · '),
                              ),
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
    );
  }

  Future<void> _openTooth(
    BuildContext context,
    WidgetRef ref,
    int tooth,
    List<Json> history,
  ) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) =>
          _ToothSheet(patientId: patientId, tooth: tooth, history: history),
    );
    if (saved == true) ref.invalidate(dentalChartProvider(patientId));
  }
}

class _ToothSheet extends ConsumerStatefulWidget {
  const _ToothSheet({
    required this.patientId,
    required this.tooth,
    required this.history,
  });
  final String patientId;
  final int tooth;
  final List<Json> history;

  @override
  ConsumerState<_ToothSheet> createState() => _ToothSheetState();
}

class _ToothSheetState extends ConsumerState<_ToothSheet> {
  String _condition = 'CARIES';
  String? _severity;
  final _notes = TextEditingController();
  final _surfaces = <String>{};
  bool _busy = false;

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    final ok = await runAction(context, () async {
      await ref.read(apiProvider).post('/api/dental-chart', {
        'patientId': widget.patientId,
        'toothNumber': widget.tooth,
        'condition': _condition,
        'severity': ?_severity,
        for (final s in ['mesial', 'distal', 'occlusal', 'buccal', 'lingual'])
          s: _surfaces.contains(s),
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
    }, success: 'Tooth ${widget.tooth} updated');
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
              'Tooth ${widget.tooth}',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            if (widget.history.isNotEmpty) ...[
              const SizedBox(height: 8),
              for (final h in widget.history.take(3))
                Text(
                  '• ${humanize(h.s('condition'))} — ${Fmt.date(h.d('createdAt'))}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
            ],
            const SizedBox(height: 16),
            const Text('Condition'),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final c in toothConditions)
                  ChoiceChip(
                    label: Text(humanize(c)),
                    selected: _condition == c,
                    selectedColor: conditionColor(c).withValues(alpha: 0.25),
                    onSelected: (_) => setState(() => _condition = c),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            const Text('Severity'),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              children: [
                for (final s in ['MILD', 'MODERATE', 'SEVERE'])
                  ChoiceChip(
                    label: Text(humanize(s)),
                    selected: _severity == s,
                    onSelected: (v) => setState(() => _severity = v ? s : null),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            const Text('Surfaces'),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              children: [
                for (final s in [
                  'mesial',
                  'distal',
                  'occlusal',
                  'buccal',
                  'lingual',
                ])
                  FilterChip(
                    label: Text(humanize(s)),
                    selected: _surfaces.contains(s),
                    onSelected: (v) => setState(
                      () => v ? _surfaces.add(s) : _surfaces.remove(s),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _notes,
              decoration: const InputDecoration(labelText: 'Notes'),
              maxLines: 2,
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: const Text('Save finding'),
            ),
          ],
        ),
      ),
    );
  }
}
