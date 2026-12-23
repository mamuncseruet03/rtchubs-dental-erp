import { NextRequest, NextResponse } from 'next/server'
import { createTranslator } from 'next-intl'
import { escapeHtml } from '@/lib/html'
import { resolveLocale } from '@/lib/i18n/config'
import { createFormatters } from '@/lib/i18n/format'
import { prisma } from '@/lib/prisma'
import { forBilling } from '@/lib/quotation-api'
import { emailService } from '@/lib/services/email.service'
import { QuotationError } from '@/lib/services/quotation.service'
import { logger } from '@/lib/logger'
import enIN from '@/messages/en-IN.json'
import enUS from '@/messages/en-US.json'
import deDE from '@/messages/de-DE.json'

const CATALOGUES: Record<string, typeof enIN> = { 'en-IN': enIN, 'en-US': enUS, 'de-DE': deDE }

/** POST: emails the invoice to the patient, or to whoever is billed. */
export const POST = (_request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  forBilling('The email could not be sent', async ({ hospitalId }) => {
    const invoice = await prisma.invoice.findFirst({
      where: { id: (await params).id, hospitalId },
      include: { items: true, patient: true, hospital: true },
    })
    if (!invoice) throw new QuotationError('Invoice not found', 404)
    if (['DRAFT', 'CANCELLED'].includes(invoice.status)) {
      throw new QuotationError('A draft or cancelled invoice cannot be sent')
    }
    const { patient, hospital } = invoice
    const to = patient.billingEmail || patient.email
    if (!to) throw new QuotationError('This patient has no email address')

    const locale = resolveLocale(hospital.locale)
    const t = createTranslator({
      locale,
      messages: CATALOGUES[locale] ?? enIN,
      namespace: 'quotations.email',
    })
    const format = createFormatters(locale, hospital.currency)
    const money = (amount: unknown) =>
      escapeHtml(format.formatCurrency(Number(amount), { minimumFractionDigits: 2 }))
    const row = (label: string, amount: string, bold = false) =>
      `<tr><td style="padding:6px 0;border-bottom:1px solid #e4e4e7">${escapeHtml(label)}</td>` +
      `<td style="padding:6px 0;border-bottom:1px solid #e4e4e7;text-align:right${bold ? ';font-weight:bold' : ''}">${amount}</td></tr>`
    const name = patient.billingName || `${patient.firstName} ${patient.lastName}`
    const body = [
      '<div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a">',
      `<h2>${escapeHtml(hospital.name)}</h2>`,
      `<p>${escapeHtml(t('hello', { name }))}</p>`,
      `<p>${escapeHtml(t('intro', { number: invoice.invoiceNo, date: format.formatDate(invoice.createdAt) }))}</p>`,
      '<table style="width:100%;border-collapse:collapse">',
      ...invoice.items.map((i) => row(`${i.quantity} × ${i.description}`, money(i.amount))),
      Number(invoice.discountAmount) > 0
        ? row(t('discount'), `-${money(invoice.discountAmount)}`)
        : '',
      Number(invoice.taxAmount) > 0 ? row(t('tax'), money(invoice.taxAmount)) : '',
      row(t('total'), money(invoice.totalAmount), true),
      row(t('paid'), money(invoice.paidAmount)),
      row(t('balance'), money(invoice.balanceAmount), true),
      '</table>',
      invoice.dueDate && Number(invoice.balanceAmount) > 0
        ? `<p>${escapeHtml(t('due', { date: format.formatDate(invoice.dueDate) }))}</p>`
        : '',
      `<p>${escapeHtml([hospital.phone, hospital.email].filter(Boolean).join(' · '))}</p>`,
      '</div>',
    ].join('')

    try {
      await emailService.sendEmail({
        hospitalId,
        to,
        patientId: patient.id,
        subject: t('subject', { number: invoice.invoiceNo, clinic: hospital.name }),
        body,
      })
    } catch (err) {
      logger.warn({ err }, 'Invoice email not sent')
      throw new QuotationError(
        err instanceof Error && err.message.startsWith('Patient has disabled')
          ? 'This patient does not want emails'
          : 'The email could not be sent. Check the email settings under Communications.',
        502
      )
    }
    return NextResponse.json({ success: true })
  })
