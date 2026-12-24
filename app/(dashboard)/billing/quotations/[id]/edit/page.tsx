'use client'

import { use } from 'react'
import { QuotationEditor } from '@/components/billing/quotation-editor'

export default function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  return <QuotationEditor quotationId={use(params).id} />
}
