'use client'
import { useEffect, useState } from 'react'
import { getNavigationForRole } from '@/config/nav'
export function useRoleMenu(role: string) {
  const [hidden, set] = useState<string[]>([])
  useEffect(() => {
    let active = true
    if (role !== 'ADMIN')
      fetch('/api/role-menu')
        .then((r) => (r.ok ? r.json() : []))
        .then((v) => {
          if (active && Array.isArray(v)) set(v)
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [role])
  return getNavigationForRole(role)
    .map((s) => ({
      ...s,
      items: s.items.filter((i) => role === 'ADMIN' || !hidden.includes(i.href)),
    }))
    .filter((s) => s.items.length)
}
