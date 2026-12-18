import 'dart:typed_data';

import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/format.dart';
import '../../core/json.dart';

/// Amounts for the PDF. The PDF's built-in fonts have no taka/rupee glyph, so
/// those currencies are written as "Tk" / "Rs"; others use the symbol or code.
String pdfMoney(dynamic v) {
  final n = toNum(v) ?? 0;
  final digits = n % 1 == 0 ? 0 : 2;
  const symbols = {
    'BDT': 'Tk ',
    'INR': 'Rs ',
    'USD': r'$',
    'EUR': 'EUR ',
    'GBP': 'GBP ',
  };
  final sym = symbols[Fmt.currency] ?? '${Fmt.currency} ';
  return NumberFormat.currency(
    name: Fmt.currency,
    symbol: sym,
    decimalDigits: digits,
  ).format(n);
}

String _statusLabel(String s) => s.replaceAll('_', ' ');

/// Builds the invoice as a one-or-more page A4 PDF from the API's invoice JSON.
/// [clinic] is the clinic profile (name, address, phone, tax number); fields
/// may be empty when the signed-in role cannot read the clinic settings.
Future<Uint8List> buildInvoicePdf(
  Json inv,
  Json clinic,
  PdfPageFormat format,
) async {
  final doc = pw.Document(
    title: 'Invoice ${inv.s('invoiceNo')}',
    author: clinic.s('name'),
  );

  final patient = inv.m('patient');
  final items = inv.l('items');
  final taxes = inv.l('taxComponents').where((t) => t.n('amount') > 0).toList();
  final payments = inv
      .l('payments')
      .where((p) => p.s('status', 'COMPLETED') == 'COMPLETED')
      .toList();
  final status = inv.s('status');
  final balance = inv.n('balanceAmount');

  const accent = PdfColor.fromInt(0xFF0E7C86);
  const grey = PdfColor.fromInt(0xFF666666);
  const light = PdfColor.fromInt(0xFFEFF6F7);

  pw.Widget kv(String k, String v) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 1.5),
    child: pw.Row(
      crossAxisAlignment: pw.CrossAxisAlignment.start,
      children: [
        pw.SizedBox(
          width: 70,
          child: pw.Text(
            k,
            style: const pw.TextStyle(color: grey, fontSize: 9),
          ),
        ),
        pw.Expanded(
          child: pw.Text(
            v.isEmpty ? '-' : v,
            style: const pw.TextStyle(fontSize: 10),
          ),
        ),
      ],
    ),
  );

  pw.Widget totalRow(
    String label,
    String value, {
    bool bold = false,
    PdfColor? color,
  }) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 2),
    child: pw.Row(
      children: [
        pw.Expanded(
          child: pw.Text(
            label,
            style: pw.TextStyle(
              fontSize: 10,
              fontWeight: bold ? pw.FontWeight.bold : null,
              color: color,
            ),
          ),
        ),
        pw.Text(
          value,
          style: pw.TextStyle(
            fontSize: 10,
            fontWeight: bold ? pw.FontWeight.bold : null,
            color: color,
          ),
        ),
      ],
    ),
  );

  final clinicLines = [
    clinic.s('address'),
    [
      clinic.s('city'),
      clinic.s('state'),
      clinic.s('pincode'),
    ].where((e) => e.isNotEmpty).join(', '),
    [
      if (clinic.sn('phone') != null) 'Phone: ${clinic.s('phone')}',
      if (clinic.sn('email') != null) clinic.s('email'),
    ].join('  |  '),
    if (clinic.sn('gstNumber') != null) 'Tax no.: ${clinic.s('gstNumber')}',
  ].where((e) => e.isNotEmpty).toList();

  doc.addPage(
    pw.MultiPage(
      pageFormat: format,
      margin: const pw.EdgeInsets.all(36),
      footer: (ctx) => pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(
            'Thank you for choosing ${clinic.s('name', 'our clinic')}.',
            style: const pw.TextStyle(fontSize: 8, color: grey),
          ),
          pw.Text(
            'Page ${ctx.pageNumber} of ${ctx.pagesCount}',
            style: const pw.TextStyle(fontSize: 8, color: grey),
          ),
        ],
      ),
      build: (ctx) => [
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    clinic.s('name', 'Dental Clinic'),
                    style: pw.TextStyle(
                      fontSize: 18,
                      fontWeight: pw.FontWeight.bold,
                      color: accent,
                    ),
                  ),
                  if (clinic.sn('tagline') != null)
                    pw.Text(
                      clinic.s('tagline'),
                      style: const pw.TextStyle(fontSize: 9, color: grey),
                    ),
                  pw.SizedBox(height: 4),
                  for (final l in clinicLines)
                    pw.Text(
                      l,
                      style: const pw.TextStyle(fontSize: 9, color: grey),
                    ),
                ],
              ),
            ),
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.end,
              children: [
                pw.Text(
                  'INVOICE',
                  style: pw.TextStyle(
                    fontSize: 22,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
                pw.Text(
                  inv.s('invoiceNo'),
                  style: const pw.TextStyle(fontSize: 11),
                ),
                pw.SizedBox(height: 4),
                pw.Container(
                  padding: const pw.EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: pw.BoxDecoration(
                    color: light,
                    borderRadius: pw.BorderRadius.circular(10),
                  ),
                  child: pw.Text(
                    _statusLabel(status),
                    style: pw.TextStyle(
                      fontSize: 9,
                      fontWeight: pw.FontWeight.bold,
                      color: accent,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
        pw.SizedBox(height: 10),
        pw.Divider(color: accent, thickness: 1.5),
        pw.SizedBox(height: 8),
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'BILL TO',
                    style: pw.TextStyle(
                      fontSize: 8,
                      color: grey,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.SizedBox(height: 3),
                  pw.Text(
                    personName(patient),
                    style: pw.TextStyle(
                      fontSize: 12,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.Text(
                    'Patient ID: ${patient.s('patientId')}',
                    style: const pw.TextStyle(fontSize: 9),
                  ),
                  if (patient.sn('phone') != null)
                    pw.Text(
                      patient.s('phone'),
                      style: const pw.TextStyle(fontSize: 9),
                    ),
                  if (patient.sn('email') != null)
                    pw.Text(
                      patient.s('email'),
                      style: const pw.TextStyle(fontSize: 9),
                    ),
                ],
              ),
            ),
            pw.SizedBox(
              width: 190,
              child: pw.Column(
                children: [
                  kv('Invoice date', Fmt.date(inv.d('createdAt'))),
                  kv(
                    'Due date',
                    inv.d('dueDate') == null ? '' : Fmt.date(inv.d('dueDate')),
                  ),
                  kv('Status', _statusLabel(status)),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 16),
        pw.TableHelper.fromTextArray(
          headers: const ['#', 'Description', 'Qty', 'Unit price', 'Amount'],
          data: [
            for (var i = 0; i < items.length; i++)
              [
                '${i + 1}',
                items[i].s('description'),
                '${items[i].n('quantity')}',
                pdfMoney(items[i]['unitPrice']),
                pdfMoney(items[i]['amount']),
              ],
          ],
          headerStyle: pw.TextStyle(
            fontSize: 9,
            fontWeight: pw.FontWeight.bold,
            color: PdfColors.white,
          ),
          headerDecoration: const pw.BoxDecoration(color: accent),
          cellStyle: const pw.TextStyle(fontSize: 10),
          cellPadding: const pw.EdgeInsets.symmetric(
            horizontal: 6,
            vertical: 6,
          ),
          oddRowDecoration: const pw.BoxDecoration(color: light),
          columnWidths: {
            0: const pw.FixedColumnWidth(24),
            1: const pw.FlexColumnWidth(5),
            2: const pw.FixedColumnWidth(36),
            3: const pw.FlexColumnWidth(2),
            4: const pw.FlexColumnWidth(2),
          },
          cellAlignments: {
            0: pw.Alignment.centerLeft,
            1: pw.Alignment.centerLeft,
            2: pw.Alignment.centerRight,
            3: pw.Alignment.centerRight,
            4: pw.Alignment.centerRight,
          },
        ),
        pw.SizedBox(height: 12),
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: inv.sn('notes') == null
                  ? pw.SizedBox()
                  : pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        pw.Text(
                          'NOTES',
                          style: pw.TextStyle(
                            fontSize: 8,
                            color: grey,
                            fontWeight: pw.FontWeight.bold,
                          ),
                        ),
                        pw.SizedBox(height: 2),
                        pw.Text(
                          inv.s('notes'),
                          style: const pw.TextStyle(fontSize: 9),
                        ),
                      ],
                    ),
            ),
            pw.SizedBox(width: 20),
            pw.SizedBox(
              width: 220,
              child: pw.Column(
                children: [
                  totalRow('Subtotal', pdfMoney(inv['subtotal'])),
                  if (inv.n('discountAmount') > 0)
                    totalRow(
                      'Discount',
                      '- ${pdfMoney(inv['discountAmount'])}',
                    ),
                  for (final t in taxes)
                    totalRow(
                      '${t.s('label')} ${t.n('rate')}%',
                      pdfMoney(t['amount']),
                    ),
                  pw.Divider(color: grey, thickness: 0.5),
                  totalRow('Total', pdfMoney(inv['totalAmount']), bold: true),
                  totalRow('Paid', pdfMoney(inv['paidAmount'])),
                  pw.Container(
                    color: light,
                    padding: const pw.EdgeInsets.symmetric(horizontal: 4),
                    child: totalRow(
                      'Balance due',
                      pdfMoney(inv['balanceAmount']),
                      bold: true,
                      color: balance > 0
                          ? PdfColors.red800
                          : PdfColors.green800,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        if (payments.isNotEmpty) ...[
          pw.SizedBox(height: 16),
          pw.Text(
            'PAYMENTS RECEIVED',
            style: pw.TextStyle(
              fontSize: 8,
              color: grey,
              fontWeight: pw.FontWeight.bold,
            ),
          ),
          pw.SizedBox(height: 4),
          pw.TableHelper.fromTextArray(
            headers: const ['Date', 'Receipt', 'Method', 'Amount'],
            data: [
              for (final p in payments)
                [
                  Fmt.date(p.d('paymentDate')),
                  p.s('paymentNo'),
                  p.s('paymentMethod').replaceAll('_', ' '),
                  pdfMoney(p['amount']),
                ],
            ],
            headerStyle: pw.TextStyle(
              fontSize: 9,
              fontWeight: pw.FontWeight.bold,
            ),
            headerDecoration: const pw.BoxDecoration(color: light),
            cellStyle: const pw.TextStyle(fontSize: 9),
            cellAlignments: {3: pw.Alignment.centerRight},
          ),
        ],
        if (inv.sn('termsAndConditions') != null) ...[
          pw.SizedBox(height: 16),
          pw.Text(
            'TERMS',
            style: pw.TextStyle(
              fontSize: 8,
              color: grey,
              fontWeight: pw.FontWeight.bold,
            ),
          ),
          pw.Text(
            inv.s('termsAndConditions'),
            style: const pw.TextStyle(fontSize: 8, color: grey),
          ),
        ],
      ],
    ),
  );

  return doc.save();
}
