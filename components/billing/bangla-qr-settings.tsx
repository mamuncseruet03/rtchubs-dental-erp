'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { Loader2, QrCode, Save } from 'lucide-react'
import { missingMerchantFields, type BanglaQrMerchant } from '@/lib/bangla-qr/emv'

// Mirrors lib/bangla-qr/settings.ts (server-only): payments.banglaQr.<field>.
const PREFIX = 'payments.banglaQr.'
const FIELDS = [
  'templateId',
  'guid',
  'merchantAccount',
  'templateRaw',
  'mcc',
  'merchantName',
  'merchantCity',
  'postalCode',
] as const
type Field = (typeof FIELDS)[number]

const EMPTY: Record<Field, string> = {
  templateId: '',
  guid: '',
  merchantAccount: '',
  templateRaw: '',
  mcc: '8021',
  merchantName: '',
  merchantCity: '',
  postalCode: '',
}

/**
 * Bangla QR merchant details. Everything here comes from the clinic's bank or
 * payment service provider; until the required fields are filled in, no QR
 * is shown to patients.
 */
export function BanglaQrSettings() {
  const t = useTranslations('billing.banglaQr')
  const { toast } = useToast()
  const [values, setValues] = useState<Record<Field, string>>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/settings?category=payments')
      .then((res) => (res.ok ? res.json() : null))
      .then((result) => {
        if (!result?.data) return
        const loaded = { ...EMPTY }
        for (const s of result.data as Array<{ key: string; value: string }>) {
          const field = s.key.slice(PREFIX.length) as Field
          if (s.key.startsWith(PREFIX) && FIELDS.includes(field)) loaded[field] = s.value
        }
        setValues(loaded)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const missing = missingMerchantFields(values as Partial<BanglaQrMerchant>)
  const ready = missing.length === 0

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: FIELDS.map((field) => ({
            key: `${PREFIX}${field}`,
            value: values[field].trim(),
            category: 'payments',
          })),
        }),
      })
      if (!res.ok) throw new Error(t('saveError'))
      toast({ title: t('savedTitle'), description: ready ? t('savedReady') : t('savedIncomplete') })
    } catch (err) {
      toast({
        title: t('saveError'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const field = (name: Field, opts: { placeholder?: string; hint?: string } = {}) => (
    <div>
      <Label htmlFor={`bqr-${name}`}>{t(`fields.${name}`)}</Label>
      <Input
        id={`bqr-${name}`}
        value={values[name]}
        placeholder={opts.placeholder}
        onChange={(e) => setValues((prev) => ({ ...prev, [name]: e.target.value }))}
      />
      {opts.hint && <p className="text-xs text-muted-foreground mt-1">{opts.hint}</p>}
    </div>
  )

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5" />
              {t('title')}
            </CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </div>
          <Badge variant={ready ? 'default' : 'secondary'}>
            {ready ? t('ready') : t('notSetUp')}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t('fromBank')}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {field('templateId', { placeholder: '26', hint: t('hints.templateId') })}
              {field('guid', { hint: t('hints.guid') })}
              {field('merchantAccount', { hint: t('hints.merchantAccount') })}
            </div>
            {field('templateRaw', { hint: t('hints.templateRaw') })}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {field('merchantName', { hint: t('hints.merchantName') })}
              {field('merchantCity', { placeholder: 'Dhaka', hint: t('hints.merchantCity') })}
              {field('mcc', { hint: t('hints.mcc') })}
              {field('postalCode')}
            </div>
            {!ready && (
              <p className="text-xs text-amber-700">
                {t('missing', { fields: missing.map((m) => t(`fields.${m}`)).join(', ') })}
              </p>
            )}
            <div className="flex justify-end">
              <Button onClick={save} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                {t('save')}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
