import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/providers.dart';

class _Dest {
  const _Dest(this.path, this.label, this.icon, this.selectedIcon);
  final String path;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

/// Bottom navigation (phones) or a side rail (tablets/web), by role.
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.location, required this.child});
  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    // Load clinic currency early so amounts format correctly everywhere.
    ref.watch(clinicProvider);

    final dests = <_Dest>[
      const _Dest(
        '/',
        'Home',
        Icons.space_dashboard_outlined,
        Icons.space_dashboard,
      ),
      const _Dest(
        '/appointments',
        'Schedule',
        Icons.event_outlined,
        Icons.event,
      ),
      const _Dest('/patients', 'Patients', Icons.people_outline, Icons.people),
      if (session.can(Area.billing))
        const _Dest(
          '/billing',
          'Billing',
          Icons.receipt_long_outlined,
          Icons.receipt_long,
        ),
      const _Dest('/more', 'More', Icons.menu, Icons.menu_open),
    ];

    int index = dests.length - 1; // anything else lives under "More"
    for (var i = 0; i < dests.length; i++) {
      final p = dests[i].path;
      if (p == '/' ? location == '/' : location.startsWith(p)) {
        index = i;
        break;
      }
    }

    void go(int i) => context.go(dests[i].path);
    final wide = MediaQuery.of(context).size.width >= 840;

    if (wide) {
      return Scaffold(
        body: Row(
          children: [
            NavigationRail(
              selectedIndex: index,
              onDestinationSelected: go,
              labelType: NavigationRailLabelType.all,
              leading: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Icon(
                  Icons.medical_services,
                  color: Theme.of(context).colorScheme.primary,
                  size: 32,
                ),
              ),
              destinations: [
                for (final d in dests)
                  NavigationRailDestination(
                    icon: Icon(d.icon),
                    selectedIcon: Icon(d.selectedIcon),
                    label: Text(d.label),
                  ),
              ],
            ),
            const VerticalDivider(width: 1),
            Expanded(child: child),
          ],
        ),
      );
    }

    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: go,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: [
          for (final d in dests)
            NavigationDestination(
              icon: Icon(d.icon),
              selectedIcon: Icon(d.selectedIcon),
              label: d.label,
            ),
        ],
      ),
    );
  }
}
