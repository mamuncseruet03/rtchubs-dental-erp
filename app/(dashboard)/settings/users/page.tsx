'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { roles } from '@/lib/user-roles'
import { getNavigationForRole } from '@/config/nav'
import { useToast } from '@/hooks/use-toast'
type Role = (typeof roles)[number]
type User = {
  id: string
  name: string
  email: string
  role: Role
  isActive: boolean
  protected: boolean
  isHospitalAdmin: boolean
  mustChangePassword: boolean
  staff?: { id: string; employeeId: string }
}
type Directory = { users: User[]; menus: Partial<Record<Role, string[]>> }
const select = 'h-10 rounded-md border px-3 text-sm bg-background'
const label = (v: string) =>
  v
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
export default function Users() {
  const [data, set] = useState<Directory>()
  const [err, error] = useState('')
  const [busy, saving] = useState(false)
  const [query, search] = useState('')
  const [filter, choose] = useState('')
  const [status, show] = useState('')
  const [role, pick] = useState<Role>('DOCTOR')
  const [menu, customize] = useState<string[]>([])
  const [editing, edit] = useState<User>()
  const { toast } = useToast()
  async function load() {
    try {
      const res = await fetch('/api/user-management')
      if (!res.ok) {
        error(
          res.status === 403
            ? 'Only clinic administrators can manage users.'
            : 'Could not load users.'
        )
        return
      }
      const directory: Directory = await res.json()
      set(directory)
      customize(directory.menus[role] || [])
    } catch {
      error('Could not load users.')
    }
  }
  useEffect(() => {
    void load()
  }, [])
  async function save(path: string, body: object) {
    saving(true)
    try {
      const res = await fetch('/api/' + path, {
        method: path === 'role-menu' ? 'PUT' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw Error((await res.json().catch(() => null))?.error || 'Unable to save.')
      edit(undefined)
      await load()
      toast({ title: 'Changes saved' })
    } catch (e) {
      toast({ title: (e as Error).message, variant: 'destructive' })
    } finally {
      saving(false)
    }
  }
  if (err) return <p role="alert">{err}</p>
  if (!data) return <p>Loading accounts…</p>
  const rows = data.users.filter(
    (u) =>
      (!filter || filter === u.role) &&
      (!status || u.isActive === (status === 'active')) &&
      [u.name, u.email, u.staff?.employeeId]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  )
  const options = roles.map((r) => (
    <option key={r} value={r}>
      {label(r)}
    </option>
  ))
  const original = data.users.find((u) => u.id === editing?.id)
  return (
    <main className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Users & roles</h1>
          <p className="text-muted-foreground text-sm">
            {data.users.filter((u) => u.isActive).length} active · {data.users.length} total
            accounts
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/staff">Staff directory</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/staff/invites">Invitations</Link>
          </Button>
          <Button asChild>
            <Link href="/staff/new">Add user</Link>
          </Button>
        </div>
      </div>
      <section className="border rounded-xl bg-card">
        <div className="flex flex-wrap gap-2 p-4">
          <Input
            className="max-w-sm"
            aria-label="Search accounts"
            placeholder="Search name, email or employee ID"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className={select}
            aria-label="Filter role"
            value={filter}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All roles</option>
            {options}
          </select>
          <select
            className={select}
            aria-label="Filter status"
            value={status}
            onChange={(e) => show(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        {!rows.length && <p className="p-4">No matching accounts.</p>}
        {rows.map((u) => (
          <div
            key={u.id}
            className="grid gap-3 p-4 border-t md:grid-cols-[2fr_1fr_1fr_auto] items-center text-sm"
          >
            <div className="min-w-0">
              <strong>
                {u.name} {u.isHospitalAdmin ? '· Clinic owner' : ''}
              </strong>
              <p className="break-all text-muted-foreground">{u.email}</p>
              {u.mustChangePassword && <small>Password change required</small>}
            </div>
            {editing?.id === u.id ? (
              <>
                <select
                  className={select}
                  aria-label="Assign role"
                  value={editing.role}
                  onChange={(e) => edit({ ...editing, role: e.target.value as Role })}
                >
                  {options}
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={editing.isActive}
                    onChange={(e) => edit({ ...editing, isActive: e.target.checked })}
                  />{' '}
                  Active
                </label>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => edit(undefined)}
                    variant="outline"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={
                      busy ||
                      !original ||
                      (editing.role === u.role && editing.isActive === u.isActive)
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          'Change access for ' + u.email + ' and end current web sessions?'
                        )
                      )
                        void save('user-management', {
                          ...editing,
                          previousRole: u.role,
                          previousActive: u.isActive,
                        })
                    }}
                  >
                    Save
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span>{label(u.role)}</span>
                <span className={u.isActive ? 'text-emerald-700' : 'text-muted-foreground'}>
                  {u.isActive ? 'Active' : 'Inactive'}
                </span>
                <div className="flex gap-2 items-center">
                  {u.staff && (
                    <Button asChild variant="ghost" size="sm">
                      <Link href={'/staff/' + u.staff.id + '/edit'}>Profile</Link>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || u.protected}
                    onClick={() => edit({ ...u })}
                  >
                    {u.protected ? 'Protected' : 'Edit access'}
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}
      </section>
      <section className="space-y-4 border rounded-xl p-5 bg-card">
        <h2 className="font-semibold">Role menus</h2>
        <p className="text-muted-foreground text-sm">
          Choose sidebar sections for each role. Hiding a menu affects navigation only. Server
          permissions still follow the assigned role.
        </p>
        <select
          className={select}
          aria-label="Manage role menus"
          value={role}
          disabled={busy}
          onChange={(e) => {
            const r = e.target.value as Role
            pick(r)
            customize(data.menus[r] || [])
          }}
        >
          {options}
        </select>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {getNavigationForRole(role).map((s) => (
            <fieldset key={s.title} className="space-y-2">
              <legend className="font-medium mb-1">{s.title}</legend>
              {s.items.map((item) => (
                <label key={item.href} className="block text-sm">
                  <input
                    type="checkbox"
                    disabled={busy || role === 'ADMIN' || item.href === '/dashboard'}
                    checked={!menu.includes(item.href)}
                    onChange={(e) =>
                      customize(
                        e.target.checked
                          ? menu.filter((v) => v !== item.href)
                          : [...menu, item.href]
                      )
                    }
                  />{' '}
                  {item.title}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        {role !== 'ADMIN' && (
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => save('role-menu', { role, hidden: menu })}>
              Save menu
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => customize([])}>
              Show all
            </Button>
          </div>
        )}
      </section>
    </main>
  )
}
