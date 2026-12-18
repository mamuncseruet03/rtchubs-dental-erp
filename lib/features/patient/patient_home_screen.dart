import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';
import 'patient_notifications.dart';
import 'patient_providers.dart';

class PatientHomeScreen extends ConsumerWidget {
  const PatientHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(patientSessionProvider);
    final dash = ref.watch(patientDashboardProvider);
    final clinic = ref.watch(patientClinicProvider).value;
    final cs = Theme.of(context).colorScheme;

    Future<void> reload() async {
      ref.invalidate(patientDashboardProvider);
      await ref.read(patientDashboardProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        actions: const [NotificationBell()],
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Hello, ${session.firstName}'),
            if (clinic != null)
              Text(
                clinic.s('name'),
                style: Theme.of(context).textTheme.bodySmall,
              ),
          ],
        ),
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: AsyncBody(
          value: dash,
          onRetry: reload,
          data: (d) {
            final stats = d.m('stats');
            final upcoming = d.l('upcomingAppointments');
            final due = d.l('outstandingInvoices');
            final treatments = d.l('recentTreatments');
            final next = upcoming.isEmpty ? null : upcoming.first;
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                MaxWidth(
                  width: 700,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _NextVisit(next: next),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: _Stat(
                              icon: Icons.account_balance_wallet_outlined,
                              color: stats.n('totalOutstanding') > 0
                                  ? Colors.orange
                                  : Colors.green,
                              label: 'Balance due',
                              value: Fmt.money(stats['totalOutstanding'] ?? 0),
                              onTap: () => context.go('/p/bills'),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: _Stat(
                              icon: Icons.verified_outlined,
                              color: Colors.indigo,
                              label: 'Visits completed',
                              value: '${stats.i('totalVisits')}',
                              onTap: () => context.go('/p/appointments'),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'Quick actions',
                        style: TextStyle(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _Action(
                            Icons.event_available_outlined,
                            'Book visit',
                            Colors.teal,
                            () => context.go('/p/appointments/book'),
                          ),
                          const SizedBox(width: 10),
                          _Action(
                            Icons.medication_outlined,
                            'Prescriptions',
                            Colors.deepOrange,
                            () => context.go('/p/records'),
                          ),
                          const SizedBox(width: 10),
                          _Action(
                            Icons.receipt_long_outlined,
                            'Pay bills',
                            Colors.green,
                            () => context.go('/p/bills'),
                          ),
                          const SizedBox(width: 10),
                          _Action(
                            Icons.person_outline,
                            'Profile',
                            Colors.indigo,
                            () => context.go('/p/profile'),
                          ),
                        ],
                      ),
                      if (upcoming.length > 1) ...[
                        const SectionTitle('Upcoming visits'),
                        Card(
                          child: Column(
                            children: [
                              for (final a in upcoming.skip(1))
                                AppointmentTile(a: a),
                            ],
                          ),
                        ),
                      ],
                      if (due.isNotEmpty) ...[
                        const SectionTitle('Bills to pay'),
                        Card(
                          child: Column(
                            children: [
                              for (final inv in due)
                                ListTile(
                                  leading: Icon(
                                    Icons.receipt_long,
                                    color: cs.primary,
                                  ),
                                  title: Text(inv.s('invoiceNo')),
                                  subtitle: Text(
                                    inv.d('dueDate') != null
                                        ? 'Due ${Fmt.date(inv.d('dueDate'))}'
                                        : 'No due date',
                                  ),
                                  trailing: Text(
                                    Fmt.money(inv['balanceAmount']),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  onTap: () =>
                                      context.go('/p/bills/${inv.s('id')}'),
                                ),
                            ],
                          ),
                        ),
                      ],
                      if (treatments.isNotEmpty) ...[
                        const SectionTitle('Recent treatments'),
                        Card(
                          child: Column(
                            children: [
                              for (final t in treatments)
                                ListTile(
                                  leading: const Icon(Icons.healing_outlined),
                                  title: Text(
                                    t.m('procedure').s('name', 'Treatment'),
                                  ),
                                  subtitle: Text(
                                    '${Fmt.date(t.d('createdAt'))} · ${personName(t.m('doctor'), doctor: true)}',
                                  ),
                                  trailing: StatusChip(t.s('status')),
                                ),
                            ],
                          ),
                        ),
                      ],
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

class _NextVisit extends StatelessWidget {
  const _NextVisit({required this.next});
  final Json? next;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        gradient: LinearGradient(
          colors: [cs.primary, cs.primary.withValues(alpha: 0.75)],
        ),
      ),
      child: next == null
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'No upcoming visit',
                  style: TextStyle(
                    color: cs.onPrimary,
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Book your next check-up in a few taps.',
                  style: TextStyle(color: cs.onPrimary.withValues(alpha: 0.85)),
                ),
                const SizedBox(height: 12),
                FilledButton.tonal(
                  onPressed: () => context.go('/p/appointments/book'),
                  child: const Text('Book a visit'),
                ),
              ],
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Next visit',
                  style: TextStyle(color: cs.onPrimary.withValues(alpha: 0.85)),
                ),
                const SizedBox(height: 4),
                Text(
                  '${Fmt.date(Fmt.calendarDay(next!['scheduledDate']))} · ${Fmt.hhmm(next!.s('scheduledTime'))}',
                  style: TextStyle(
                    color: cs.onPrimary,
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${personName(next!.m('doctor'), doctor: true)} · ${humanize(next!.s('appointmentType'))}',
                  style: TextStyle(color: cs.onPrimary.withValues(alpha: 0.9)),
                ),
              ],
            ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({
    required this.icon,
    required this.color,
    required this.label,
    required this.value,
    required this.onTap,
  });
  final IconData icon;
  final Color color;
  final String label, value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          color: color.withValues(alpha: 0.08),
          border: Border.all(color: color.withValues(alpha: 0.22)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color),
            const SizedBox(height: 8),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                style: Theme.of(context).textTheme.titleLarge
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
            ),
            Text(label, style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action(this.icon, this.label, this.color, this.onTap);
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Expanded(
      child: Material(
        color: cs.surface,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: cs.outlineVariant),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(icon, color: color, size: 24),
                ),
                const SizedBox(height: 8),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    label,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// One appointment row, shared by the home and visits screens.
class AppointmentTile extends StatelessWidget {
  const AppointmentTile({
    super.key,
    required this.a,
    this.trailing,
    this.onTap,
  });
  final Json a;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: const Icon(Icons.schedule),
      title: Text(
        '${Fmt.date(Fmt.calendarDay(a['scheduledDate']))} · ${Fmt.hhmm(a.s('scheduledTime'))}',
      ),
      subtitle: Text(
        '${personName(a.m('doctor'), doctor: true)} · ${humanize(a.s('appointmentType'))}',
      ),
      trailing: trailing ?? StatusChip(a.s('status')),
      onTap: onTap,
    );
  }
}
