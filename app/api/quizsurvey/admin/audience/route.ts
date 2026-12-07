import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, isAdminCookie } from '@/lib/quizsurvey-auth'
import { getServiceClient } from '@/lib/quizsurvey-server'

export const dynamic = 'force-dynamic'

// Body: { group: 'invited' | 'control', emails: string[] }. Re-sending an email moves it to the new group and resets its purchase check.
export async function POST(req: Request) {
  if (!isAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const svc = getServiceClient()
  if (!svc) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set' }, { status: 500 })

  const body = await req.json().catch(() => null) as { group?: string; emails?: unknown } | null
  if (!body || (body.group !== 'invited' && body.group !== 'control') || !Array.isArray(body.emails)) {
    return NextResponse.json({ error: 'Send { group: "invited" | "control", emails: [...] }' }, { status: 400 })
  }
  const emails = Array.from(new Set(
    body.emails.map(e => String(e).trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254),
  ))
  if (!emails.length) return NextResponse.json({ error: 'No valid emails' }, { status: 400 })

  const now = new Date().toISOString()
  const { error } = await svc.from('quiz_survey_audience').upsert(
    emails.map(email => ({ email, grp: body.group, assigned_at: now, purchased: false, purchased_at: null, purchase_total: null, checked_at: null })),
    { onConflict: 'email' },
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, saved: emails.length, group: body.group })
}
