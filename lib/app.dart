import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'core/auth.dart';
import 'core/patient_auth.dart';
import 'core/theme.dart';
import 'features/appointments/appointment_detail_screen.dart';
import 'features/appointments/appointment_form_screen.dart';
import 'features/appointments/appointments_screen.dart';
import 'features/auth/login_screen.dart';
import 'features/billing/invoice_detail_screen.dart';
import 'features/billing/invoice_form_screen.dart';
import 'features/billing/invoice_pdf_screen.dart';
import 'features/billing/invoices_screen.dart';
import 'features/dashboard/dashboard_screen.dart';
import 'features/inventory/inventory_screen.dart';
import 'features/lab/lab_screens.dart';
import 'features/more/more_screen.dart';
import 'features/more/notifications_screen.dart';
import 'features/more/search_screen.dart';
import 'features/patient/patient_appointments_screen.dart';
import 'features/patient/patient_bills_screen.dart';
import 'features/patient/patient_forms_screen.dart';
import 'features/patient/patient_home_screen.dart';
import 'features/patient/patient_notifications.dart';
import 'features/patient/patient_profile_screen.dart';
import 'features/patient/patient_records_screen.dart';
import 'features/patient/patient_shell.dart';
import 'features/patients/patient_detail_screen.dart';
import 'features/patients/patient_form_screen.dart';
import 'features/patients/patients_screen.dart';
import 'features/prescriptions/prescription_screens.dart';
import 'features/reports/reports_screen.dart';
import 'features/shell/app_shell.dart';
import 'features/staff/staff_screen.dart';
import 'features/treatments/treatment_screens.dart';

class DentalErpApp extends ConsumerWidget {
  const DentalErpApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    return MaterialApp.router(
      title: 'Digital DentAP',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      routerConfig: router,
    );
  }
}

/// Bridges auth changes to go_router so redirects re-run.
class _AuthListenable extends ChangeNotifier {
  void ping() => notifyListeners();
}

