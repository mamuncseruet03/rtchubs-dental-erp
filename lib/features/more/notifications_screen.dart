import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';

final _notificationsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final r = await ref
      .read(apiProvider)
      .get('/api/notifications', query: {'limit': 50});
  return listFrom(r, ['notifications']);
});

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _icon(String type) {
    final t = type.toUpperCase();
    if (t.contains('APPOINTMENT')) return Icons.event;
    if (t.contains('PAYMENT') || t.contains('INVOICE') || t.contains('BILL'))
      return Icons.payments;
    if (t.contains('INVENTORY') || t.contains('STOCK'))
      return Icons.inventory_2;
    if (t.contains('LAB')) return Icons.biotech;
    return Icons.notifications;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiProvider);
    void refresh() {
      ref.invalidate(_notificationsProvider);
      ref.invalidate(unreadCountProvider);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          TextButton(
            onPressed: () async {
              if (await runAction(
                context,
                () => api.put('/api/notifications', {'all': true}),
                success: 'All marked as read',
              ))
                refresh();
            },
            child: const Text('Mark all read'),
          ),
        ],
      ),
      body: AsyncBody(
        value: ref.watch(_notificationsProvider),
        onRetry: refresh,
        data: (list) {
          if (list.isEmpty)
            return const EmptyState(
              icon: Icons.notifications_none,
              text: 'You are all caught up',
            );
          return RefreshIndicator(
            onRefresh: () async => refresh(),
            child: ListView(
              children: [
                MaxWidth(
                  child: Column(
                    children: [
                      for (final n in list)
                        ListTile(
                          leading: Icon(
                            _icon(n.s('type')),
                            color: n.b('isRead')
                                ? null
                                : Theme.of(context).colorScheme.primary,
                          ),
                          title: Text(
                            n.s('title'),
                            style: TextStyle(
                              fontWeight: n.b('isRead')
                                  ? null
                                  : FontWeight.bold,
                            ),
                          ),
                          subtitle: Text(
                            '${n.s('message')}\n${Fmt.dateTime(n.d('createdAt'))}',
                          ),
                          isThreeLine: true,
                          onTap: n.b('isRead')
                              ? null
                              : () async {
                                  await runAction(
                                    context,
                                    () => api.put('/api/notifications', {
                                      'ids': [n.s('id')],
                                    }),
                                  );
                                  refresh();
                                },
                        ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
