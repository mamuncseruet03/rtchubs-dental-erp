'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Check, ClipboardList, Loader2, Stethoscope, X } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { selectClass } from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import {
  ARCHES,
  isPrimary,
  isUpper,
  parseSurfaces,
  parseTeeth,
  SURFACES,
  type Dentition,
  type Surface,
} from '@/lib/teeth'
import { cn } from '@/lib/utils'
import { isOpenPlan, type ClinicalData } from './clinical-types'
import { CONDITIONS, procedureMark, ToothSide, ToothTop, type Mark } from './tooth'

type Mode = 'diagnosis' | 'plan' | 'performed'

/** What can be found on a tooth, by the kind of care it belongs to. */
const FINDINGS: Record<string, string[]> = {
  DIAGNOSTIC: [
    'PULPITIS',
    'CARIES',
    'INCIPIENT_CARIES',
    'PIGMENTATION',
    'FRACTURED',
    'MISSING',
    'PERIAPICAL_SMALL',
    'PERIAPICAL_MEDIUM',
    'PERIAPICAL_LARGE',
    'ABSCESS',
    'ROTATED',
    'DISPLACED',
    'UNERUPTED',
    'SENSITIVE',
  ],
  RESTORATIVE: ['FILLED', 'INLAY', 'VENEER', 'CROWN', 'BRIDGE', 'DENTURE'],
  ORAL_SURGERY: ['IMPLANT', 'EXTRACTION'],
  ENDODONTIC: ['ROOT_CANAL', 'POST'],
  ORTHODONTIC: ['BRACKET'],
  PREVENTIVE: ['SEALANT'],
  PERIODONTIC: ['PERIODONTAL', 'MOBILITY'],
  PEDIATRIC: ['UNERUPTED', 'SEALANT'],
}
const CATEGORIES = [
  'DIAGNOSTIC',
  'RESTORATIVE',
  'PROSTHODONTIC',
  'ORAL_SURGERY',
  'ENDODONTIC',
  'ORTHODONTIC',
  'PREVENTIVE',
  'PERIODONTIC',
  'PEDIATRIC',
  'COSMETIC',
  'EMERGENCY',
]
// The catalogue has no category for children's care; these are found by name.
const PEDIATRIC = /fluorid|sealant|pulpotomy|space maintainer|pediatric|paediatric|primary/i

const TOOTH_NAMES = [
  'centralIncisor',
  'lateralIncisor',
  'canine',
  'firstPremolar',
  'secondPremolar',
  'firstMolar',
  'secondMolar',
  'thirdMolar',
]
const toothNameKey = (n: number) => TOOTH_NAMES[(n % 10) - 1 + (isPrimary(n) && n % 10 > 3 ? 2 : 0)]

type Selection = Map<number, Set<Surface>>

interface OdontogramProps {
  patientId: string
  data: ClinicalData
  canEdit: boolean
  /** Shows this plan's work and adds to it, rather than to a plan of choice. */
  planId?: string
  onChanged: () => Promise<void> | void
  /** In place of the usual heading. */
  title?: string
  /** The one tooth that is selected, if it is only one. */
  onTooth?: (tooth: number | null) => void
}

