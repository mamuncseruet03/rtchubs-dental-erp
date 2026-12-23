'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Heart, Mail, MapPin, Phone } from 'lucide-react'
import { bloodGroupLabel } from '@/lib/patient-format'
import type { Patient } from './types'

/** Allergies, conditions and medicines (the patients list links here). */
export function MedicalHistoryCard({
  patient,
  action,
}: {
  patient: Pick<Patient, 'medicalHistory'>
  action?: React.ReactNode
}) {
  const t = useTranslations('patients.detail')
  return (
    <Card id="medical-history" className="scroll-mt-4">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Heart className="h-4 w-4" />
          {t('medicalHistory')}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent>
        {(() => {
          const history = patient.medicalHistory
          const allergies = history
            ? (
                [
                  ['drug', history.drugAllergies],
                  ['food', history.foodAllergies],
                  ['material', history.materialAllergies],
                ] as const
              ).filter(([, value]) => value?.trim())
            : []
          const conditions = history
            ? (
                [
                  ['diabetes', history.hasDiabetes, history.diabetesType],
                  ['hypertension', history.hasHypertension, null],
                  ['heartDisease', history.hasHeartDisease, history.heartCondition],
                  ['bleedingDisorder', history.hasBleedingDisorder, null],
                  ['asthma', history.hasAsthma, null],
                  ['thyroid', history.hasThyroid, history.thyroidType],
                  ['hepatitis', history.hasHepatitis, history.hepatitisType],
                  ['hiv', history.hasHiv, null],
                  ['epilepsy', history.hasEpilepsy, null],
                  ['pregnant', history.isPregnant, null],
                ] as const
              ).filter(([, present]) => present)
            : []
          const hasAllergies = !!history?.hasAllergies || allergies.length > 0
          if (
            !history ||
            (!hasAllergies &&
              conditions.length === 0 &&
              !history.otherConditions?.trim() &&
              !history.currentMedications?.trim())
          ) {
            return <p className="text-muted-foreground">{t('noMedicalHistory')}</p>
          }
          return (
            <div className="space-y-3">
              {hasAllergies && (
                <div>
                  <p className="text-sm text-muted-foreground">{t('allergies')}</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {allergies.length > 0 ? (
                      allergies.map(([kind, value]) => (
                        <Badge key={kind} variant="destructive">
                          {t(`allergyKind.${kind}`)}: {value}
                        </Badge>
                      ))
                    ) : (
                      <Badge variant="destructive">{t('allergiesNoted')}</Badge>
                    )}
                  </div>
                </div>
              )}
              {(conditions.length > 0 || history.otherConditions?.trim()) && (
                <div>
                  <p className="text-sm text-muted-foreground">{t('chronicConditions')}</p>
                  {conditions.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {conditions.map(([condition, , detail]) => (
                        <Badge key={condition} variant="secondary">
                          {t(`condition.${condition}`)}
                          {detail ? ` (${detail})` : ''}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {history.otherConditions?.trim() && (
                    <p className="text-sm mt-1">{history.otherConditions}</p>
                  )}
                </div>
              )}
              {history.currentMedications?.trim() && (
                <div>
                  <p className="text-sm text-muted-foreground">{t('currentMedications')}</p>
                  <p className="text-sm">{history.currentMedications}</p>
                </div>
              )}
            </div>
          )
        })()}
      </CardContent>
    </Card>
  )
}

/** Who the patient is and how to reach them. */
export function PatientInfo({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.detail')
  const tGender = useTranslations('patients.gender')
  const fmt = useClinicFormatters()
  const dateOfBirth =
    patient.dateOfBirth &&
    fmt.formatDate(patient.dateOfBirth, { day: 'numeric', month: 'long', year: 'numeric' })
  const edit = (
    <Button asChild size="sm" variant="ghost">
      <Link href={`/patients/${patient.id}/edit`}>{t('edit')}</Link>
    </Button>
  )
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {/* Contact Information */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('contactInfo')}</CardTitle>
          {edit}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Phone className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-sm text-muted-foreground">{t('phone')}</p>
              <a className="hover:underline" href={`tel:${patient.phone}`}>
                {patient.phone}
              </a>
              {patient.alternatePhone && (
                <p className="text-sm text-muted-foreground">{patient.alternatePhone}</p>
              )}
            </div>
          </div>
          {patient.email && (
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">{t('email')}</p>
                <a className="hover:underline" href={`mailto:${patient.email}`}>
                  {patient.email}
                </a>
              </div>
            </div>
          )}
          {patient.address && (
            <div className="flex items-center gap-3">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">{t('address')}</p>
                <p>{patient.address}</p>
                <p className="text-sm text-muted-foreground">
                  {[patient.city, patient.state, patient.pincode].filter(Boolean).join(', ')}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Personal Details */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('personalDetails')}</CardTitle>
          {edit}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">{t('dateOfBirth')}</p>
              <p>{dateOfBirth ?? t('na')}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t('gender')}</p>
              <p>{tGender.has(patient.gender) ? tGender(patient.gender) : patient.gender}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t('bloodGroup')}</p>
              <p>{bloodGroupLabel(patient.bloodGroup) || t('na')}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{t('occupation')}</p>
              <p>{patient.occupation || t('na')}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Emergency Contact */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('emergencyContact')}</CardTitle>
          {edit}
        </CardHeader>
        <CardContent>
          {patient.emergencyContactName ? (
            <div className="space-y-2">
              <div>
                <p className="text-sm text-muted-foreground">{t('name')}</p>
                <p>{patient.emergencyContactName}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('phone')}</p>
                <p>{patient.emergencyContactPhone}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('relation')}</p>
                <p>{patient.emergencyContactRelation}</p>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">{t('noEmergencyContact')}</p>
          )}
        </CardContent>
      </Card>

      <MedicalHistoryCard patient={patient} action={edit} />
    </div>
  )
}
