import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'patient_providers.dart';

class _Dest {
  const _Dest(this.path, this.label, this.icon, this.selectedIcon);
  final String path;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

const _dests = <_Dest>[
  _Dest('/p', 'Home', Icons.home_outlined, Icons.home),
  _Dest('/p/appointments', 'Visits', Icons.event_outlined, Icons.event),
  _Dest('/p/bills', 'Bills', Icons.receipt_long_outlined, Icons.receipt_long),
  _Dest('/p/records', 'Records', Icons.folder_open_outlined, Icons.folder),
  _Dest('/p/profile', 'Profile', Icons.person_outline, Icons.person),
];

/// Bottom navigation (phones) or a side rail (tablets) for the patient app.
class PatientShell extends ConsumerWidget {
  const PatientShell({super.key, required this.location, required this.child});
  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Load the clinic early so amounts use the clinic's currency.
    ref.watch(patientClinicProvider);

    var index = 0;
    for (var i = 1; i < _dests.length; i++) {
      if (location.startsWith(_dests[i].path)) index = i;
    }
    // Forms live under Profile.
    if (location.startsWith('/p/forms')) index = 4;
    void go(int i) => context.go(_dests[i].path);
    final wide = MediaQuery.of(context).size.width >= 840;

    if (wide) {
      return Scaffold(
        body: Row(
          children: [
            NavigationRail(
              selectedIndex: index,
              onDestinationSelected: go,
              labelType: NavigationRailLabelType.all,
              destinations: [
                for (final d in _dests)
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
        destinations: [
          for (final d in _dests)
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
