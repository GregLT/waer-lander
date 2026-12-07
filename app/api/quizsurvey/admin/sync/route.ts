import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, isAdminCookie } from '@/lib/quizsurvey-auth'
import { getServiceClient, lookupOrdersByEmail, lookupRedemption, mintCode, pushToKlaviyo, shopifyConfigured, type SurveyRow } from '@/lib/quizsurvey-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const step = async <T,>(fn: () => Promise<T>) => {
  try { return await fn() } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
}

// Catch-up job. Each step reports its own error so one failure does not hide the rest.
export async function POST() {
  if (!isAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const svc = getServiceClient()
  if (!svc) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set' }, { status: 500 })

  // 1. Completed responses that never got a code (Shopify was down at submit time).
  const codes = await step(async () => {
    const { data } = await svc.from('quiz_survey_responses').select('respondent_id, email').eq('completed', true).is('discount_code', null).limit(200)
    let fixed = 0
    for (const r of data ?? []) {
      // A repeat submission from the same email deliberately has no code of its own.
      if (r.email) {
        const { data: prior } = await svc.from('quiz_survey_responses').select('respondent_id')
          .eq('email', r.email).not('discount_code', 'is', null).limit(1)
        if (prior?.length) continue
      }
      const m = await mintCode()
      if (!m.unique) continue
      await svc.from('quiz_survey_responses').update({ discount_code: m.code, klaviyo_synced: false }).eq('respondent_id', r.respondent_id)
      fixed++
    }
    return { tried: data?.length ?? 0, fixed }
  })

  // 2. Klaviyo writes that failed or never ran.
  const klaviyo = await step(async () => {
    const { data } = await svc.from('quiz_survey_responses').select('*')
      .eq('completed', true).eq('klaviyo_synced', false).not('email', 'is', null).not('discount_code', 'is', null).limit(200)
    let fixed = 0
    for (const r of data ?? []) {
      try {
        await pushToKlaviyo(r as SurveyRow)
        await svc.from('quiz_survey_responses').update({ klaviyo_synced: true, klaviyo_error: null }).eq('respondent_id', r.respondent_id)
        fixed++
      } catch (e) {
        await svc.from('quiz_survey_responses').update({ klaviyo_error: e instanceof Error ? e.message : String(e) }).eq('respondent_id', r.respondent_id)
      }
    }
    return { tried: data?.length ?? 0, fixed }
  })

  // 3. Redemptions of unique codes.
  const redemptions = await step(async () => {
    if (!shopifyConfigured()) throw new Error('SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_API_TOKEN are not set')
    const { data } = await svc.from('quiz_survey_responses').select('respondent_id, discount_code')
      .eq('code_redeemed', false).like('discount_code', 'WAER10-%').limit(500)
    let redeemed = 0
    for (const r of data ?? []) {
      const hit = await lookupRedemption(r.discount_code as string)
      if (hit) {
        await svc.from('quiz_survey_responses').update({ code_redeemed: true, redeemed_at: hit.at, redeemed_revenue: hit.total }).eq('respondent_id', r.respondent_id)
        redeemed++
      }
    }
    return { checked: data?.length ?? 0, redeemed }
  })

  // 4. Holdout: has each invited or control person ordered since they were assigned?
  const audience = await step(async () => {
    if (!shopifyConfigured()) throw new Error('SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_API_TOKEN are not set')
    const { data } = await svc.from('quiz_survey_audience').select('email, assigned_at').eq('purchased', false).limit(2000)
    const hits = await lookupOrdersByEmail((data ?? []).map(r => ({ email: r.email as string, since: r.assigned_at as string })))
    for (const [email, o] of hits) {
      await svc.from('quiz_survey_audience').update({ purchased: true, purchased_at: o.at, purchase_total: o.total, checked_at: new Date().toISOString() }).eq('email', email)
    }
    return { checked: data?.length ?? 0, purchased: hits.size }
  })

  return NextResponse.json({ codes, klaviyo, redemptions, audience })
}
