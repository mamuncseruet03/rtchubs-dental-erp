'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useBillFormat } from './bill-parts'
import { QuotationStatus } from './quotation-status'

interface Row {
  id: string
  quotationNo: string
  version: number
  status: string
  expired: boolean
  validUntil: string | null
  totalAmount: string
  createdAt: string
  invoiced: boolean
  paid: number
  patient: { id: string; patientId: string; firstName: string; lastName: string }
}

/** Quotations as cards, newest first: all of the clinic's or one patient's. */
export function QuotationList({
  patientId,
  search = '',
  status = '',
}: {
  patientId?: string
  search?: string
  status?: string
}) {
  const t = useTranslations('quotations')
  const { money, formatDate } = useBillFormat()
  const query = new URLSearchParams({
    ...(patientId && { patientId }),
    ...(search && { search }),
    ...(status && { status }),
  }).toString()
  const [at, setAt] = useState({ query, page: 1 })
  const page = at.query === query ? at.page : 1
  const [data, setData] = useState<{ quotations: Row[]; total: number; pages: number } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/quotations?${query}&page=${page}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        setData(await res.json())
        setFailed(false)
      })
      .catch(() => !controller.signal.aborted && setFailed(true))
    return () => controller.abort()
  }, [query, page])

  if (failed) return <p className="py-8 text-center text-destructive">{t('loadFailed')}</p>
  if (!data) return <Skeleton className="h-40" />
  if (data.total === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        <FileText className="mx-auto mb-2 h-8 w-8" />
        {t('empty')}
      </div>
    )
  }
  return (
    <>
      <ul className="space-y-3">
        {data.quotations.map((q) => (
          <li key={q.id}>
            <Link
              href={`/billing/quotations/${q.id}`}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border bg-card p-4 hover:border-primary"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {q.quotationNo}
                  <span className="text-sm font-normal text-muted-foreground">v{q.version}</span>
                  <QuotationStatus status={q.status} expired={q.expired} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {!patientId && `${q.patient.firstName} ${q.patient.lastName} · `}
                  {formatDate(q.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{money(q.totalAmount)}</p>
                {q.status === 'ACCEPTED' && (
                  <p className="text-sm text-muted-foreground">
                    {q.paid >= Number(q.totalAmount)
                      ? t('pay.paid')
                      : q.paid > 0
                        ? t('pay.part', { amount: money(q.paid) })
                        : t('pay.unpaid')}
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {data.pages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setAt({ query, page: page - 1 })}
          >
            {t('newer')}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t('page', { page, pages: data.pages })}
          </span>
          <Button
            variant="outline"
            disabled={page >= data.pages}
            onClick={() => setAt({ query, page: page + 1 })}
          >
            {t('older')}
          </Button>
        </div>
      )}
    </>
  )
}
