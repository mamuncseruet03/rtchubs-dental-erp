import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';

final patientNotificationsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final r = await ref
      .read(patientApiProvider)
      .get('/api/patient-portal/notifications');
  return listFrom(r, ['notifications']);
});

/// Time (ms since epoch) the patient last opened the notifications screen.
class _SeenNotifier extends Notifier<int> {
  String get _key =>
      'patient_notif_seen_${ref.read(patientSessionProvider).phone}';

  @override
  int build() {
    _load();
    return 0;
  }

  Future<void> _load() async {
    final p = await SharedPreferences.getInstance();
    state = p.getInt(_key) ?? 0;
  }

  Future<void> markSeen() async {
    final now = DateTime.now().millisecondsSinceEpoch;
    state = now;
    final p = await SharedPreferences.getInstance();
    await p.setInt(_key, now);
  }
}

final _seenProvider = NotifierProvider<_SeenNotifier, int>(_SeenNotifier.new);

int _unread(List<Json> items, int seen) => items
    .where(
      (n) =>
          (DateTime.tryParse(n.s('createdAt'))?.millisecondsSinceEpoch ?? 0) >
          seen,
    )
    .length;

/// Bell with an unread badge, for the top right of the patient screens.
class NotificationBell extends ConsumerWidget {
  const NotificationBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(patientNotificationsProvider).value ?? const [];
    final seen = ref.watch(_seenProvider);
    final count = _unread(items, seen);
    return IconButton(
      tooltip: 'Notifications',
      onPressed: () => context.push('/p/notifications'),
      icon: Badge(
        isLabelVisible: count > 0,
        label: Text(count > 9 ? '9+' : '$count'),
        child: const Icon(Icons.notifications_outlined),
      ),
    );
  }
}

IconData _iconFor(String type) => switch (type) {
  'appointment' => Icons.event_available_outlined,
  'cancelled' => Icons.event_busy_outlined,
  'bill' => Icons.receipt_long_outlined,
  'prescription' => Icons.medication_outlined,
  _ => Icons.notifications_outlined,
};

class PatientNotificationsScreen extends ConsumerStatefulWidget {
  const PatientNotificationsScreen({super.key});
  @override
  ConsumerState<PatientNotificationsScreen> createState() => _NotifState();
}

class _NotifState extends ConsumerState<PatientNotificationsScreen> {
  // Items newer than this are shown as new; fixed when the screen opens.
  late final int _seenAtOpen = ref.read(_seenProvider);

  @override
  void dispose() {
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(_seenProvider.notifier).markSeen());
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(patientNotificationsProvider);
    final cs = Theme.of(context).colorScheme;
    Future<void> reload() async {
      ref.invalidate(patientNotificationsProvider);
      await ref.read(patientNotificationsProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        leading: BackButton(
          onPressed: () => context.canPop() ? context.pop() : context.go('/p'),
        ),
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
                      icon: Icons.notifications_none,
                      text: 'You are all caught up.',
                    ),
                  ),
                ],
              );
            }
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                MaxWidth(
                  width: 700,
                  child: Column(
                    children: [
                      for (final n in list)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: _Tile(
                            n: n,
                            isNew:
                                (DateTime.tryParse(n.s('createdAt'))
                                        ?.millisecondsSinceEpoch ??
                                    0) >
                                _seenAtOpen,
                            color: cs.primary,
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

class _Tile extends StatelessWidget {
  const _Tile({required this.n, required this.isNew, required this.color});
  final Json n;
  final bool isNew;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final when = DateTime.tryParse(n.s('createdAt'))?.toLocal();
    return CardBox(
      child: InkWell(
        onTap: () => context.go(n.s('link', '/p')),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CircleAvatar(
              backgroundColor: color.withValues(alpha: 0.12),
              child: Icon(_iconFor(n.s('type')), color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    n.s('title'),
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 2),
                  Text(n.s('message')),
                  const SizedBox(height: 4),
                  Text(
                    Fmt.dateTime(when),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
            if (isNew)
              Container(
                width: 10,
                height: 10,
                margin: const EdgeInsets.only(top: 6),
                decoration: BoxDecoration(color: color, shape: BoxShape.circle),
              ),
          ],
        ),
      ),
    );
  }
}
