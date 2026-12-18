import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';

class PatientsScreen extends ConsumerStatefulWidget {
  const PatientsScreen({super.key});
  @override
  ConsumerState<PatientsScreen> createState() => _PatientsScreenState();
}

class _PatientsScreenState extends ConsumerState<PatientsScreen> {
  String _q = '';
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Patients')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await context.push('/patients/new');
          setState(() => _version++);
        },
        icon: const Icon(Icons.person_add_alt),
        label: const Text('New patient'),
      ),
      body: MaxWidth(
        child: Column(
          children: [
            SearchBox(
              hint: 'Search name, phone, patient ID',
              onChanged: (v) => setState(() => _q = v),
            ),
            Expanded(
              child: PagedList(
                key: ValueKey('$_q#$_version'),
                emptyIcon: Icons.people_outline,
                emptyText: _q.isEmpty
                    ? 'No patients yet'
                    : 'No patients match "$_q"',
                fetch: (page) async {
                  final r = await api.get(
                    '/api/patients',
                    query: {'page': page, 'limit': 20, 'search': _q},
                  );
                  return (listFrom(r, ['patients']), totalPagesFrom(r));
                },
                itemBuilder: (c, p) => PatientTile(p: p),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class PatientTile extends StatelessWidget {
  const PatientTile({super.key, required this.p});
  final Json p;

  @override
  Widget build(BuildContext context) {
    final name = personName(p);
    final meta = [
      p.s('patientId'),
      if (p.sn('age') != null) '${p.s('age')} y',
      if (p.sn('gender') != null) humanize(p.s('gender')),
    ].join(' · ');
    return ListTile(
      leading: CircleAvatar(
        child: Text(
          name.isNotEmpty ? name.characters.first.toUpperCase() : '?',
        ),
      ),
      title: Text(name),
      subtitle: Text('$meta\n${p.s('phone')}'),
      isThreeLine: true,
      trailing: const Icon(Icons.chevron_right),
      onTap: () => context.go('/patients/${p.s('id')}'),
    );
  }
}
