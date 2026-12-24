import deDE from '@/messages/de-DE.json'
import enIN from '@/messages/en-IN.json'
import enUS from '@/messages/en-US.json'
import { prisma } from './prisma'
import { escapeHtml } from './html'
import { resolvePublicLocale } from './i18n/config'
import { logger } from './logger'
import { addDays, clinicNow, FREED_STATUSES, toUTCDate } from './schedule'
import { emailService } from './services/email.service'
import { smsService } from './services/sms.service'

const TEXTS = { 'en-IN': enIN, 'en-US': enUS, 'de-DE': deDE }

/** Automatic reminders skip anything longer overdue than this. */
const MAX_DAYS_LATE = 7
const BATCH_SIZE = 20

export interface RecallClinic {
  id: string
  name: string
  phone: string | null
  locale: string
  country: string
}

export const recallClinicFields = {
  id: true,
  name: true,
  phone: true,
  locale: true,
  country: true,
} as const

/** What a patient is told, in the clinic's language. */
export function recallText(clinic: RecallClinic, firstName: string) {
  const texts = TEXTS[resolvePublicLocale(clinic.locale)].schedule.recalls
  const fill = (s: string) =>
    s
      .replace('{name}', () => firstName)
      .replace('{clinic}', () => clinic.name)
      .replace('{phone}', () => clinic.phone ?? '')
  return {
    subject: fill(texts.messageSubject),
    message: fill(clinic.phone ? texts.messageWithPhone : texts.message),
  }
}

/** The number as WhatsApp links want it: country code first, digits only. */
export function whatsappNumber(phone: string, country: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '')
  if (country === 'BD' && /^01\d{9}$/.test(digits)) return `88${digits}`
  if (country === 'IN' && /^[6-9]\d{9}$/.test(digits)) return `91${digits}`
  return !digits.startsWith('0') && digits.length >= 11 && digits.length <= 15 ? digits : null
}

export async function sendRecall(
  channel: 'EMAIL' | 'SMS',
  options: {
    hospitalId: string
    patient: { id: string; phone: string; email: string | null }
    subject: string
    message: string
  }
) {
  const { hospitalId, patient, subject, message } = options
  if (channel === 'SMS') {
    await smsService.sendSMS({ hospitalId, patientId: patient.id, phone: patient.phone, message })
    return
  }
  if (!patient.email) throw new Error('Invalid email address')
  const body = await emailService.generateEmailHTML(escapeHtml(message).replace(/\n/g, '<br>'))
  await emailService.sendEmail({
    hospitalId,
    patientId: patient.id,
    to: patient.email,
    subject,
    body,
  })
}

export const AUTO_KEY = 'recall.autoRemind'
export const DAYS_KEY = 'recall.daysBefore'
export const DEFAULT_DAYS_BEFORE = 7

/**
 * Sends the reminders that are due, once per recall, for clinics that turned
 * this on. Runs with the outbox (lib/services/outbox-scheduler.ts).
 */
export async function remindDueRecalls(at: Date = new Date()): Promise<number> {
  const enabled = await prisma.setting.findMany({
    where: { key: AUTO_KEY, value: 'true' },
    select: { hospitalId: true },
  })
  let sent = 0
  for (const { hospitalId } of enabled) {
    const [clinic, days] = await Promise.all([
      prisma.hospital.findFirst({
        where: { id: hospitalId, isActive: true },
        select: { ...recallClinicFields, timezone: true },
      }),
      prisma.setting.findFirst({ where: { hospitalId, key: DAYS_KEY } }),
    ])
    if (!clinic) continue
    const now = clinicNow(clinic.timezone, at)
    if (now.minutes < 9 * 60 || now.minutes >= 21 * 60) continue

    const due = await prisma.recall.findMany({
      where: {
        hospitalId,
        status: 'OPEN',
        lastRemindedAt: null,
        dueDate: {
          gte: toUTCDate(addDays(now.date, -MAX_DAYS_LATE)),
          lte: toUTCDate(addDays(now.date, Number(days?.value ?? DEFAULT_DAYS_BEFORE))),
        },
        patient: {
          isActive: true,
          appointments: {
            none: {
              scheduledDate: { gte: toUTCDate(now.date) },
              status: { notIn: [...FREED_STATUSES, 'COMPLETED'] },
            },
          },
        },
      },
      include: { patient: true },
      take: BATCH_SIZE,
    })
    for (const recall of due) {
      // Taken by one run only, and never retried by itself.
      const { count } = await prisma.recall.updateMany({
        where: { id: recall.id, status: 'OPEN', lastRemindedAt: null },
        data: { lastRemindedAt: at },
      })
      if (count !== 1) continue
      const { patient } = recall
      try {
        const wishes = await prisma.patientCommunicationPreference.findUnique({
          where: { patientId: patient.id },
        })
        if (wishes?.unsubscribedAt || wishes?.appointmentReminders === false) {
          throw new Error('Patient has turned off reminders')
        }
        const email = !!patient.email && wishes?.emailEnabled !== false
        await sendRecall(email ? 'EMAIL' : 'SMS', {
          hospitalId,
          patient,
          ...recallText(clinic, patient.firstName),
        })
        sent++
      } catch (err) {
        logger.warn({ err, recallId: recall.id }, '[recalls] reminder not sent')
        await prisma.recall.update({
          where: { id: recall.id },
          data: { remindError: (err instanceof Error ? err.message : 'Unknown').slice(0, 190) },
        })
      }
    }
  }
  return sent
}
