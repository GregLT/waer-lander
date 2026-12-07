import { NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'
import { FALLBACK_CODE, getServiceClient, lookupQuizJourney, mintCode, resolveEmailFromKx, pushToKlaviyo, type SurveyRow } from '@/lib/quizsurvey-server'

// Only these fields can be written from the browser. Anything else (discount_code, redemption, klaviyo flags)
// is set here on the server.
const ANSWER_FIELDS = [
  'started_at', 'time_taken_s', 'device', 'current_screen',
  'q1', 'q1_other', 'q_brand', 'q2_rating', 'q2_text', 'q3_rating', 'q3_why_other', 'q4', 'q4_other',
  'q5', 'q5_other', 'q5_country', 'q5_order', 'q6', 'q7', 'q8', 'q8_other', 'q8_order',
] as const

function pickAnswers(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const k of ANSWER_FIELDS) if (body[k] !== undefined) out[k] = body[k]
  return out
}

const cleanEmail = (v: unknown) => {
  if (typeof v !== 'string') return undefined
  const e = v.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : undefined
}

export async function POST(req: Request) {
  try {
    const body = await req.json() as Record<string, unknown>
    const respondent_id = body.respondent_id
    if (!respondent_id || typeof respondent_id !== 'string') {
      return NextResponse.json({ error: 'missing respondent_id' }, { status: 400 })
    }
    // People arrive with a Klaviyo _kx token (or, as a fallback, ?email=). The email is resolved on the server.
    const kx = typeof body.klaviyo_kx === 'string' ? body.klaviyo_kx.trim().slice(0, 300) || undefined : undefined
    const results_url = typeof body.return_url === 'string' && /^https?:\/\//.test(body.return_url) ? body.return_url.slice(0, 600) : undefined
    let email = cleanEmail(body.email)
    const quiz_result = typeof body.quiz_result === 'string' ? body.quiz_result.trim().slice(0, 80) || undefined : undefined
    const answers = pickAnswers(body)
    const now = new Date().toISOString()

    const svc = getServiceClient()
    const db = svc ?? getSupabase()

    if (!body.completed) {
      const { error } = await db
        .from('quiz_survey_responses')
        .upsert({ respondent_id, email, klaviyo_kx: kx, results_url, quiz_result, completed: false, updated_at: now, ...answers }, { onConflict: 'respondent_id' })
      if (error) {
        console.error('quizsurvey upsert error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ ok: true })
    }

    // Final submit. Without the service key we cannot read rows back, so keep the old behaviour (shared code).
    if (!email && kx && svc) email = (await resolveEmailFromKx(kx)) ?? undefined
    let code = FALLBACK_CODE
    let issued: string | null = FALLBACK_CODE
    if (svc) {
      const { data: mine } = await svc.from('quiz_survey_responses')
        .select('discount_code, completed').eq('respondent_id', respondent_id).maybeSingle()
      if (mine?.completed && mine.discount_code) {
        // Same person resubmitting: show the same code again.
        return NextResponse.json({ ok: true, code: mine.discount_code })
      }
      // One unique code per email address. A second device or session shows the first code and mints nothing.
      const prior = email
        ? (await svc.from('quiz_survey_responses').select('discount_code')
            .eq('email', email).eq('completed', true).not('discount_code', 'is', null)
            .neq('respondent_id', respondent_id).limit(1)).data?.[0]
        : undefined
      if (prior?.discount_code) {
        code = prior.discount_code
        issued = null
      } else {
        const minted = await mintCode()
        code = minted.code
        issued = minted.code
      }
    }

    // Link back to the quiz journey. The lead scent stands in for quiz_result when the link had no ?result=.
    const journey = svc && email ? await lookupQuizJourney(email) : null

    const { error } = await db.from('quiz_survey_responses').upsert({
      respondent_id, email, klaviyo_kx: kx, results_url, quiz_result: quiz_result ?? journey?.lead_scent ?? undefined, completed: true, completed_at: now, updated_at: now,
      discount_code: issued, ...answers,
      ...(journey ? { invite_id: journey.invite_id, journey_session_id: journey.session_id, lead_scent: journey.lead_scent } : {}),
    }, { onConflict: 'respondent_id' })
    if (error) {
      console.error('quizsurvey upsert error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    // Klaviyo after the save, so a Klaviyo problem never loses an answer. Failures are recorded for the sync button.
    if (svc && (email || kx) && issued) {
      try {
        const { data: row } = await svc.from('quiz_survey_responses').select('*').eq('respondent_id', respondent_id).single()
        await pushToKlaviyo(row as SurveyRow)
        await svc.from('quiz_survey_responses').update({ klaviyo_synced: true, klaviyo_error: null }).eq('respondent_id', respondent_id)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        console.error('quizsurvey klaviyo failed:', msg)
        await svc.from('quiz_survey_responses').update({ klaviyo_error: msg }).eq('respondent_id', respondent_id)
      }
    }

    return NextResponse.json({ ok: true, code })
  } catch (e) {
    console.error('quizsurvey route error:', e)
    return NextResponse.json({ error: 'internal error' }, { status: 500 })
  }
}
