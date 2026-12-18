import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/patient_auth.dart';

const _base = '/api/patient-portal';

final patientDashboardProvider = FutureProvider.autoDispose<Json>((ref) async {
  final r = await ref.read(patientApiProvider).get('$_base/dashboard');
  return asMap(r);
});

/// Clinic details (also sets the currency used by money formatting).
final patientClinicProvider = FutureProvider<Json>((ref) async {
  final r = await ref.read(patientApiProvider).get('$_base/clinic');
  final clinic = asMap(asMap(r)['clinic']);
  final cur = clinic.sn('currency');
  if (cur != null) Fmt.currency = cur;
  return clinic;
});

final patientAppointmentsProvider = FutureProvider.autoDispose
    .family<List<Json>, String>((ref, filter) async {
      final r = await ref
          .read(patientApiProvider)
          .get('$_base/appointments', query: {'filter': filter, 'limit': 50});
      return listFrom(r, ['appointments']);
    });

final patientBillsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final r = await ref
      .read(patientApiProvider)
      .get('$_base/bills', query: {'limit': 50});
  return listFrom(r, ['invoices']);
});

final patientPrescriptionsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final r = await ref.read(patientApiProvider).get('$_base/prescriptions');
  return listFrom(r, ['prescriptions']);
});

/// tab: treatments | documents
final patientRecordsProvider = FutureProvider.autoDispose
    .family<List<Json>, String>((ref, tab) async {
      final r = await ref
          .read(patientApiProvider)
          .get('$_base/records', query: {'tab': tab});
      return listFrom(r, [tab]);
    });

final patientDoctorsProvider = FutureProvider.autoDispose<List<Json>>((
  ref,
) async {
  final r = await ref.read(patientApiProvider).get('$_base/doctors');
  return listFrom(r, ['doctors']);
});

typedef SlotQuery = ({String doctorId, String date});

final patientSlotsProvider = FutureProvider.autoDispose.family<Json, SlotQuery>(
  (ref, q) async {
    final r = await ref
        .read(patientApiProvider)
        .get('$_base/slots', query: {'doctorId': q.doctorId, 'date': q.date});
    return asMap(r);
  },
);
