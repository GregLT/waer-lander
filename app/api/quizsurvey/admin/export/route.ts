import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, isAdminCookie } from '@/lib/quizsurvey-auth'
import { getServiceClient } from '@/lib/quizsurvey-server'

export const dynamic = 'force-dynamic'

const COLS = ['completed_at', 'email', 'invite_id', 'lead_scent', 'quiz_result', 'completed', 'q1', 'q1_other', 'q_brand', 'q2_rating', 'q2_text', 'q3_rating', 'q3_why_other',
  'q4', 'q4_other', 'q5', 'q5_other', 'q5_country', 'q6', 'q7', 'q8', 'q8_other', 'device', 'time_taken_s', 'discount_code', 'code_redeemed', 'redeemed_at', 'redeemed_revenue']

const cell = (v: unknown) => {
  const s = v == null ? '' : Array.isArray(v) ? v.join(' > ') : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export async function GET() {
  if (!isAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value)) return new NextResponse('Not found', { status: 404 })
  const svc = getServiceClient()
  if (!svc) return new NextResponse('SUPABASE_SERVICE_ROLE_KEY is not set', { status: 500 })
  const { data, error } = await svc.from('quiz_survey_responses').select(COLS.join(',')).order('id')
  if (error) return new NextResponse(error.message, { status: 500 })
  const rows = (data ?? []) as unknown as Record<string, unknown>[]
  const csv = [COLS.join(','), ...rows.map(r => COLS.map(c => cell(r[c])).join(','))].join('\n')
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="waer-quiz-survey-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  })
}
