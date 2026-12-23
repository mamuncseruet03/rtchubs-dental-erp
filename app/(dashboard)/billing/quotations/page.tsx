'use client'

import { useDeferredValue, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { QuotationList } from '@/components/billing/quotation-list'
import { selectClass } from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'CANCELLED']

export default function QuotationsPage() {
  const t = useTranslations('quotations')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const wanted = useDeferredValue(search.trim())
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        <Button asChild>
          <Link href="/billing/quotations/new">
            <Plus className="mr-2 h-4 w-4" />
            {t('new')}
          </Link>
        </Button>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          type="search"
          aria-label={t('search')}
          placeholder={t('search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label={t('statusLabel')}
          className={`${selectClass} sm:w-48`}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t('anyStatus')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
      </div>
      <QuotationList search={wanted} status={status} />
    </div>
  )
}
