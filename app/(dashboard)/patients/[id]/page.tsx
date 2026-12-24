'use client'

import { use, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarPlus,
  ChevronDown,
  Edit,
  FolderOpen,
  Images,
  LayoutDashboard,
  Mail,
  Phone,
  Receipt,
  StickyNote,
  Stethoscope,
  User,
} from 'lucide-react'
import { PatientFormSubmissions } from '@/components/forms/patient-form-submissions'
import { PatientInsurance } from '@/components/insurance/patient-insurance'
import { PatientActivity } from '@/components/patients/detail/activity'
import { PatientDiagnosis, PatientPlans } from '@/components/patients/detail/clinical'
import { ChartHistory } from '@/components/patients/detail/chart-history'
import { PatientDocuments } from '@/components/patients/detail/documents'
import {
  BillingTotals,
  PatientEstimates,
  PatientQuotations,
} from '@/components/patients/detail/estimates'
import {
  PatientAppointments,
  PatientInvoices,
  PatientPayments,
} from '@/components/patients/detail/history'
import { PatientInfo } from '@/components/patients/detail/info'
import { PatientSummary } from '@/components/patients/detail/summary'
import type { Patient } from '@/components/patients/detail/types'
import type { ClinicalData } from '@/components/patients/clinical-types'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BILLING_ROLES } from '@/lib/quotation'
import { useToast } from '@/hooks/use-toast'
import { useSession } from '@/lib/auth-client'
import type { SessionUser } from '@/components/schedule/types'
import { bloodGroupLabel, DEMO_PREFIX, patientAge } from '@/lib/patient-format'

const TABS = [
  ['summary', LayoutDashboard],
  ['info', User],
  ['clinical', Stethoscope],
  ['administration', FolderOpen],
  ['gallery', Images],
  ['activity', Activity],
] as const
const VIEWS: Record<string, string[]> = {
  clinical: ['diagnosis', 'plans', 'appointments', 'history'],
  administration: ['estimates', 'billing', 'payments', 'documents', 'forms', 'insurance'],
}

