import { NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'

const DISCOUNT_CODE   = 'QUIZTHANKYOU10'
const KLAVIYO_API_KEY = process.env.KLAVIYO_API_KEY || ''

async function sendKlaviyoEvent(kx: string, quizResult: string, returnUrl: string, answers: Record<string, unknown>, code: string) {
  if (!KLAVIYO_API_KEY || !kx) return

  const properties: Record<string, unknown> = {
    quiz_result:          quizResult || undefined,
    results_url:          returnUrl || undefined,
    q1_reason:            answers.q1,
    q1_reason_other:      answers.q1_other,
    q2_brand_perception:  answers.q_brand,
    q3_completed_quiz:    answers.q2_rating === 1 ? 'Yes' : answers.q2_rating === 0 ? 'No' : undefined,
    q3_stopped_reason:    answers.q2_text,
    q4_result_match:      answers.q3_rating,
    q4_match_comment:     answers.q3_why_other,
    q5_after_results:     answers.q4,
    q6_barriers:          answers.q5,
    q6_top_barrier:       Array.isArray(answers.q5) ? answers.q5[0] : undefined,
    q7_would_have_helped: answers.q6,
    q8_would_change:      answers.q7,
    q9_buys_from:         answers.q8,
    discount_code:        code,
  }

  // Strip undefined values so Klaviyo doesn't store null properties
  for (const k of Object.keys(properties)) {
    if (properties[k] === undefined) delete properties[k]
  }

  const headers = {
    'Authorization': `Klaviyo-API-Key ${KLAVIYO_API_KEY}`,
    'Content-Type': 'application/json',
    'revision': '2024-02-15',
  }

  try {
    await fetch('https://a.klaviyo.com/api/events/', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: {
          type: 'event',
          attributes: {
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'Completed Quiz Survey' },
              },
            },
            profile: {
              data: {
                type: 'profile',
                attributes: { _kx: kx },
              },
            },
            properties,
          },
        },
      }),
    })
  } catch (e) {
    console.error('klaviyo event error:', e)
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { respondent_id, completed, klaviyo_kx, quiz_result, return_url, ...rest } = body

    if (!respondent_id || typeof respondent_id !== 'string') {
      return NextResponse.json({ error: 'missing respondent_id' }, { status: 400 })
    }

    // Strip fields that have no DB column
    const { klaviyo_kx: _kx2, return_url: _ru, ...dbRest } = { klaviyo_kx, return_url, ...rest }

    const supabase = getSupabase()

    if (!completed) {
      const { error } = await supabase
        .from('quiz_survey_responses')
        .upsert(
          { respondent_id, quiz_result, completed: false, updated_at: new Date().toISOString(), ...dbRest },
          { onConflict: 'respondent_id' }
        )
      if (error) {
        console.error('quiz upsert error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ ok: true })
    }

    const code = DISCOUNT_CODE

    const { error } = await supabase
      .from('quiz_survey_responses')
      .upsert(
        {
          respondent_id,
          quiz_result,
          completed: true,
          completed_at: new Date().toISOString(),
          discount_code: code,
          updated_at: new Date().toISOString(),
          ...dbRest,
        },
        { onConflict: 'respondent_id' }
      )

    if (error) {
      console.error('quiz upsert error:', error)
      // Still return the code even if DB save failed
      return NextResponse.json({ ok: false, code, error: error.message }, { status: 200 })
    }

    await sendKlaviyoEvent(klaviyo_kx || '', quiz_result || '', return_url || '', rest, code)

    return NextResponse.json({ ok: true, code })
  } catch (e) {
    console.error('quiz route error:', e)
    return NextResponse.json({ code: DISCOUNT_CODE, error: 'internal error' }, { status: 200 })
  }
}
