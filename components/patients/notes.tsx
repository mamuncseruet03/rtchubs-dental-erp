'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Paperclip, Pencil, Trash2, X } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { selectClass } from '@/components/schedule/types'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { uploadUrl } from '@/lib/storage/keys'
import { cn } from '@/lib/utils'

const TYPES = ['ADMINISTRATIVE', 'DIAGNOSIS', 'TREATMENT', 'PLAN'] as const
export type NoteType = (typeof TYPES)[number]

const BORDER: Record<NoteType, string> = {
  ADMINISTRATIVE: 'border-l-slate-400',
  DIAGNOSIS: 'border-l-amber-500',
  TREATMENT: 'border-l-green-600',
  PLAN: 'border-l-blue-600',
}
const TEMPLATES = ['caries', 'periapical', 'afterCare'] as const

interface Note {
  id: string
  type: NoteType
  body: string
  toothNumber: number | null
  createdAt: string
  author: string | null
  canChange: boolean
  treatmentPlan: { id: string; title: string } | null
  documents: { id: string; originalName: string; filePath: string; fileType: string }[]
}

interface PatientNotesProps {
  patientId: string
  role?: string
  /** What a new note is, unless changed. */
  type?: NoteType
  /** The tooth picked on the chart, which a note can be tied to. */
  tooth?: number | null
  /** Shows only this plan's notes, and writes to it. */
  planId?: string
  /** A new note was asked for: start in the text. */
  autoFocus?: boolean
  onChanged?: () => void
}

