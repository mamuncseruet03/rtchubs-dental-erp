import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pdf/pdf.dart' show PdfPageFormat;
import 'package:printing/printing.dart';

import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets.dart';
import 'invoice_detail_screen.dart';
import 'invoice_pdf.dart';

/// Shows the invoice as a PDF with Print and Download buttons.
/// Works on web, iOS, Android and desktop (via the `printing` package).
class InvoicePdfScreen extends ConsumerWidget {
  const InvoicePdfScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final invoice = ref.watch(invoiceProvider(id));
    // Wait for the clinic profile so currency and clinic details are correct.
    final clinic = ref.watch(clinicProvider);

    final inv = invoice.value;
    final c = clinic.value;
    if (inv != null && c != null) {
      return InvoicePdfView(
        key: ValueKey('${inv.s('id')}-${inv.s('updatedAt')}'),
        invoice: inv,
        clinic: c,
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Invoice PDF')),
      body: AsyncBody(
        value: invoice,
        onRetry: () => ref.invalidate(invoiceProvider(id)),
        data: (_) => AsyncBody(
          value: clinic,
          onRetry: () => ref.invalidate(clinicProvider),
          data: (_) => const SizedBox.shrink(),
        ),
      ),
    );
  }
}

class InvoicePdfView extends StatefulWidget {
  const InvoicePdfView({
    super.key,
    required this.invoice,
    required this.clinic,
    this.onBack,
  });
  final Json invoice;
  final Json clinic;

  /// Where the app bar back button goes; null uses the normal back stack.
  final VoidCallback? onBack;

  @override
  State<InvoicePdfView> createState() => InvoicePdfViewState();
}

class InvoicePdfViewState extends State<InvoicePdfView> {
  // Built once and reused by the preview, the Print button and the Download button.
  late final Future<Uint8List> _bytes = buildInvoicePdf(
    widget.invoice,
    widget.clinic,
    PdfPageFormat.a4,
  );
  bool _busy = false;

  String get _fileName => '${widget.invoice.s('invoiceNo', 'invoice')}.pdf';

  Future<void> _download() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      // Web: saves the file through the browser. iOS/Android: opens the share sheet (Save to Files, AirDrop, …).
      await Printing.sharePdf(bytes: await _bytes, filename: _fileName);
    } catch (e) {
      if (mounted)
        showSnack(context, 'Could not save the PDF: $e', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _print() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await Printing.layoutPdf(
        name: _fileName,
        format: PdfPageFormat.a4,
        onLayout: (_) => _bytes,
      );
    } catch (e) {
      if (mounted) showSnack(context, 'Could not print: $e', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Invoice PDF'),
        leading: widget.onBack == null
            ? null
            : BackButton(onPressed: widget.onBack),
        actions: [
          if (_busy)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 12),
              child: Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            ),
          const SizedBox(width: 4),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: PdfPreview(
              build: (_) => _bytes,
              pdfFileName: _fileName,
              // Our own Download / Print buttons live in the app bar (themed like the rest of the app).
              useActions: false,
              canChangePageFormat: false,
              canChangeOrientation: false,
              canDebug: false,
              maxPageWidth: 700,
              scrollViewDecoration: BoxDecoration(
                color: cs.surfaceContainerHighest,
              ),
              loadingWidget: const CircularProgressIndicator(),
              onError: (context, error) =>
                  ErrorView(message: 'Could not create the PDF: $error'),
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _busy ? null : _download,
                      icon: const Icon(Icons.download),
                      label: const Text('Download'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: _busy ? null : _print,
                      icon: const Icon(Icons.print),
                      label: const Text('Print'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
