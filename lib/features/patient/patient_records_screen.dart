import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';
import '../../core/widgets.dart';
import 'patient_notifications.dart';
import 'patient_providers.dart';

/// Prescriptions, treatment history and documents in one place.
class PatientRecordsScreen extends StatelessWidget {
  const PatientRecordsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My records'),
          actions: const [NotificationBell()],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Prescriptions'),
              Tab(text: 'Treatments'),
              Tab(text: 'Documents'),
            ],
          ),
        ),
        floatingActionButton: const _UploadPhotoButton(),
        body: const TabBarView(
          children: [_Prescriptions(), _Treatments(), _Documents()],
        ),
      ),
    );
  }
}

class _UploadPhotoButton extends ConsumerWidget {
  const _UploadPhotoButton();

  Future<void> _pick(
    BuildContext context,
    WidgetRef ref,
    ImageSource src,
  ) async {
    final x = await ImagePicker().pickImage(
      source: src,
      maxWidth: 2000,
      imageQuality: 85,
    );
    if (x == null || !context.mounted) return;
    final ok = await runAction(context, () async {
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(
          x.path,
          filename: x.name,
          contentType: DioMediaType(
            'image',
            x.name.toLowerCase().endsWith('png') ? 'png' : 'jpeg',
          ),
        ),
        'category': 'other',
        'description': 'Photo sent from the patient app',
      });
      await ref
          .read(patientApiProvider)
          .upload('/api/patient-portal/upload-photo', form);
    }, success: 'Photo sent to the clinic');
    if (ok) ref.invalidate(patientRecordsProvider('documents'));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return FloatingActionButton.extended(
      icon: const Icon(Icons.add_a_photo_outlined),
      label: const Text('Send photo'),
      onPressed: () => showModalBottomSheet<void>(
        useRootNavigator: true,
        context: context,
        builder: (c) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: const Text('Take a photo'),
                onTap: () {
                  Navigator.pop(c);
                  _pick(context, ref, ImageSource.camera);
                },
              ),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined),
                title: const Text('Choose from library'),
                onTap: () {
                  Navigator.pop(c);
                  _pick(context, ref, ImageSource.gallery);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

Widget _wrap(List<Widget> children) => ListView(
  padding: const EdgeInsets.all(16),
  children: [
    MaxWidth(
      width: 700,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    ),
  ],
);

Widget _empty(IconData icon, String text) => ListView(
  children: [
    SizedBox(
      height: 360,
      child: EmptyState(icon: icon, text: text),
    ),
  ],
);

class _Prescriptions extends ConsumerWidget {
  const _Prescriptions();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientPrescriptionsProvider);
    Future<void> reload() async {
      ref.invalidate(patientPrescriptionsProvider);
      await ref.read(patientPrescriptionsProvider.future);
    }

    return RefreshIndicator(
      onRefresh: reload,
      child: AsyncBody(
        value: value,
        onRetry: reload,
        data: (list) {
          if (list.isEmpty)
            return _empty(Icons.medication_outlined, 'No prescriptions yet.');
          return _wrap([
            for (final p in list)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(Icons.medication_outlined),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                p.s('prescriptionNo'),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            Text(Fmt.date(p.d('createdAt'))),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          personName(p.m('doctor'), doctor: true),
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                        if (p.sn('diagnosis') != null) ...[
                          const SizedBox(height: 6),
                          Text('Diagnosis: ${p.s('diagnosis')}'),
                        ],
                        const Divider(height: 20),
                        for (final m in p.l('medications'))
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 4),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${m.m('medication').s('name', 'Medicine')}'
                                  '${m.m('medication').sn('strength') != null ? ' ${m.m('medication').s('strength')}' : ''}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  '${m.s('dosage')} · ${m.s('frequency')} · ${m.s('duration')}',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                if (m.sn('instructions') != null)
                                  Text(
                                    m.s('instructions'),
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodySmall,
                                  ),
                              ],
                            ),
                          ),
                        if (p.sn('notes') != null) ...[
                          const Divider(height: 20),
                          Text('Notes: ${p.s('notes')}'),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
          ]);
        },
      ),
    );
  }
}

class _Treatments extends ConsumerWidget {
  const _Treatments();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientRecordsProvider('treatments'));
    Future<void> reload() async {
      ref.invalidate(patientRecordsProvider('treatments'));
      await ref.read(patientRecordsProvider('treatments').future);
    }

    return RefreshIndicator(
      onRefresh: reload,
      child: AsyncBody(
        value: value,
        onRetry: reload,
        data: (list) {
          if (list.isEmpty)
            return _empty(
              Icons.healing_outlined,
              'No treatments recorded yet.',
            );
          return _wrap([
            Card(
              child: Column(
                children: [
                  for (final t in list)
                    ListTile(
                      leading: const Icon(Icons.healing_outlined),
                      title: Text(t.m('procedure').s('name', 'Treatment')),
                      subtitle: Text(
                        [
                          Fmt.date(t.d('createdAt')),
                          personName(t.m('doctor'), doctor: true),
                          if (t.sn('toothNumbers') != null)
                            'Tooth ${t.s('toothNumbers')}',
                        ].join(' · '),
                      ),
                      trailing: StatusChip(t.s('status')),
                    ),
                ],
              ),
            ),
          ]);
        },
      ),
    );
  }
}

class _Documents extends ConsumerWidget {
  const _Documents();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(patientRecordsProvider('documents'));
    Future<void> reload() async {
      ref.invalidate(patientRecordsProvider('documents'));
      await ref.read(patientRecordsProvider('documents').future);
    }

    return RefreshIndicator(
      onRefresh: reload,
      child: AsyncBody(
        value: value,
        onRetry: reload,
        data: (list) {
          if (list.isEmpty)
            return _empty(
              Icons.description_outlined,
              'No documents or X-rays yet.',
            );
          return _wrap([
            Card(
              child: Column(
                children: [
                  for (final d in list)
                    ListTile(
                      leading: const Icon(Icons.description_outlined),
                      title: Text(d.s('originalName', d.s('fileName'))),
                      subtitle: Text(
                        '${humanize(d.s('documentType'))} · ${Fmt.date(d.d('createdAt'))}',
                      ),
                    ),
                ],
              ),
            ),
          ]);
        },
      ),
    );
  }
}
