import { NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'

const DISCOUNT_CODE  = 'QUIZTHANKYOU10'
const KLAVIYO_API_KEY = process.env.KLAVIYO_API_KEY || ''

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

    const code = DISCOUNT_CODE

    const { error } = await supabase
      .from('quiz_survey_responses')
      .upsert(
        {
          respondent_id, email, quiz_result,
          completed: true,
          completed_at: new Date().toISOString(),
          discount_code: code,
          updated_at: new Date().toISOString(),
          ...rest,
        },
        { onConflict: 'respondent_id' }
      )

    if (error) {
      console.error('quiz upsert error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    await updateKlaviyo(email || '', quiz_result || '', { ...rest, discount_code: code })

    return NextResponse.json({ ok: true, code })
  } catch (e) {
    console.error('quiz route error:', e)
    return NextResponse.json({ error: 'internal error' }, { status: 500 })
  }
}