/** Notes on a patient, with templates, a tooth and attached files. */
export function PatientNotes(props: PatientNotesProps) {
  const { patientId, role, tooth, planId, autoFocus, onChanged } = props
  const t = useTranslations('record.notes')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const clinical = role === 'ADMIN' || role === 'DOCTOR'
  const allowed = clinical || role === 'RECEPTIONIST'
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<NoteType | 'all'>('all')
  const [chosenType, setChosenType] = useState<NoteType>(props.type ?? 'ADMINISTRATIVE')
  const type = clinical ? chosenType : 'ADMINISTRATIVE'
  const [body, setBody] = useState('')
  const [onTooth, setOnTooth] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const url = `/api/patients/${patientId}/notes`

  const load = useCallback(async () => {
    try {
      const res = await fetch(planId ? `${url}?planId=${planId}` : url)
      if (!res.ok) throw new Error()
      setNotes((await res.json()).notes ?? [])
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [url, planId])

  useEffect(() => {
    if (allowed) load()
  }, [allowed, load])

  if (!allowed) return null

  const send = async (path: string, init: RequestInit) => {
    const res = await fetch(path, init)
    const result = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(result.error)
    return result
  }
  const json = (method: string, data: unknown) => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const run = async (action: () => Promise<void>) => {
    setSaving(true)
    try {
      await action()
      onChanged?.()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: t('failed'),
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      await load()
      setSaving(false)
    }
  }
  const clear = () => {
    setBody('')
    setFile(null)
    if (picker.current) picker.current.value = ''
  }

  const save = () =>
    run(async () => {
      const { id } = await send(
        url,
        json('POST', {
          type,
          body,
          toothNumber: tooth && onTooth ? tooth : null,
          treatmentPlanId: planId ?? null,
        })
      )
      // The note is saved by now; a file that fails must not make it twice.
      const attached = file
      clear()
      if (attached) {
        const form = new FormData()
        form.append('file', attached)
        form.append('documentType', attached.type.startsWith('image/') ? 'PHOTO' : 'OTHER')
        form.append('noteId', id)
        await send(`/api/patients/${patientId}/documents`, { method: 'POST', body: form })
      }
    })
  const remove = async (id: string) => {
    const ok = await confirm({
      title: t('deleteTitle'),
      description: t('deleteDesc'),
      confirmLabel: t('delete'),
    })
    if (ok) await run(async () => void (await send(`${url}/${id}`, { method: 'DELETE' })))
  }

  const shown = notes?.filter((n) => filter === 'all' || n.type === filter)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            {clinical && (
              <select
                aria-label={t('typeLabel')}
                className={cn(selectClass, 'h-8 w-auto py-1')}
                value={type}
                onChange={(e) => setChosenType(e.target.value as NoteType)}
              >
                {TYPES.map((x) => (
                  <option key={x} value={x}>
                    {t(`type.${x}`)}
                  </option>
                ))}
              </select>
            )}
            {clinical && (
              <>
                <span className="text-xs text-muted-foreground">{t('templates')}</span>
                {TEMPLATES.map((key) => (
                  <Button
                    key={key}
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() =>
                      setBody((b) =>
                        [b.trim(), t(`template.${key}.text`)].filter(Boolean).join('\n')
                      )
                    }
                  >
                    {t(`template.${key}.name`)}
                  </Button>
                ))}
              </>
            )}
          </div>
          <Textarea
            aria-label={t('placeholder')}
            placeholder={t('placeholder')}
            rows={4}
            maxLength={10_000}
            autoFocus={autoFocus}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <input
              ref={picker}
              type="file"
              className="hidden"
              aria-label={t('attach')}
              accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <Button size="sm" variant="ghost" onClick={() => picker.current?.click()}>
              <Paperclip className="mr-2 h-4 w-4" />
              {file ? file.name : t('attach')}
            </Button>
            {file && (
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label={t('removeFile')}
                onClick={() => {
                  setFile(null)
                  if (picker.current) picker.current.value = ''
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
            {!!tooth && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={onTooth}
                  onChange={(e) => setOnTooth(e.target.checked)}
                />
                {t('toTooth', { number: tooth })}
              </label>
            )}
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" disabled={!body && !file} onClick={clear}>
                {t('cancel')}
              </Button>
              <Button size="sm" disabled={saving || !body.trim()} onClick={save}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('save')}
              </Button>
            </span>
          </div>
        </div>

        {!planId && (
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('typeLabel')}>
            {(['all', ...TYPES] as const).map((x) => (
              <Button
                key={x}
                size="sm"
                className="h-7"
                variant={filter === x ? 'default' : 'outline'}
                aria-pressed={filter === x}
                onClick={() => setFilter(x)}
              >
                {t(`type.${x}`)}
              </Button>
            ))}
          </div>
        )}

        {failed ? (
          <p className="text-sm text-destructive">{t('loadFailed')}</p>
        ) : !shown ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="max-h-[40rem] space-y-3 overflow-y-auto">
            {shown.map((note) => (
              <li
                key={note.id}
                className={cn('rounded-md border border-l-4 p-3 text-sm', BORDER[note.type])}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Avatar className="h-7 w-7">
                    <AvatarFallback className="text-xs">
                      {(note.author ?? '?')
                        .split(' ')
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join('')}
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-medium">{note.author ?? t('unknownAuthor')}</span>
                  <Badge variant="secondary">{t(`type.${note.type}`)}</Badge>
                  {note.toothNumber && (
                    <Badge variant="outline">{t('tooth', { number: note.toothNumber })}</Badge>
                  )}
                  {note.treatmentPlan && !planId && (
                    <a
                      className="text-xs text-primary hover:underline"
                      href={`/treatments/plans/${note.treatmentPlan.id}`}
                    >
                      {note.treatmentPlan.title}
                    </a>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {fmt.formatDate(note.createdAt)}
                  </span>
                  {note.canChange && (
                    <span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label={t('edit')}
                        onClick={() => setEditing({ id: note.id, body: note.body })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label={t('delete')}
                        onClick={() => remove(note.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </span>
                  )}
                </div>
                {editing?.id === note.id ? (
                  <div className="mt-2 space-y-2">
                    <Textarea
                      aria-label={t('edit')}
                      value={editing.body}
                      maxLength={10_000}
                      onChange={(e) => setEditing({ id: note.id, body: e.target.value })}
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                        {t('cancel')}
                      </Button>
                      <Button
                        size="sm"
                        disabled={saving || !editing.body.trim()}
                        onClick={() =>
                          run(async () => {
                            await send(`${url}/${note.id}`, json('PUT', { body: editing.body }))
                            setEditing(null)
                          })
                        }
                      >
                        {t('save')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 break-words whitespace-pre-wrap">{note.body}</p>
                )}
                {note.documents.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {note.documents.map((doc) => (
                      <a
                        key={doc.id}
                        href={uploadUrl(doc.filePath)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        {doc.fileType.startsWith('image/') ? (
                          <img
                            src={uploadUrl(doc.filePath)}
                            alt={doc.originalName}
                            className="h-16 w-16 rounded border object-cover"
                          />
                        ) : (
                          <>
                            <Paperclip className="h-3 w-3" />
                            {doc.originalName}
                          </>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {ConfirmDialogComponent}
    </Card>
  )
}
