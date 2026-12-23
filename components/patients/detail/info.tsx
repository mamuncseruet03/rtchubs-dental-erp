'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Archive, ArchiveRestore, Copy, Mail, MapPin, Pencil, Phone } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { bloodGroupLabel, patientAge } from '@/lib/patient-format'
import { MedicalHistoryCard } from './medical-history'
import type { Patient } from './types'

interface PatientInfoProps {
  patient: Patient
  canEditHistory: boolean
  onChanged: () => Promise<void> | void
  /** Archives the patient, or brings them back. */
  onSetActive: (isActive: boolean) => void
}

/** Who the patient is, how to reach them, and who pays. */
export function PatientInfo({ patient, canEditHistory, onChanged, onSetActive }: PatientInfoProps) {
  const t = useTranslations('patients.detail')
  const tInfo = useTranslations('record.info')
  const tBilling = useTranslations('record.billing')
  const tRecord = useTranslations('record.page')
  const tGender = useTranslations('patients.gender')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const age = patientAge(patient)
  const isArchived = patient.isActive === false
  const remarks = patient.medicalHistory?.additionalNotes?.trim()

  const edit = (section = '') => (
    <Button asChild size="sm" variant="ghost">
      <Link href={`/patients/${patient.id}/edit${section}`}>
        <Pencil className="mr-2 h-4 w-4" />
        {t('edit')}
      </Link>
    </Button>
  )
  const copy = (value: string) => (
    <Button
      size="icon"
      variant="ghost"
      aria-label={tInfo('copy', { value })}
      title={tInfo('copy', { value })}
      onClick={() =>
        navigator.clipboard.writeText(value).then(
          () => toast({ title: tInfo('copied') }),
          () => toast({ variant: 'destructive', title: tInfo('copyFailed') })
        )
      }
    >
      <Copy className="h-4 w-4" />
    </Button>
  )
  const fact = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words">{value || t('na')}</dd>
    </div>
  )
  const reach = (
    Icon: typeof Phone,
    label: string,
    value: string | null | undefined,
    href?: string
  ) =>
    value && (
      <div className="flex items-center gap-3 border-b py-2 last:border-b-0">
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 gap-4 sm:flex">
          <p className="w-32 shrink-0 text-sm text-muted-foreground">{label}</p>
          {href ? (
            <a className="break-words text-primary hover:underline" href={href}>
              {value}
            </a>
          ) : (
            <p className="break-words">{value}</p>
          )}
        </div>
        {copy(value)}
      </div>
    )

  return (
    <div className="space-y-6">
      <MedicalHistoryCard patient={patient} wide onSaved={canEditHistory ? onChanged : undefined} />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('personalDetails')}</CardTitle>
          {edit()}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold">
              {patient.firstName} {patient.lastName}
            </p>
            <Badge variant={isArchived ? 'secondary' : 'outline'}>
              {tRecord(isArchived ? 'archived' : 'active')}
            </Badge>
          </div>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {fact(
              t('dateOfBirth'),
              patient.dateOfBirth &&
                `${fmt.formatDate(patient.dateOfBirth, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}${age === null ? '' : ` (${tRecord('age', { age })})`}`
            )}
            {fact(
              t('gender'),
              patient.gender && tGender.has(patient.gender)
                ? tGender(patient.gender)
                : patient.gender
            )}
            {fact(t('bloodGroup'), bloodGroupLabel(patient.bloodGroup))}
            {fact(t('occupation'), patient.occupation)}
          </dl>
          {remarks && (
            <dl className="border-t pt-4">
              {fact(tInfo('remarks'), <span className="whitespace-pre-wrap">{remarks}</span>)}
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('contactInfo')}</CardTitle>
          {edit()}
        </CardHeader>
        <CardContent>
          {reach(Phone, t('phone'), patient.phone, `tel:${patient.phone}`)}
          {reach(
            Phone,
            tInfo('otherPhone'),
            patient.alternatePhone,
            `tel:${patient.alternatePhone}`
          )}
          {reach(Mail, t('email'), patient.email, `mailto:${patient.email}`)}
          {reach(
            MapPin,
            t('address'),
            [patient.address, patient.city, patient.state, patient.pincode]
              .filter(Boolean)
              .join(', ')
          )}
          <h3 className="mt-6 mb-2 font-medium">{t('emergencyContact')}</h3>
          {patient.emergencyContactName ? (
            <div className="space-y-1 text-sm">
              <p>
                {patient.emergencyContactName}
                {patient.emergencyContactRelation && (
                  <span className="text-muted-foreground">
                    {' '}
                    · {patient.emergencyContactRelation}
                  </span>
                )}
              </p>
              {patient.emergencyContactPhone && (
                <a
                  className="block text-primary hover:underline"
                  href={`tel:${patient.emergencyContactPhone}`}
                >
                  {patient.emergencyContactPhone}
                </a>
              )}
              {patient.emergencyContactEmail && (
                <a
                  className="block text-primary hover:underline"
                  href={`mailto:${patient.emergencyContactEmail}`}
                >
                  {patient.emergencyContactEmail}
                </a>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground">{t('noEmergencyContact')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle>{tBilling('title')}</CardTitle>
            <CardDescription>{tBilling('description')}</CardDescription>
          </div>
          {edit('#billing')}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            {(['billingName', 'billingTaxId', 'billingEmail', 'billingAddress'] as const).map(
              (key) => (
                <div key={key}>{fact(tBilling(key), patient[key])}</div>
              )
            )}
          </dl>
        </CardContent>
      </Card>

      <Card className="border-l-4 border-l-destructive">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div>
            <p className="font-medium">{tInfo(isArchived ? 'archivedTitle' : 'archiveSection')}</p>
            <p className="text-sm text-muted-foreground">
              {tInfo(isArchived ? 'archivedHint' : 'archiveHint')}
            </p>
          </div>
          <Button
            variant="outline"
            className={isArchived ? '' : 'border-destructive text-destructive'}
            onClick={() => onSetActive(isArchived)}
          >
            {isArchived ? (
              <ArchiveRestore className="mr-2 h-4 w-4" />
            ) : (
              <Archive className="mr-2 h-4 w-4" />
            )}
            {tRecord(isArchived ? 'restore' : 'archive')}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
