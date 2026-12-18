import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/env.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';

class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    final clinic = ref.watch(clinicProvider).value ?? const {};
    final items = <(String, IconData, String, bool)>[
      ('Treatments', Icons.healing, '/treatments', s.can(Area.treatments)),
      (
        'Prescriptions',
        Icons.medication,
        '/prescriptions',
        s.can(Area.prescriptions),
      ),
      ('Lab orders', Icons.biotech, '/lab', s.can(Area.lab)),
      ('Inventory', Icons.inventory_2, '/inventory', s.can(Area.inventory)),
      ('Staff & attendance', Icons.badge, '/staff', s.can(Area.staff)),
      ('Reports', Icons.insights, '/reports', s.can(Area.reports)),
      ('Notifications', Icons.notifications, '/notifications', true),
      ('Search', Icons.search, '/search', true),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 640,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      radius: 24,
                      child: Text(
                        s.name.isNotEmpty ? s.name.characters.first : '?',
                      ),
                    ),
                    title: Text(s.name),
                    subtitle: Text(
                      '${s.email}\n${roleLabel(s.role)} · ${clinic.s('name', s.hospitalName)}',
                    ),
                    isThreeLine: true,
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Column(
                    children: [
                      for (final i in items.where((i) => i.$4))
                        ListTile(
                          leading: Icon(i.$2),
                          title: Text(i.$1),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => context.go(i.$3),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.local_hospital_outlined),
                        title: Text(clinic.s('name', s.hospitalName)),
                        subtitle: Text(
                          [
                            clinic.s('phone'),
                            clinic.s('address'),
                            clinic.s('city'),
                          ].where((e) => e.isNotEmpty).join(' · '),
                        ),
                      ),
                      ListTile(
                        leading: const Icon(Icons.dns_outlined),
                        title: const Text('Server'),
                        subtitle: Text(Env.baseUrl),
                      ),
                      ListTile(
                        leading: Icon(
                          Icons.logout,
                          color: Theme.of(context).colorScheme.error,
                        ),
                        title: Text(
                          'Sign out',
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                        onTap: () async {
                          if (await confirm(
                            context,
                            'Sign out?',
                            'You will need to sign in again.',
                            ok: 'Sign out',
                          )) {
                            await ref.read(authProvider.notifier).logout();
                          }
                        },
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Dental ERP mobile 1.0.0',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