final routerProvider = Provider<GoRouter>((ref) {
  final listenable = _AuthListenable();
  ref.listen(authProvider, (_, _) => listenable.ping());
  ref.listen(patientAuthProvider, (_, _) => listenable.ping());
  ref.onDispose(listenable.dispose);

  String? guard(Area area) {
    final s = ref.read(authProvider).session;
    if (s != null && !s.can(area)) return '/';
    return null;
  }

  return GoRouter(
    initialLocation: '/',
    refreshListenable: listenable,
    redirect: (context, state) {
      final auth = ref.read(authProvider);
      final patient = ref.read(patientAuthProvider);
      final atLogin = state.matchedLocation == '/login';
      final inPatientArea = state.matchedLocation.startsWith('/p');
      if (!auth.ready || !patient.ready) return atLogin ? null : '/login';
      if (auth.loggedIn) {
        // Staff never see the patient area.
        if (atLogin || inPatientArea) return '/';
        return null;
      }
      if (patient.loggedIn) {
        if (atLogin || !inPatientArea) return '/p';
        return null;
      }
      return atLogin ? null : '/login';
    },
    routes: [
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      ShellRoute(
        builder: (context, state, child) =>
            PatientShell(location: state.uri.path, child: child),
        routes: [
          GoRoute(path: '/p', builder: (_, _) => const PatientHomeScreen()),
          GoRoute(
            path: '/p/appointments',
            builder: (_, _) => const PatientAppointmentsScreen(),
            routes: [
              GoRoute(
                path: 'book',
                builder: (_, s) => PatientBookScreen(
                  reschedule: s.extra as Map<String, dynamic>?,
                ),
              ),
            ],
          ),
          GoRoute(
            path: '/p/bills',
            builder: (_, _) => const PatientBillsScreen(),
            routes: [
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    PatientBillDetailScreen(id: s.pathParameters['id']!),
                routes: [
                  GoRoute(
                    path: 'pdf',
                    builder: (_, s) =>
                        PatientBillPdfScreen(id: s.pathParameters['id']!),
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/p/records',
            builder: (_, _) => const PatientRecordsScreen(),
          ),
          GoRoute(
            path: '/p/notifications',
            builder: (_, _) => const PatientNotificationsScreen(),
          ),
          GoRoute(
            path: '/p/forms',
            builder: (_, _) => const PatientFormsScreen(),
            routes: [
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    PatientFormFillScreen(id: s.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/p/profile',
            builder: (_, _) => const PatientProfileScreen(),
          ),
        ],
      ),
      ShellRoute(
        builder: (context, state, child) =>
            AppShell(location: state.uri.path, child: child),
        routes: [
          GoRoute(path: '/', builder: (_, _) => const DashboardScreen()),
          GoRoute(path: '/search', builder: (_, _) => const SearchScreen()),
          GoRoute(
            path: '/notifications',
            builder: (_, _) => const NotificationsScreen(),
          ),
          GoRoute(path: '/more', builder: (_, _) => const MoreScreen()),
          GoRoute(
            path: '/patients',
            builder: (_, _) => const PatientsScreen(),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, _) => const PatientFormScreen(),
              ),
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    PatientDetailScreen(id: s.pathParameters['id']!),
                routes: [
                  GoRoute(
                    path: 'edit',
                    builder: (_, s) =>
                        PatientFormScreen(id: s.pathParameters['id']),
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/appointments',
            builder: (_, _) => const AppointmentsScreen(),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, s) => AppointmentFormScreen(
                  patientId: s.uri.queryParameters['patientId'],
                  patientName: s.uri.queryParameters['patientName'],
                ),
              ),
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    AppointmentDetailScreen(id: s.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/billing',
            redirect: (_, _) => guard(Area.billing),
            builder: (_, _) => const InvoicesScreen(),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, s) => InvoiceFormScreen(
                  patientId: s.uri.queryParameters['patientId'],
                  patientName: s.uri.queryParameters['patientName'],
                ),
              ),
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    InvoiceDetailScreen(id: s.pathParameters['id']!),
                routes: [
                  GoRoute(
                    path: 'pdf',
                    builder: (_, s) =>
                        InvoicePdfScreen(id: s.pathParameters['id']!),
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/treatments',
            redirect: (_, _) => guard(Area.treatments),
            builder: (_, _) => const TreatmentsScreen(),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, s) => TreatmentFormScreen(
                  patientId: s.uri.queryParameters['patientId'],
                  patientName: s.uri.queryParameters['patientName'],
                  appointmentId: s.uri.queryParameters['appointmentId'],
                ),
              ),
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    TreatmentDetailScreen(id: s.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/prescriptions',
            redirect: (_, _) => guard(Area.prescriptions),
            builder: (_, _) => const PrescriptionsScreen(),
            routes: [
              GoRoute(
                path: 'new',
                builder: (_, s) => PrescriptionFormScreen(
                  patientId: s.uri.queryParameters['patientId'],
                  patientName: s.uri.queryParameters['patientName'],
                ),
              ),
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    PrescriptionDetailScreen(id: s.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/lab',
            redirect: (_, _) => guard(Area.lab),
            builder: (_, _) => const LabOrdersScreen(),
            routes: [
              GoRoute(
                path: ':id',
                builder: (_, s) =>
                    LabOrderDetailScreen(id: s.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/inventory',
            redirect: (_, _) => guard(Area.inventory),
            builder: (_, _) => const InventoryScreen(),
          ),
          GoRoute(
            path: '/staff',
            redirect: (_, _) => guard(Area.staff),
            builder: (_, _) => const StaffScreen(),
          ),
          GoRoute(
            path: '/reports',
            redirect: (_, _) => guard(Area.reports),
            builder: (_, _) => const ReportsScreen(),
          ),
        ],
      ),
    ],
  );
});
