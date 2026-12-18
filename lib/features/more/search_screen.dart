import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

final _searchProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  q,
) async {
  if (q.length < 2) return const {};
  return asMap(await ref.read(apiProvider).get('/api/search', query: {'q': q}));
});

/// Global search over patients, appointments, invoices, treatments and staff.
class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});
  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  String _q = '';

  static const _groups = <(String, String, IconData)>[
    ('patients', 'Patients', Icons.person),
    ('appointments', 'Appointments', Icons.event),
    ('invoices', 'Invoices', Icons.receipt_long),
    ('treatments', 'Treatments', Icons.healing),
    ('staff', 'Staff', Icons.badge),
  ];

  /// Web links look like /patients/ID; most map 1:1 onto app routes.
  String? _route(String href) {
    if (href.startsWith('/billing/invoices/'))
      return href.replaceFirst('/billing/invoices/', '/billing/');
    if (href.startsWith('/staff/')) return '/staff';
    for (final p in [
      '/patients/',
      '/appointments/',
      '/billing/',
      '/treatments/',
    ]) {
      if (href.startsWith(p)) return href;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final res = ref.watch(_searchProvider(_q));
    return Scaffold(
      appBar: AppBar(title: const Text('Search')),
      body: MaxWidth(
        child: Column(
          children: [
            SearchBox(
              hint: 'Patients, appointments, invoices...',
              onChanged: (v) => setState(() => _q = v),
            ),
            Expanded(
              child: _q.length < 2
                  ? const EmptyState(
                      icon: Icons.search,
                      text: 'Type at least 2 letters',
                    )
                  : AsyncBody(
                      value: res,
                      data: (r) {
                        final any = _groups.any((g) => r.l(g.$1).isNotEmpty);
                        if (!any)
                          return EmptyState(
                            icon: Icons.search_off,
                            text: 'Nothing found for "$_q"',
                          );
                        return ListView(
                          children: [
                            for (final g in _groups)
                              if (r.l(g.$1).isNotEmpty) ...[
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                  ),
                                  child: SectionTitle(g.$2),
                                ),
                                for (final item in r.l(g.$1))
                                  ListTile(
                                    leading: Icon(g.$3),
                                    title: Text(item.s('label')),
                                    subtitle: Text(item.s('sublabel')),
                                    onTap: () {
                                      final route = _route(item.s('href'));
                                      if (route != null) context.go(route);
                                    },
                                  ),
                              ],
                          ],
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
