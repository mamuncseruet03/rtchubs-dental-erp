import 'package:material_ui/material_ui.dart';

class AppTheme {
  static const seed = Color(0xFF0E7C86); // teal, dental

  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness b) {
    final scheme = ColorScheme.fromSeed(seedColor: seed, brightness: b);
    return ThemeData(
      colorScheme: scheme,
      useMaterial3: true,
      scaffoldBackgroundColor: b == Brightness.light
          ? const Color(0xFFF4F8F9)
          : null,
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: scheme.surface,
        indicatorColor: scheme.primaryContainer,
        labelTextStyle: WidgetStatePropertyAll(
          const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(0, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(0, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      chipTheme: ChipThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      appBarTheme: AppBarTheme(
        centerTitle: false,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 1,
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: scheme.outlineVariant),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        filled: true,
        fillColor: scheme.surface,
        isDense: true,
      ),
      listTileTheme: const ListTileThemeData(
        contentPadding: EdgeInsets.symmetric(horizontal: 16),
      ),
    );
  }
}

/// Colour for a status value (appointments, invoices, lab orders, treatments).
Color statusColor(String status, ColorScheme cs) {
  switch (status) {
    case 'COMPLETED':
    case 'PAID':
    case 'DELIVERED':
    case 'FITTED':
    case 'PRESENT':
    case 'sufficient':
    case 'HEALTHY':
      return Colors.green.shade600;
    case 'CONFIRMED':
    case 'READY':
    case 'PARTIALLY_PAID':
      return Colors.blue.shade600;
    case 'CHECKED_IN':
    case 'IN_PROGRESS':
    case 'SENT_TO_LAB':
    case 'QUALITY_CHECK':
    case 'LATE':
    case 'HALF_DAY':
      return Colors.orange.shade700;
    case 'CANCELLED':
    case 'NO_SHOW':
    case 'OVERDUE':
    case 'REMAKE_REQUIRED':
    case 'ABSENT':
    case 'OUT_OF_STOCK':
    case 'out_of_stock':
    case 'REFUNDED':
      return Colors.red.shade600;
    case 'LOW_STOCK':
    case 'low':
    case 'low_stock':
    case 'PENDING':
      return Colors.amber.shade800;
    default:
      return cs.primary;
  }
}