/** The tooth chart: what was found, is planned and was done, and adding to it. */
export function Odontogram(props: OdontogramProps) {
  const { patientId, data, canEdit, planId, onChanged, onTooth } = props
  const t = useTranslations('record.chart')
  const tChart = useTranslations('clinical.chart')
  const tCategory = useTranslations('treatments.category')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const [dentition, setDentition] = useState<Dentition>(() =>
    data.findings.some((f) => isPrimary(f.toothNumber)) &&
    !data.findings.some((f) => !isPrimary(f.toothNumber))
      ? 'primary'
      : 'permanent'
  )
  const [selection, setSelection] = useState<Selection>(new Map())
  const [mode, setMode] = useState<Mode>(planId ? 'plan' : 'diagnosis')
  const [category, setCategory] = useState('DIAGNOSTIC')
  const [tool, setTool] = useState('')
  const [severity, setSeverity] = useState('MILD')
  const [note, setNote] = useState('')
  const [doctorId, setDoctorId] = useState(data.doctors.length === 1 ? data.doctors[0].id : '')
  const openPlans = data.plans.filter(isOpenPlan)
  const [chosenPlan, setChosenPlan] = useState(planId ?? openPlans[0]?.id ?? '')
  const [busy, setBusy] = useState(false)

  const planned = useMemo(
    () =>
      data.plans
        .filter((p) => (planId ? p.id === planId : p.status !== 'CANCELLED'))
        .flatMap((plan) => plan.items.map((item) => ({ ...item, plan })))
        .filter((i) => i.status !== 'CANCELLED'),
    [data.plans, planId]
  )
  // Done at a visit but not written up as a treatment: only the plan knows.
  const done = planned.filter((i) => i.status === 'COMPLETED' && !i.treatmentId)
  // Planned work of a plan, and treatments that were set up without one.
  const inPlan = new Set(planned.map((i) => i.treatmentId))
  const open = [
    ...planned.filter((i) => i.status !== 'COMPLETED'),
    ...data.treatments
      .filter((x) => ['PLANNED', 'IN_PROGRESS'].includes(x.status) && !inPlan.has(x.id))
      .map((x) => ({ ...x, plan: null })),
  ]
  const performed = data.treatments.filter((x) => x.status === 'COMPLETED')
  const active = data.findings.filter((f) => !f.resolvedDate)

  const marks = useMemo(() => {
    const byTooth = new Map<number, { marks: Mark[]; labels: string[] }>()
    const add = (tooth: number, mark: Mark, label: string) => {
      const entry = byTooth.get(tooth) ?? { marks: [], labels: [] }
      entry.marks.push(mark)
      entry.labels.push(label)
      byTooth.set(tooth, entry)
    }
    for (const f of active) {
      if (!CONDITIONS[f.condition]) continue
      const surfaces = SURFACES.filter((s) => f[s])
      add(
        f.toothNumber,
        { ...CONDITIONS[f.condition], surfaces: surfaces.length ? surfaces : undefined },
        tChart(`condition.${f.condition}`)
      )
    }
    for (const [work, state] of [
      [[...performed, ...done], 'performed'],
      [open, 'planned'],
    ] as const) {
      for (const x of work) {
        for (const tooth of parseTeeth(x.toothNumbers)) {
          const surfaces = parseSurfaces(x.toothNumbers, tooth)
          add(
            tooth,
            {
              ...procedureMark(x.procedure, state === 'performed'),
              surfaces: surfaces.length ? surfaces : undefined,
            },
            `${x.procedure.name} (${t(state)})`
          )
        }
      }
    }
    return byTooth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, planned, t, tChart])

  const select = (next: Selection) => {
    setSelection(next)
    onTooth?.(next.size === 1 ? [...next.keys()][0] : null)
  }
  const toggleTooth = (tooth: number) => {
    const next = new Map(selection)
    if (!next.delete(tooth)) next.set(tooth, new Set())
    select(next)
  }
  const toggleSurface = (surface: Surface, teeth: number[]) => {
    const next = new Map(selection)
    const on = !teeth.every((tooth) => selection.get(tooth)?.has(surface))
    for (const tooth of teeth) {
      const surfaces = new Set(next.get(tooth))
      if (on) surfaces.add(surface)
      else surfaces.delete(surface)
      next.set(tooth, surfaces)
    }
    select(next)
  }

  const teeth = [...selection.keys()]
  const inCategory = (key: string) =>
    data.procedures.filter((p) =>
      key === 'PEDIATRIC' ? PEDIATRIC.test(p.name) : p.category === key
    )
  const tabs = CATEGORIES.filter((key) =>
    mode === 'diagnosis' ? FINDINGS[key] : inCategory(key).length > 0
  )
  const tab = tabs.includes(category) ? category : tabs[0]
  const procedure = mode === 'diagnosis' ? undefined : data.procedures.find((p) => p.id === tool)
  const condition = mode === 'diagnosis' && CONDITIONS[tool] ? tool : ''

  const request = async (url: string, method: string, body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(result.error)
    return result
  }
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      return true
    } catch (err) {
      toast({
        variant: 'destructive',
        title: t('failed'),
        description: err instanceof Error ? err.message : undefined,
      })
      return false
    } finally {
      await onChanged()
      setBusy(false)
    }
  }

  const apply = async (wholeMouth: boolean) => {
    const ok = await run(async () => {
      if (condition) {
        for (const [toothNumber, surfaces] of selection) {
          await request('/api/dental-chart', 'POST', {
            patientId,
            toothNumber,
            condition,
            severity,
            notes: note.trim() || undefined,
            ...Object.fromEntries([...surfaces].map((s) => [s, true])),
          })
        }
        return
      }
      const body = { procedureId: tool, teeth: wholeMouth ? [] : teeth }
      if (mode === 'performed') {
        await request(`/api/patients/${patientId}/performed`, 'POST', { ...body, doctorId })
      } else {
        const saved = await request(`/api/patients/${patientId}/plan-items`, 'POST', {
          ...body,
          planId: chosenPlan || null,
        })
        setChosenPlan(saved.planId)
      }
    })
    if (!ok) return
    toast({ title: t(mode === 'performed' ? 'performedSaved' : 'saved') })
    setNote('')
    select(new Map())
  }

  const teethRow = (numbers: number[]) => (
    <div className="flex justify-center">
      {numbers.map((n, i) => {
        const entry = marks.get(n)
        const chosen = selection.has(n)
        const name = `${n} ${tChart(`toothName.${toothNameKey(n)}`)}`
        const top = (
          <ToothTop
            key="top"
            number={n}
            marks={entry?.marks ?? []}
            selected={selection.get(n) ?? new Set()}
            label={(s) => `${n} ${tChart(`surfaces.${s}`)}`}
            onSurface={canEdit ? (s) => toggleSurface(s, [n]) : undefined}
          />
        )
        const side = (
          <button
            key="side"
            type="button"
            aria-pressed={chosen}
            aria-label={[name, ...(entry?.labels ?? [])].join(', ')}
            title={[name, ...(entry?.labels ?? [])].join('\n')}
            onClick={() => toggleTooth(n)}
            className={cn(
              'flex flex-col items-center rounded-md p-0.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
              isUpper(n) ? '' : 'flex-col-reverse',
              chosen && 'bg-sky-100 ring-2 ring-sky-500 dark:bg-sky-900'
            )}
          >
            <span className="text-[11px] font-medium">{n}</span>
            <ToothSide number={n} marks={entry?.marks ?? []} className="h-16 sm:h-20" />
          </button>
        )
        return (
          <div
            key={n}
            className={cn(
              'flex w-10 shrink-0 flex-col items-center gap-1 lg:w-auto lg:min-w-0 lg:flex-1',
              i === numbers.length / 2 && 'border-l'
            )}
          >
            {isUpper(n) ? [side, top] : [top, side]}
          </div>
        )
      })}
    </div>
  )

  const arches = ARCHES[dentition]
  const wholeMouth = [
    ...open.map((x) => ({ ...x, state: 'planned' as const })),
    ...done.map((x) => ({ ...x, state: 'performed' as const })),
    ...performed.map((x) => ({ ...x, state: 'performed' as const, plan: null })),
  ].filter((x) => parseTeeth(x.toothNumbers).length === 0)
  const only = teeth.length === 1 ? teeth[0] : null
  const aboutTooth = only
    ? [
        ...open.map((x) => ({ ...x, state: 'planned' as const })),
        ...done.map((x) => ({ ...x, state: 'performed' as const })),
        ...performed.map((x) => ({ ...x, state: 'performed' as const })),
      ].filter((x) => parseTeeth(x.toothNumbers).includes(only))
    : []

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>{props.title ?? t('title')}</CardTitle>
        <div className="flex rounded-md border p-0.5" role="group" aria-label={t('dentition')}>
          {(['permanent', 'primary'] as const).map((d) => (
            <Button
              key={d}
              size="sm"
              variant={dentition === d ? 'default' : 'ghost'}
              aria-pressed={dentition === d}
              onClick={() => {
                setDentition(d)
                select(new Map())
              }}
            >
              {t(d)}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 overflow-x-auto rounded-md border p-3">
          <p className="text-center text-xs text-muted-foreground">{t('upper')}</p>
          {teethRow(arches.upper)}
          <hr />
          {teethRow(arches.lower)}
          <p className="text-center text-xs text-muted-foreground">{t('lower')}</p>
        </div>

        {wholeMouth.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2 text-sm">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              {t('wholeMouth')}
            </span>
            {wholeMouth.map((x) => (
              <Link
                key={x.id}
                href={x.plan ? `/treatments/plans/${x.plan.id}` : `/treatments/${x.id}`}
                title={t(x.state)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-3 py-1 hover:underline',
                  x.state === 'planned'
                    ? 'border-dashed border-blue-500'
                    : 'border-green-600 bg-green-50 dark:bg-green-950'
                )}
              >
                {x.state === 'performed' && (
                  <Check className="h-3 w-3" aria-label={t('performed')} />
                )}
                {x.procedure.name}
              </Link>
            ))}
          </div>
        )}

        {only && (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">
              {t('tooth', { number: only })}: {tChart(`toothName.${toothNameKey(only)}`)}
            </p>
            {aboutTooth.length === 0 && !active.some((f) => f.toothNumber === only) && (
              <p className="text-muted-foreground">{t('nothingOnTooth')}</p>
            )}
            <ul>
              {active
                .filter((f) => f.toothNumber === only)
                .map((f) => (
                  <li key={f.id}>{tChart(`condition.${f.condition}`)}</li>
                ))}
              {aboutTooth.map((x) => (
                <li key={x.id}>
                  {x.procedure.name} <span className="text-muted-foreground">({t(x.state)})</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {canEdit && (
          <div className="space-y-3 rounded-md border bg-muted/20 p-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('modeLabel')}>
              {(
                [
                  ['diagnosis', Stethoscope],
                  ['plan', ClipboardList],
                  ['performed', Check],
                ] as const
              ).map(([m, Icon]) => (
                <Button
                  key={m}
                  variant={mode === m ? 'default' : 'outline'}
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m)
                    setTool('')
                  }}
                >
                  <Icon className="mr-2 h-4 w-4" />
                  {t(`mode.${m}`)}
                </Button>
              ))}
              {mode === 'performed' && (
                <select
                  aria-label={t('performedBy')}
                  className={cn(selectClass, 'w-auto')}
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                >
                  <option value="">{t('performedBy')}</option>
                  {data.doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      Dr. {d.firstName} {d.lastName}
                    </option>
                  ))}
                </select>
              )}
              {mode === 'plan' && !planId && (
                <select
                  aria-label={t('addTo')}
                  className={cn(selectClass, 'w-auto')}
                  value={openPlans.some((p) => p.id === chosenPlan) ? chosenPlan : ''}
                  onChange={(e) => setChosenPlan(e.target.value)}
                >
                  <option value="">{t('newPlan')}</option>
                  {openPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.planNumber}: {p.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap gap-1 rounded-md bg-muted p-1" role="group">
              {tabs.map((key) => (
                <Button
                  key={key}
                  size="sm"
                  variant={tab === key ? 'secondary' : 'ghost'}
                  className={tab === key ? 'bg-background shadow-xs' : ''}
                  aria-pressed={tab === key}
                  onClick={() => setCategory(key)}
                >
                  {key === 'PEDIATRIC' ? t('pediatric') : tCategory(key)}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {(mode === 'diagnosis'
                ? (FINDINGS[tab] ?? []).map((id) => ({
                    id,
                    label: tChart(`condition.${id}`),
                    price: '',
                    mark: CONDITIONS[id] as Mark,
                  }))
                : inCategory(tab).map((p) => ({
                    id: p.id,
                    label: p.name,
                    price: fmt.formatCurrency(p.basePrice),
                    mark: procedureMark(p, mode === 'performed'),
                  }))
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={tool === option.id}
                  onClick={() => setTool(tool === option.id ? '' : option.id)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-md border bg-background p-2 text-center text-xs hover:border-primary',
                    tool === option.id && 'border-primary ring-2 ring-primary/40'
                  )}
                >
                  <Glyph mark={option.mark} />
                  {option.label}
                  {option.price && <span className="text-muted-foreground">{option.price}</span>}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
              <span>
                {teeth.length ? t('selected', { teeth: teeth.join(', ') }) : t('selectTeeth')}
              </span>
              {teeth.length > 0 && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  aria-label={t('clear')}
                  onClick={() => select(new Map())}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
              {condition && teeth.length > 0 && (
                <>
                  {CONDITIONS[condition].shape === 'surface' && (
                    <span className="flex gap-1" role="group" aria-label={t('surfaces')}>
                      {SURFACES.map((s) => {
                        const on = teeth.every((n) => selection.get(n)?.has(s))
                        return (
                          <Button
                            key={s}
                            size="sm"
                            className="h-7 px-2"
                            variant={on ? 'default' : 'outline'}
                            aria-pressed={on}
                            onClick={() => toggleSurface(s, teeth)}
                          >
                            {tChart(`surfaces.${s}`)}
                          </Button>
                        )
                      })}
                    </span>
                  )}
                  <select
                    aria-label={t('severity')}
                    className={cn(selectClass, 'h-8 w-auto py-1')}
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                  >
                    {['MILD', 'MODERATE', 'SEVERE'].map((s) => (
                      <option key={s} value={s}>
                        {tChart(`severity.${s}`)}
                      </option>
                    ))}
                  </select>
                  <Input
                    aria-label={t('note')}
                    placeholder={t('note')}
                    maxLength={190}
                    className="h-8 w-48"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </>
              )}
              <span className="ml-auto flex gap-2">
                {busy && <Loader2 className="h-5 w-5 animate-spin" />}
                {procedure && (
                  <Button
                    variant="outline"
                    disabled={busy || (mode === 'performed' && !doctorId)}
                    onClick={() => apply(true)}
                  >
                    {t('applyWhole')}
                  </Button>
                )}
                <Button
                  disabled={
                    busy ||
                    teeth.length === 0 ||
                    !(condition || procedure) ||
                    (mode === 'performed' && !doctorId)
                  }
                  onClick={() => apply(false)}
                >
                  {teeth.length ? t('apply', { count: teeth.length }) : t('applyNone')}
                  {procedure &&
                    teeth.length > 0 &&
                    ` · ${fmt.formatCurrency(Number(procedure.basePrice) * teeth.length)}`}
                </Button>
              </span>
            </div>
          </div>
        )}

        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">{t('legend')}</summary>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {Object.entries(CONDITIONS).map(([key, mark]) => (
              <li key={key} className="flex items-center gap-2">
                <Glyph mark={mark} />
                {tChart(`condition.${key}`)}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-blue-600" /> {t('planned')}
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-green-600" /> {t('performed')}
            </li>
          </ul>
        </details>
      </CardContent>
    </Card>
  )
}

/** A mark on a small tooth, as its button and legend entry. */
function Glyph({ mark }: { mark: Mark }) {
  return mark.shape === 'surface' ? (
    <span className="flex h-10 items-center">
      <ToothTop number={16} marks={[mark]} selected={new Set()} label={() => ''} />
    </span>
  ) : (
    <ToothSide number={11} marks={[mark]} className="h-10" />
  )
}
