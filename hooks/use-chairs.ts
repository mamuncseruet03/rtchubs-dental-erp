'use client'

import { useEffect, useState } from 'react'

export interface Chair {
  id: string
  number: number
  name: string
  color: string
  isActive: boolean
}

/** The clinic's chairs in use, plus `current` even if it was switched off. */
export function useChairs(current?: number | null): Chair[] {
  const [chairs, setChairs] = useState<Chair[]>([])

  useEffect(() => {
    let active = true
    fetch('/api/schedule/chairs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.chairs)) setChairs(data.chairs)
      })
      .catch((error) => console.error('Error fetching chairs:', error))
    return () => {
      active = false
    }
  }, [])

  return chairs.filter((c) => c.isActive || c.number === current)
}
