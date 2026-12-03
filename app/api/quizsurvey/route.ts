import { NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'

const SHOPIFY_STORE_DOMAIN   = process.env.SHOPIFY_STORE_DOMAIN   || ''
const SHOPIFY_ADMIN_API_TOKEN = process.env.SHOPIFY_ADMIN_API_TOKEN || ''
const SHOPIFY_QUIZ_PRICE_RULE_ID = process.env.SHOPIFY_QUIZ_PRICE_RULE_ID || ''
const KLAVIYO_API_KEY         = process.env.KLAVIYO_API_KEY        || ''

function genCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = 'QUIZ10-'
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)]
  return s
}

async function createShopifyCode(code: string): Promise<boolean> {
  if (!SHOPIFY_STORE_DOMAIN || !SHOPIFY_ADMIN_API_TOKEN || !SHOPIFY_QUIZ_PRICE_RULE_ID) return false
  try {
    const res = await fetch(
      `https://${SHOPIFY_STORE_DOMAIN}/admin/api/2024-01/price_rules/${SHOPIFY_QUIZ_PRICE_RULE_ID}/discount_codes.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': SHOPIFY_ADMIN_API_TOKEN,
        },
        body: JSON.stringify({ discount_code: { code } }),
      }
    )
    return res.ok
  } catch {
    return false
  }
}

async function updateKlaviyo(email: string, quizResult: string, answers: Record<string, unknown>) {
  if (!KLAVIYO_API_KEY || !email) return
  const properties = {
    quiz_survey_q1:        answers.q1,
    quiz_survey_q2_rating: answers.q2_rating,
    quiz_survey_q2_text:   answers.q2_text,
    quiz_survey_q3_rating: answers.q3_rating,
    quiz_survey_q3_why:    answers.q3_why,
    quiz_survey_q4:        answers.q4,
    quiz_survey_q5:        answers.q5,
    quiz_survey_q6:        answers.q6,
    quiz_survey_q7:        answers.q7,
    quiz_survey_q8:        answers.q8,
    quiz_survey_result:    quizResult,
    quiz_survey_completed_at: new Date().toISOString(),
  }
  const headers = {
    'Authorization': `Klaviyo-API-Key ${KLAVIYO_API_KEY}`,
    'Content-Type': 'application/json',
    'revision': '2024-02-15',
  }
  try {
    await fetch('https://a.klaviyo.com/api/profile-import/', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: {
          type: 'profile',
          attributes: { email, properties },
        },
      }),
    })
    await fetch('https://a.klaviyo.com/api/events/', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: {
          type: 'event',
          attributes: {
            metric: { data: { type: 'metric', attributes: { name: 'Quiz Survey Completed' } } },
            profile: { data: { type: 'profile', attributes: { email } } },
            properties,
          },
        },
      }),
    })
  } catch { /* non-fatal */ }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { respondent_id, completed, email, quiz_result, ...rest } = body

    if (!respondent_id || typeof respondent_id !== 'string') {
      return NextResponse.json({ error: 'missing respondent_id' }, { status: 400 })
    }

    const supabase = getSupabase()

    if (!completed) {
      const { error } = await supabase
        .from('quiz_survey_responses')
        .upsert(
          { respondent_id, email, quiz_result, completed: false, updated_at: new Date().toISOString(), ...rest },
          { onConflict: 'respondent_id' }
        )
      if (error) {
        console.error('quiz upsert error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ ok: true })
    }

    const code = genCode()
    const shopifyOk = await createShopifyCode(code)

    const { error } = await supabase
      .from('quiz_survey_responses')
      .upsert(
        {
          respondent_id, email, quiz_result,
          completed: true,
          completed_at: new Date().toISOString(),
          discount_code: shopifyOk ? code : null,
          updated_at: new Date().toISOString(),
          ...rest,
        },
        { onConflict: 'respondent_id' }
      )

    if (error) {
      console.error('quiz upsert error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    if (shopifyOk) {
      await updateKlaviyo(email || '', quiz_result || '', { ...rest, discount_code: code })
    }

    return NextResponse.json({ ok: true, code: shopifyOk ? code : null })
  } catch (e) {
    console.error('quiz route error:', e)
    return NextResponse.json({ error: 'internal error' }, { status: 500 })
  }
}
