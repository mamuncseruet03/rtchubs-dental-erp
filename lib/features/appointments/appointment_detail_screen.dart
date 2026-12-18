import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';
import '../dashboard/dashboard_screen.dart';

final appointmentProvider = FutureProvider.autoDispose.family<Json, String>((
  ref,
  id,
) async {
  return asMap(await ref.read(apiProvider).get('/api/appointments/$id'));
});

class AppointmentDetailScreen extends ConsumerWidget {
  const AppointmentDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final appt = ref.watch(appointmentProvider(id));
    final session = ref.watch(sessionProvider);
    final api = ref.read(apiProvider);

    void refresh() {
      ref.invalidate(appointmentProvider(id));
      ref.invalidate(todayAppointmentsProvider);
      ref.invalidate(dashboardProvider);
    }

    Future<void> act(Future<void> Function() f, String msg) async {
      if (await runAction(context, f, success: msg)) refresh();
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Appointment')),
      body: AsyncBody(
        value: appt,
        onRetry: () => ref.invalidate(appointmentProvider(id)),
        data: (a) {
          final status = a.s('status');
          final p = a.m('patient');
          final open = !['COMPLETED', 'CANCELLED', 'NO_SHOW'].contains(status);
          final q =
              'patientId=${p.s('id')}&patientName=${Uri.encodeComponent(personName(p))}';
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              MaxWidth(
                width: 720,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CardBox(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  a.s('appointmentNo'),
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium,
                                ),
                              ),
                              StatusChip(status),
                            ],
                          ),
                          const SizedBox(height: 8),
                          InfoRow(
                            'Date',
                            Fmt.date(Fmt.calendarDay(a['scheduledDate'])),
                          ),
                          InfoRow(
                            'Time',
                            '${Fmt.hhmm(a.s('scheduledTime'))} (${a.s('duration')} min)',
                          ),
                          InfoRow('Type', humanize(a.s('appointmentType'))),
                          InfoRow(
                            'Doctor',
                            personName(a.m('doctor'), doctor: true),
                          ),
                          InfoRow('Priority', humanize(a.s('priority'))),
                          InfoRow('Chair', a.s('chairNumber')),
                          InfoRow('Complaint', a.s('chiefComplaint')),
                          InfoRow('Notes', a.s('notes')),
                          if (a.d('checkedInAt') != null)
                            InfoRow('Checked in', Fmt.time(a.d('checkedInAt'))),
                          if (a.d('checkedOutAt') != null)
                            InfoRow(
                              'Checked out',
                              Fmt.time(a.d('checkedOutAt')),
                            ),
                          if (a.sn('cancellationReason') != null)
                            InfoRow('Cancel reason', a.s('cancellationReason')),
                        ],
                      ),
                    ),
                    const SectionTitle('Patient'),
                    Card(
                      child: ListTile(
                        leading: const CircleAvatar(child: Icon(Icons.person)),
                        title: Text(personName(p)),
                        subtitle: Text('${p.s('patientId')} · ${p.s('phone')}'),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (p.sn('phone') != null)
                              IconButton(
                                icon: const Icon(Icons.call),
                                onPressed: () =>
                                    launchUrl(Uri.parse('tel:${p.s('phone')}')),
                              ),
                            const Icon(Icons.chevron_right),
                          ],
                        ),
                        onTap: () => context.go('/patients/${p.s('id')}'),
                      ),
                    ),
                    if (a.l('treatments').isNotEmpty) ...[
                      const SectionTitle('Treatments'),
                      Card(
                        child: Column(
                          children: [
                            for (final t in a.l('treatments'))
                              ListTile(
                                title: Text(
                                  t
                                      .m('procedure')
                                      .s('name', t.s('treatmentNo')),
                                ),
                                subtitle: Text(t.s('treatmentNo')),
                                trailing: StatusChip(t.s('status')),
                                onTap: session.can(Area.treatments)
                                    ? () =>
                                          context.go('/treatments/${t.s('id')}')
                                    : null,
                              ),
                          ],
                        ),
                      ),
                    ],
                    const SectionTitle('Actions'),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (status == 'SCHEDULED')
                          FilledButton.tonalIcon(
                            icon: const Icon(Icons.thumb_up_alt_outlined),
                            label: const Text('Confirm'),
                            onPressed: () => act(
                              () => api.put('/api/appointments/$id', {
                                'status': 'CONFIRMED',
                              }),
                              'Confirmed',
                            ),
                          ),
                        if (status == 'SCHEDULED' || status == 'CONFIRMED')
                          FilledButton.icon(
                            icon: const Icon(Icons.login),
                            label: const Text('Check in'),
                            onPressed: () => act(
                              () => api.post('/api/appointments/$id/check-in'),
                              'Patient checked in',
                            ),
                          ),
                        if (status == 'CHECKED_IN')
                          FilledButton.tonalIcon(
                            icon: const Icon(Icons.play_arrow),
                            label: const Text('Start'),
                            onPressed: () => act(
                              () => api.put('/api/appointments/$id', {
                                'status': 'IN_PROGRESS',
                              }),
                              'Started',
                            ),
                          ),
                        if (status == 'CHECKED_IN' || status == 'IN_PROGRESS')
                          FilledButton.icon(
                            icon: const Icon(Icons.logout),
                            label: const Text('Check out'),
                            onPressed: () => act(
                              () => api.post('/api/appointments/$id/check-out'),
                              'Checked out',
                            ),
                          ),
                        if (open)
                          OutlinedButton.icon(
                            icon: const Icon(Icons.edit_calendar),
                            label: const Text('Reschedule'),
                            onPressed: () => _reschedule(context, ref, a),
                          ),
                        if (open &&
                            (status == 'SCHEDULED' || status == 'CONFIRMED'))
                          OutlinedButton.icon(
                            icon: const Icon(Icons.person_off_outlined),
                            label: const Text('No-show'),
                            onPressed: () => act(
                              () => api.put('/api/appointments/$id', {
                                'status': 'NO_SHOW',
                              }),
                              'Marked as no-show',
                            ),
                          ),
                        if (open)
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Theme.of(context)
                                  .colorScheme
                                  .error,
                            ),
                            icon: const Icon(Icons.cancel_outlined),
                            label: const Text('Cancel'),
                            onPressed: () async {
                              final reason = await _askText(
                                context,
                                'Cancel appointment',
                                'Reason',
                              );
                              if (reason == null) return;
                              await act(
                                () => api.put('/api/appointments/$id', {
                                  'status': 'CANCELLED',
                                  'cancellationReason': reason,
                                }),
                                'Appointment cancelled',
                              );
                            },
                          ),
                        if (session.can(Area.treatments))
                          OutlinedButton.icon(
                            icon: const Icon(Icons.healing),
                            label: const Text('Add treatment'),
                            onPressed: () => context.go(
                              '/treatments/new?$q&appointmentId=$id',
                            ),
                          ),
                        if (session.can(Area.billing))
                          OutlinedButton.icon(
                            icon: const Icon(Icons.post_add),
                            label: const Text('Invoice'),
                            onPressed: () => context.go('/billing/new?$q'),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _reschedule(BuildContext context, WidgetRef ref, Json a) async {
    final d = await showDatePicker(
      context: context,
      initialDate: Fmt.calendarDay(a['scheduledDate']) ?? DateTime.now(),
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime(2035),
    );
    if (d == null || !context.mounted) return;
    final t = await showTimePicker(
      context: context,
      initialTime: const TimeOfDay(hour: 10, minute: 0),
    );
    if (t == null || !context.mounted) return;
    final hhmm =
        '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/api/appointments/$id', {
        'scheduledDate': Fmt.apiDate(d),
        'scheduledTime': hhmm,
      }),
      success: 'Moved to ${Fmt.date(d)} at ${Fmt.hhmm(hhmm)}',
    );
    if (ok) ref.invalidate(appointmentProvider(id));
  }
}

Future<String?> _askText(BuildContext context, String title, String label) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: TextField(
        controller: c,
        autofocus: true,
        decoration: InputDecoration(labelText: label),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Back'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(ctx, c.text.trim()),
          child: const Text('OK'),
        ),
      ],
    ),
  );
}