export default function PatientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const query = useSearchParams()
  const { toast } = useToast()
  const { data: session } = useSession()
  const role = (session?.user as SessionUser | undefined)?.role
  const t = useTranslations('patients.detail')
  const tRecord = useTranslations('record.page')
  const tGender = useTranslations('patients.gender')
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const [patient, setPatient] = useState<Patient | null>(null)
  const [clinical, setClinical] = useState<ClinicalData | null>(null)
  const [loading, setLoading] = useState(true)
  const [noteWanted, setNoteWanted] = useState(false)

  const wantedTab = query.get('tab') ?? ''
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'summary'
  const wantedView = query.get('view') ?? ''
  const view = VIEWS[tab]?.includes(wantedView) ? wantedView : VIEWS[tab]?.[0]
  const open = (nextTab: string, nextView?: string) =>
    router.replace(`/patients/${id}?tab=${nextTab}${nextView ? `&view=${nextView}` : ''}`, {
      scroll: false,
    })

  const load = useCallback(async () => {
    try {
      const [res, clinicalRes] = await Promise.all([
        fetch(`/api/patients/${id}`),
        fetch(`/api/patients/${id}/clinical`),
      ])
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}))
        throw new Error(error || t('fetchErrorStatus', { status: res.status }))
      }
      setPatient((await res.json()).patient)
      const record = clinicalRes.ok ? await clinicalRes.json() : null
      if (record?.findings) setClinical(record)
      else throw new Error(t('loadFailed'))
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('error'),
        description: (error instanceof Error && error.message) || t('loadFailed'),
      })
    } finally {
      setLoading(false)
    }
  }, [id, toast, t])

  useEffect(() => {
    load()
  }, [load])

  // The patients list's "Medical history" opens this page at #medical-history,
  // but that card only exists once the patient has loaded.
  const loaded = !!patient
  useEffect(() => {
    if (loaded && window.location.hash === '#medical-history') {
      document.getElementById('medical-history')?.scrollIntoView({ block: 'start' })
    }
  }, [loaded])

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <Skeleton className="h-[400px] w-full" />
      </div>
    )
  }

  if (!patient) {
    return (
      <div className="flex h-[400px] flex-col items-center justify-center gap-4">
        <AlertCircle className="h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">{t('notFound')}</p>
        <Button onClick={() => router.push('/patients')}>{t('backToPatients')}</Button>
      </div>
    )
  }

  const setActive = async (isActive: boolean) => {
    if (!isActive) {
      const ok = await confirm({
        title: tRecord('archiveTitle'),
        description: tRecord('archiveDesc'),
        confirmLabel: tRecord('archive'),
      })
      if (!ok) return
    }
    const res = await fetch(
      `/api/patients/${id}`,
      isActive
        ? {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isActive }),
          }
        : { method: 'DELETE' }
    ).catch(() => null)
    if (!res?.ok) toast({ variant: 'destructive', title: tRecord('actionFailed') })
    await load()
  }

  const age = patientAge(patient)
  const isCare = ['ADMIN', 'DOCTOR', 'RECEPTIONIST'].includes(role ?? '')
  const history = patient.medicalHistory
  const allergies = [
    history?.drugAllergies,
    history?.foodAllergies,
    history?.materialAllergies,
  ].filter((a) => a?.trim())
  const views = (
    <TabsList className="h-auto flex-wrap justify-start">
      {VIEWS[tab]?.map((v) => (
        <TabsTrigger key={v} value={v}>
          {tRecord(`view.${v}`)}
          {v === 'estimates' && !!clinical?.plans.length && ` (${clinical.plans.length})`}
        </TabsTrigger>
      ))}
    </TabsList>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-4">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('backToPatients')}
            onClick={() => router.push('/patients')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="relative">
            <Avatar className="h-16 w-16">
              <AvatarFallback className="text-lg">
                {patient.firstName[0]}
                {patient.lastName[0]}
              </AvatarFallback>
            </Avatar>
            <span
              role="img"
              aria-label={tRecord(patient.isActive === false ? 'archived' : 'active')}
              title={tRecord(patient.isActive === false ? 'archived' : 'active')}
              className={`absolute right-0 bottom-0 h-4 w-4 rounded-full border-2 border-background ${patient.isActive === false ? 'bg-slate-400' : 'bg-green-500'}`}
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold">
              {patient.firstName} {patient.lastName}
            </h1>
            <p className="text-muted-foreground">
              {t('patientId', { id: patient.patientId })}
              {age !== null && ` · ${tRecord('age', { age })}`}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {patient.patientId.startsWith(DEMO_PREFIX) && (
                <Badge className="bg-amber-500 text-black hover:bg-amber-500">
                  {tRecord('demo')}
                </Badge>
              )}
              {patient.isActive === false && <Badge>{tRecord('archived')}</Badge>}
              {patient.gender && (
                <Badge variant="outline">
                  {tGender.has(patient.gender) ? tGender(patient.gender) : patient.gender}
                </Badge>
              )}
              {patient.bloodGroup && (
                <Badge variant="secondary">{bloodGroupLabel(patient.bloodGroup)}</Badge>
              )}
              {(history?.hasAllergies || allergies.length > 0) && (
                <Badge variant="destructive">
                  <AlertTriangle className="mr-1 h-3 w-3" />
                  {tRecord('allergy')}
                  {allergies.length > 0 && ` ${allergies.join(', ')}`}
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="icon">
            <a href={`tel:${patient.phone}`} aria-label={tRecord('call')} title={patient.phone}>
              <Phone className="h-4 w-4" />
            </a>
          </Button>
          {patient.email && (
            <Button asChild variant="outline" size="icon">
              <a
                href={`mailto:${patient.email}`}
                aria-label={tRecord('email')}
                title={patient.email}
              >
                <Mail className="h-4 w-4" />
              </a>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href={`/patients/${patient.id}/edit`}>
              <Edit className="mr-2 h-4 w-4" />
              {t('edit')}
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                {tRecord('actions')}
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/schedule?book=${patient.id}`}>
                  <CalendarPlus className="mr-2 h-4 w-4" />
                  {t('bookAppointment')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => open('administration', 'billing')}>
                <Receipt className="mr-2 h-4 w-4" />
                {tRecord('collect')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setNoteWanted(true)
                  open('clinical', 'diagnosis')
                }}
              >
                <StickyNote className="mr-2 h-4 w-4" />
                {tRecord('writeNote')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {patient.isActive === false ? (
                <DropdownMenuItem onClick={() => setActive(true)}>
                  <ArchiveRestore className="mr-2 h-4 w-4" />
                  {tRecord('restore')}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem className="text-destructive" onClick={() => setActive(false)}>
                  <Archive className="mr-2 h-4 w-4" />
                  {tRecord('archive')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(next) => open(next)}>
        <TabsList className="grid h-auto w-full grid-cols-3 sm:grid-cols-6">
          {TABS.map(([key, Icon]) => (
            <TabsTrigger key={key} value={key} className="gap-2">
              <Icon className="hidden h-4 w-4 lg:block" />
              {tRecord(`tab.${key}`)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="summary">
          <PatientSummary
            patient={patient}
            data={clinical}
            role={role}
            onOpen={open}
            onChanged={load}
          />
        </TabsContent>
        <TabsContent value="info">
          <PatientInfo
            patient={patient}
            canEditHistory={isCare}
            onChanged={load}
            onSetActive={setActive}
          />
        </TabsContent>
        <TabsContent value="clinical">
          <Tabs value={view} onValueChange={(next) => open('clinical', next)}>
            {views}
            <TabsContent value="diagnosis">
              {clinical && (
                <PatientDiagnosis
                  patient={patient}
                  data={clinical}
                  role={role}
                  onChanged={load}
                  autoFocusNote={noteWanted}
                />
              )}
            </TabsContent>
            <TabsContent value="plans">
              {clinical && <PatientPlans patient={patient} data={clinical} role={role} />}
            </TabsContent>
            <TabsContent value="appointments">
              <PatientAppointments patient={patient} />
            </TabsContent>
            <TabsContent value="history">
              {clinical && <ChartHistory patient={patient} data={clinical} />}
            </TabsContent>
          </Tabs>
        </TabsContent>
        <TabsContent value="administration">
          <Tabs value={view} onValueChange={(next) => open('administration', next)}>
            {views}
            <TabsContent value="estimates">
              {role && BILLING_ROLES.includes(role) && <PatientQuotations patientId={patient.id} />}
              {clinical && <PatientEstimates patientId={patient.id} data={clinical} role={role} />}
            </TabsContent>
            <TabsContent value="billing">
              {clinical && <BillingTotals data={clinical} />}
              <PatientInvoices patient={patient} />
            </TabsContent>
            <TabsContent value="payments">
              <PatientPayments patient={patient} />
            </TabsContent>
            <TabsContent value="documents">
              <PatientDocuments patient={patient} onChanged={load} />
            </TabsContent>
            <TabsContent value="forms">
              <PatientFormSubmissions patientId={patient.id} />
            </TabsContent>
            <TabsContent value="insurance">
              <PatientInsurance patientId={patient.id} />
            </TabsContent>
          </Tabs>
        </TabsContent>
        <TabsContent value="gallery">
          <PatientDocuments patient={patient} onChanged={load} gallery />
        </TabsContent>
        <TabsContent value="activity">
          <PatientActivity patientId={patient.id} canSeeNotes={isCare} />
        </TabsContent>
      </Tabs>
      {ConfirmDialogComponent}
    </div>
  )
}
