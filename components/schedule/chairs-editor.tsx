'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import type { Chair } from '@/hooks/use-chairs'
import { useToast } from '@/hooks/use-toast'
import { CHAIR_COLORS } from '@/lib/schedule'

/** Names, colors and which chairs are in use. */
export function ChairsEditor() {
  const t = useTranslations('schedule.settings')
  const { toast } = useToast()
  const [chairs, setChairs] = useState<Chair[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const res = await fetch('/api/schedule/chairs').catch(() => null)
    if (res?.ok) setChairs((await res.json()).chairs)
    else setError(t('failed'))
  }, [t])

  useEffect(() => {
    load()
  }, [load])

  const call = async (path: string, method: string, body?: object) => {
    setError('')
    const res = await fetch(`/api/schedule/chairs${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    }).catch(() => null)
    if (res?.ok) toast({ title: t('chairSaved') })
    else setError((await res?.json().catch(() => null))?.error ?? t('failed'))
    await load()
  }
  const edit = (id: string, change: Partial<Chair>) =>
    setChairs((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)))
  const save = ({ id, name, color, isActive }: Chair) =>
    call(`/${id}`, 'PUT', { name, color, isActive })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t('chairs')}</CardTitle>
        <CardDescription>{t('chairsDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {chairs.map((c) => (
          <form
            key={c.id}
            className="flex flex-wrap items-center gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              save(c)
            }}
          >
            <input
              type="color"
              aria-label={t('chairColor', { chair: c.name })}
              className="h-9 w-12 cursor-pointer rounded border bg-background"
              value={c.color}
              onChange={(e) => edit(c.id, { color: e.target.value })}
            />
            <Input
              required
              maxLength={50}
              aria-label={t('chairName', { number: c.number })}
              className="w-48"
              value={c.name}
              onChange={(e) => edit(c.id, { name: e.target.value })}
            />
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={c.isActive}
                onCheckedChange={(isActive) => save({ ...c, isActive })}
              />
              {t('inUse')}
            </label>
            <Button type="submit" size="sm" variant="outline">
              {t('save')}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t('removeChair', { chair: c.name })}
              onClick={() => call(`/${c.id}`, 'DELETE')}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </form>
        ))}
        <Button
          variant="outline"
          onClick={() =>
            call('', 'POST', {
              name: t('newChair', { number: Math.max(0, ...chairs.map((c) => c.number)) + 1 }),
              color: CHAIR_COLORS[chairs.length % CHAIR_COLORS.length],
            })
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          {t('addChair')}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
