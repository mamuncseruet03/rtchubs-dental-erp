import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/env.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';
import 'patient_notifications.dart';
import 'patient_providers.dart';

class PatientProfileScreen extends ConsumerWidget {
  const PatientProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(patientSessionProvider);
    final clinic = ref.watch(patientClinicProvider).value;
    final cs = Theme.of(context).colorScheme;
    final address = clinic == null
        ? ''
        : [
            clinic.s('address'),
            clinic.s('city'),
            clinic.s('state'),
            clinic.s('pincode'),
          ].where((e) => e.isNotEmpty).join(', ');

    return Scaffold(
      appBar: AppBar(
        title: const Text('My profile'),
        actions: const [NotificationBell()],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          MaxWidth(
            width: 700,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CardBox(
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 28,
                        backgroundColor: cs.primaryContainer,
                        child: Text(
                          s.name.isEmpty ? '?' : s.name[0].toUpperCase(),
                          style: TextStyle(
                            fontSize: 24,
                            fontWeight: FontWeight.bold,
                            color: cs.onPrimaryContainer,
                          ),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.name,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            Text(
                              'Patient ID ${s.patientNo}',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SectionTitle('My details'),
                CardBox(
                  child: Column(
                    children: [
                      InfoRow('Phone', s.phone),
                      InfoRow('Email', s.email),
                    ],
                  ),
                ),
                const SectionTitle('Forms'),
                CardBox(
                  child: ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.assignment_outlined),
                    title: const Text('My forms'),
                    subtitle: const Text('Fill and review clinic forms'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/p/forms'),
                  ),
                ),
                if (clinic != null) ...[
                  const SectionTitle('My clinic'),
                  CardBox(
                    child: Column(
                      children: [
                        InfoRow('Clinic', clinic.s('name')),
                        InfoRow('Phone', clinic.sn('phone')),
                        InfoRow('Email', clinic.sn('email')),
                        InfoRow('Address', address),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                Text(
                  'Server: ${Env.baseUrl}',
                  style: Theme.of(context).textTheme.bodySmall,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(foregroundColor: cs.error),
                  icon: const Icon(Icons.logout),
                  label: const Text('Sign out'),
                  onPressed: () async {
                    if (!await confirm(
                      context,
                      'Sign out?',
                      'You will need a new code to sign in again.',
                      ok: 'Sign out',
                    ))
                      return;
                    await ref.read(patientAuthProvider.notifier).logout();
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
