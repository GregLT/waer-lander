'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

const btn: React.CSSProperties = { background: '#1a1a1a', color: '#fff', border: 'none', borderRadius: 4, padding: '9px 16px', fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', textDecoration: 'none', display: 'inline-block' }

export function SyncButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function run() {
    setBusy(true); setMsg('')
    try {
      const res = await fetch('/api/quizsurvey/admin/sync', { method: 'POST' })
      const d = await res.json()
      if (!res.ok) { setMsg(d.error ?? 'Sync failed'); setBusy(false); return }
      const bit = (k: string, v: { error?: string; fixed?: number; redeemed?: number; purchased?: number; tried?: number; checked?: number }) =>
        v.error ? `${k}: ${v.error}` : `${k}: ${v.fixed ?? v.redeemed ?? v.purchased ?? 0} updated of ${v.tried ?? v.checked ?? 0}`
      setMsg([bit('codes', d.codes), bit('klaviyo', d.klaviyo), bit('redemptions', d.redemptions), bit('holdout', d.audience)].join(' | '))
      router.refresh()
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Sync failed') }
    setBusy(false)
  }
  return (
    <div>
      <button style={btn} onClick={run} disabled={busy}>{busy ? 'Syncing...' : 'Sync Shopify and Klaviyo'}</button>
      {msg && <p style={{ fontSize: 12, color: '#666', margin: '8px 0 0' }}>{msg}</p>}
    </div>
  )
}

export function AudienceForm() {
  const router = useRouter()
  const [group, setGroup] = useState<'invited' | 'control'>('control')
  const [emails, setEmails] = useState('')
  const [msg, setMsg] = useState('')
  async function save() {
    setMsg('Saving...')
    const res = await fetch('/api/quizsurvey/admin/audience', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group, emails: emails.split(/[\s,;]+/).filter(Boolean) }),
    })
    const d = await res.json()
    setMsg(res.ok ? `Saved ${d.saved} to ${d.group}` : d.error ?? 'Failed')
    if (res.ok) { setEmails(''); router.refresh() }
  }
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start', marginTop: 16 }}>
      <select value={group} onChange={e => setGroup(e.target.value as 'invited' | 'control')} style={{ padding: 9, fontSize: 13 }}>
        <option value="control">Control (not invited)</option>
        <option value="invited">Invited</option>
      </select>
      <textarea value={emails} onChange={e => setEmails(e.target.value)} placeholder="Paste emails, one per line" rows={3}
        style={{ flex: '1 1 260px', padding: 8, fontSize: 13, fontFamily: 'inherit', border: '1px solid #ccc', borderRadius: 4 }} />
      <button style={btn} onClick={save} disabled={!emails.trim()}>Save</button>
      {msg && <span style={{ fontSize: 12, color: '#666', alignSelf: 'center' }}>{msg}</span>}
    </div>
  )
}
