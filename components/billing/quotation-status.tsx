'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'

const LOOK: Record<string, string> = {
  DRAFT: 'bg-muted text-muted-foreground',
  SENT: 'bg-blue-100 text-blue-800',
  ACCEPTED: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-800',
  CANCELLED: 'bg-muted text-muted-foreground',
}

export function QuotationStatus({ status, expired }: { status: string; expired?: boolean }) {
  const t = useTranslations('quotations')
  return (
    <span className="inline-flex gap-1">
      <Badge className={`border-0 ${LOOK[status] ?? LOOK.DRAFT}`}>{t(`status.${status}`)}</Badge>
      {expired && <Badge className="border-0 bg-amber-100 text-amber-900">{t('expired')}</Badge>}
    </span>
  )
}
