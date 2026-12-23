'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Calendar, CreditCard, Stethoscope } from 'lucide-react'
import { formatTime } from '@/lib/appointment-utils'
import type { Patient } from './types'

export function PatientAppointments({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.detail')
  const tType = useTranslations('appointments.type')
  const tAppointment = useTranslations('appointments.status')
  const fmt = useClinicFormatters()
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>{t('appointmentsTitle')}</CardTitle>
          <CardDescription>{t('appointmentsDesc')}</CardDescription>
        </div>
        <Link href={`/appointments/new?patientId=${patient.id}`}>
          <Button>
            <Calendar className="h-4 w-4 mr-2" />
            {t('newAppointment')}
          </Button>
        </Link>
      </CardHeader>
      <CardContent>
        {patient.appointments.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[200px]">
            <Calendar className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">{t('noAppointments')}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('colDateTime')}</TableHead>
                <TableHead>{t('colType')}</TableHead>
                <TableHead>{t('colDoctor')}</TableHead>
                <TableHead>{t('colStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {patient.appointments.map((apt) => (
                <TableRow key={apt.id}>
                  <TableCell>
                    <div>
                      <Link
                        href={`/appointments/${apt.id}`}
                        className="font-medium hover:underline"
                      >
                        {fmt.formatDate(apt.scheduledDate, { timeZone: 'UTC' })}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {formatTime(apt.scheduledTime)}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    {tType.has(apt.appointmentType)
                      ? tType(apt.appointmentType)
                      : apt.appointmentType}
                  </TableCell>
                  <TableCell>
                    {apt.doctor
                      ? t('doctorName', {
                          name: `${apt.doctor.firstName} ${apt.doctor.lastName}`,
                        })
                      : t('notAssigned')}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        apt.status === 'COMPLETED'
                          ? 'default'
                          : apt.status === 'CANCELLED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {tAppointment(apt.status)}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

export function PatientTreatments({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.detail')
  const tCategory = useTranslations('treatments.category')
  const tTreatment = useTranslations('treatments.status')
  const fmt = useClinicFormatters()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('treatmentHistory')}</CardTitle>
        <CardDescription>{t('treatmentHistoryDesc')}</CardDescription>
      </CardHeader>
      <CardContent>
        {patient.treatments.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[200px]">
            <Stethoscope className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">{t('noTreatments')}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('colDate')}</TableHead>
                <TableHead>{t('colProcedure')}</TableHead>
                <TableHead>{t('colCategory')}</TableHead>
                <TableHead>{t('colDoctor')}</TableHead>
                <TableHead>{t('colStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {patient.treatments.map((treatment) => (
                <TableRow key={treatment.id}>
                  <TableCell>{fmt.formatDate(treatment.createdAt)}</TableCell>
                  <TableCell className="font-medium">
                    <Link href={`/treatments/${treatment.id}`} className="hover:underline">
                      {treatment.procedure.name}
                    </Link>
                    {treatment.toothNumbers && (
                      <span className="block text-sm text-muted-foreground">
                        {t('teeth', { teeth: treatment.toothNumbers })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{tCategory(treatment.procedure.category)}</Badge>
                  </TableCell>
                  <TableCell>
                    {treatment.doctor
                      ? t('doctorName', {
                          name: `${treatment.doctor.firstName} ${treatment.doctor.lastName}`,
                        })
                      : t('na')}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        treatment.status === 'COMPLETED'
                          ? 'default'
                          : treatment.status === 'CANCELLED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {tTreatment(treatment.status)}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

export function PatientInvoices({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.detail')
  const tRecord = useTranslations('record.summary')
  const tBilling = useTranslations('billing.status')
  const fmt = useClinicFormatters()
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>{t('billingHistory')}</CardTitle>
          <CardDescription>{t('billingHistoryDesc')}</CardDescription>
        </div>
        <Button asChild>
          <Link href={`/billing/invoices/new?patientId=${patient.id}`}>
            {tRecord('newInvoice')}
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {patient.invoices.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[200px]">
            <CreditCard className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">{t('noInvoices')}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('colInvoice')}</TableHead>
                <TableHead>{t('colDate')}</TableHead>
                <TableHead>{t('colAmount')}</TableHead>
                <TableHead>{t('colPaid')}</TableHead>
                <TableHead>{t('colStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {patient.invoices.map((invoice) => {
                const totalPaid = invoice.payments.reduce(
                  (sum: number, p: any) => sum + Number(p.amount),
                  0
                )
                return (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">
                      <Link href={`/billing/invoices/${invoice.id}`} className="hover:underline">
                        {invoice.invoiceNo}
                      </Link>
                    </TableCell>
                    <TableCell>{fmt.formatDate(invoice.createdAt)}</TableCell>
                    <TableCell>{fmt.formatCurrency(invoice.totalAmount)}</TableCell>
                    <TableCell>{fmt.formatCurrency(totalPaid)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          invoice.status === 'PAID'
                            ? 'default'
                            : invoice.status === 'CANCELLED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {tBilling(invoice.status)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

export function PatientPayments({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.detail')
  const tRecord = useTranslations('record.payments')
  const tMethod = useTranslations('billing.paymentMethods')
  const tStatus = useTranslations('billing.paymentStatus')
  const fmt = useClinicFormatters()
  const payments = patient.invoices
    .flatMap((invoice) => invoice.payments.map((p: any) => ({ ...p, invoice })))
    .sort((a, b) => (a.paymentDate < b.paymentDate ? 1 : -1))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tRecord('title')}</CardTitle>
        <CardDescription>{tRecord('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {payments.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">{tRecord('empty')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('colDate')}</TableHead>
                <TableHead>{t('colInvoice')}</TableHead>
                <TableHead>{tRecord('method')}</TableHead>
                <TableHead>{t('colAmount')}</TableHead>
                <TableHead>{t('colStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{fmt.formatDate(p.paymentDate)}</TableCell>
                  <TableCell>
                    <Link href={`/billing/invoices/${p.invoice.id}`} className="hover:underline">
                      {p.invoice.invoiceNo}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {tMethod.has(p.paymentMethod) ? tMethod(p.paymentMethod) : p.paymentMethod}
                  </TableCell>
                  <TableCell>{fmt.formatCurrency(p.amount)}</TableCell>
                  <TableCell>{tStatus.has(p.status) ? tStatus(p.status) : p.status}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
