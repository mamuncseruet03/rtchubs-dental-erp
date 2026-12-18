import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'core/env.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Env.load();
  // No automatic retries: a failed request shows an error with a "Try again" button.
  runApp(ProviderScope(retry: (_, _) => null, child: const DentalErpApp()));
}
