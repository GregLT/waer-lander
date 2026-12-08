import { randomInt } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { Q_BRAND_OPTS, Q1_OPTS, Q4_OPTS, Q5_OPTS, Q6_OPTS, Q8_OPTS, type Opt } from './quizsurvey-options'

// QUIZSURVEY_SUPABASE_URL exists only so tests can point at a fake. Leave it unset in production.
export const SUPABASE_URL = process.env.QUIZSURVEY_SUPABASE_URL || 'https://uagrnylqcgqzkigvbljd.supabase.co'
export const FALLBACK_CODE = 'QUIZTHANKYOU10'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

// Server only. Returns null when the service role key is not set.
export function getServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false } })
}

export const generateCode = () =>
  'WAER10-' + Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')

export const shopifyConfigured = () => !!(process.env.SHOPIFY_STORE_DOMAIN && process.env.SHOPIFY_ADMIN_API_TOKEN)

async function shopifyGraphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const domain = process.env.SHOPIFY_STORE_DOMAIN!.replace(/^https?:\/\//, '').replace(/\/+$/, '')
  const res = await fetch(`https://${domain}/admin/api/2024-10/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': process.env.SHOPIFY_ADMIN_API_TOKEN! },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}`)
  const body = await res.json() as { data?: T; errors?: Array<{ message: string }> }
  if (body.errors?.length) throw new Error(body.errors[0].message)
  if (!body.data) throw new Error('Shopify returned no data')
  return body.data
}

// Single use, 10.00 off the order, minimum basket SURVEY_CODE_MIN_SPEND (default 25). Needs the write_discounts scope.
// Optional SURVEY_CODE_EXPIRY_DAYS adds an expiry; by default codes do not expire.
export async function createShopifyCode(code: string): Promise<void> {
  const days = Number(process.env.SURVEY_CODE_EXPIRY_DAYS)
  const endsAt = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null
  const data = await shopifyGraphql<{ discountCodeBasicCreate: { codeDiscountNode: { id: string } | null; userErrors: Array<{ message: string }> } }>(
    `mutation($d: DiscountCodeBasicInput!) {
       discountCodeBasicCreate(basicCodeDiscount: $d) { codeDiscountNode { id } userErrors { message } }
     }`,
    {
      d: {
        title: `Survey ${code}`, code, startsAt: new Date().toISOString(), endsAt,
        usageLimit: 1, appliesOncePerCustomer: true,
        combinesWith: { orderDiscounts: false, productDiscounts: false, shippingDiscounts: true },
        customerSelection: { all: true },
        minimumRequirement: { subtotal: { greaterThanOrEqualToSubtotal: String(Number(process.env.SURVEY_CODE_MIN_SPEND) >= 0 && process.env.SURVEY_CODE_MIN_SPEND ? Number(process.env.SURVEY_CODE_MIN_SPEND).toFixed(2) : '25.00') } },
        customerGets: { value: { discountAmount: { amount: '10.00', appliesOnEachItem: false } }, items: { all: true } },
      },
    },
  )
  const r = data.discountCodeBasicCreate
  if (!r.codeDiscountNode) throw new Error(r.userErrors.map(e => e.message).join('; ') || 'Discount was not created')
}

// A unique code when Shopify is configured, otherwise the shared fallback so respondents always get something.
export async function mintCode(): Promise<{ code: string; unique: boolean }> {
  if (!shopifyConfigured()) return { code: FALLBACK_CODE, unique: false }
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateCode()
    try {
      await createShopifyCode(code)
      return { code, unique: true }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.error('quizsurvey: code creation failed', msg)
      if (!/taken|already|unique/i.test(msg)) break
    }
  }
  return { code: FALLBACK_CODE, unique: false }
}

// Did this code get used, and what was the order worth?
export async function lookupRedemption(code: string): Promise<{ at: string; total: number } | null> {
  const data = await shopifyGraphql<{ orders: { nodes: Array<{ createdAt: string; totalPriceSet: { shopMoney: { amount: string } } }> } }>(
    `query($q: String!) { orders(first: 1, query: $q) { nodes { createdAt totalPriceSet { shopMoney { amount } } } } }`,
    { q: `discount_code:${code}` },
  )
  const o = data.orders.nodes[0]
  return o ? { at: o.createdAt, total: Number(o.totalPriceSet.shopMoney.amount) } : null
}

// First order placed on or after `since` for each email, looked up in chunks to keep queries short.
export async function lookupOrdersByEmail(people: Array<{ email: string; since: string }>): Promise<Map<string, { at: string; total: number }>> {
  const out = new Map<string, { at: string; total: number }>()
  for (let i = 0; i < people.length; i += 15) {
    const chunk = people.slice(i, i + 15)
    const q = chunk.map(c => `email:"${c.email.replace(/"/g, '')}"`).join(' OR ')
    const data = await shopifyGraphql<{ orders: { nodes: Array<{ email: string | null; createdAt: string; totalPriceSet: { shopMoney: { amount: string } } }> } }>(
      `query($q: String!) { orders(first: 250, query: $q, sortKey: CREATED_AT) { nodes { email createdAt totalPriceSet { shopMoney { amount } } } } }`,
      { q },
    )
    for (const c of chunk) {
      const hit = data.orders.nodes.find(o => o.email?.toLowerCase() === c.email && new Date(o.createdAt) >= new Date(c.since))
      if (hit) out.set(c.email, { at: hit.createdAt, total: Number(hit.totalPriceSet.shopMoney.amount) })
    }
  }
  return out
}

// ─── Klaviyo ───────────────────────────────────────────────────────────────

// The survey link carries a Klaviyo _kx token instead of an email. Look the profile up to get the email, which the
// unique code and the quiz journey lookup both need. Returns null on any problem. NOTE: relies on Klaviyo accepting
// _kx as a profile filter, which should be confirmed against the live API before sending.
export async function resolveEmailFromKx(kx: string): Promise<string | null> {
  const key = process.env.KLAVIYO_API_KEY
  if (!key || /["\\]/.test(kx)) return null
  try {
    const r = await fetch(`${KLAVIYO_BASE}/api/profiles/?filter=${encodeURIComponent(`equals(_kx,"${kx}")`)}&fields[profile]=email`, {
      headers: { Authorization: `Klaviyo-API-Key ${key}`, revision: '2024-10-15', Accept: 'application/json' },
    })
    if (!r.ok) return null
    const email = ((await r.json()) as { data?: Array<{ attributes?: { email?: string } }> }).data?.[0]?.attributes?.email
    return typeof email === 'string' && email.includes('@') ? email.toLowerCase() : null
  } catch (e) {
    console.error('quizsurvey: _kx lookup failed', e instanceof Error ? e.message : e)
    return null
  }
}

// ─── Quiz journey lookup ─────────────────────────────────────────────────────

const KLAVIYO_BASE = process.env.QUIZSURVEY_KLAVIYO_URL || 'https://a.klaviyo.com'
// The Klaviyo metric "Quiz Answers". Override with KLAVIYO_QUIZ_METRIC_ID if it is ever recreated.
const QUIZ_METRIC_ID = process.env.KLAVIYO_QUIZ_METRIC_ID || 'YkscJP'

export interface QuizJourney { invite_id: string; session_id: string | null; lead_scent: string | null }

// Latest "Quiz Answers" event for this email. Needs a Klaviyo key with read access to profiles and events.
// Returns null on any problem: the survey must never fail because this lookup did.
export async function lookupQuizJourney(email: string): Promise<QuizJourney | null> {
  const key = process.env.KLAVIYO_API_KEY
  if (!key || /["\\]/.test(email)) return null
  const headers = { Authorization: `Klaviyo-API-Key ${key}`, revision: '2024-10-15', Accept: 'application/json' }
  try {
    const pr = await fetch(`${KLAVIYO_BASE}/api/profiles/?filter=${encodeURIComponent(`equals(email,"${email}")`)}&fields[profile]=email`, { headers })
    if (!pr.ok) return null
    const profileId = ((await pr.json()) as { data?: Array<{ id: string }> }).data?.[0]?.id
    if (!profileId) return null

    const filter = encodeURIComponent(`equals(metric_id,"${QUIZ_METRIC_ID}"),equals(profile_id,"${profileId}")`)
    const er = await fetch(`${KLAVIYO_BASE}/api/events/?filter=${filter}&sort=-datetime&page[size]=1&fields[event]=event_properties,datetime`, { headers })
    if (!er.ok) return null
    const props = ((await er.json()) as { data?: Array<{ attributes?: { event_properties?: Record<string, unknown> } }> }).data?.[0]?.attributes?.event_properties
    const invite = props?.invite_id
    if (typeof invite !== 'string' || !invite) return null
    const skus = props?.scent_skus
    return {
      invite_id: invite,
      session_id: typeof props?.session_id === 'string' ? props.session_id : null,
      lead_scent: Array.isArray(skus) && typeof skus[0] === 'string' ? skus[0] : null,
    }
  } catch (e) {
    console.error('quizsurvey: journey lookup failed', e instanceof Error ? e.message : e)
    return null
  }
}

const labelIn = (opts: Opt[], k?: string | null) => (k ? opts.find(o => o.k === k)?.label ?? k : undefined)

export interface SurveyRow {
  respondent_id: string
  email: string | null
  quiz_result: string | null
  q1: string | null; q1_other?: string | null
  q2_rating: number | null; q2_text: string | null
  q3_rating: number | null; q3_why_other: string | null
  q4: string | null; q4_other?: string | null
  q5: string[] | null; q5_other?: string | null; q5_country?: string | null
  q6: string | null; q7: string | null
  q8: string[] | null; q8_other?: string | null
  discount_code: string | null
  invite_id?: string | null; journey_session_id?: string | null
  q_brand?: string | null; klaviyo_kx?: string | null; results_url?: string | null
}

export function klaviyoProperties(r: SurveyRow): Record<string, unknown> {
  const blockers = (r.q5 ?? []).map(k => labelIn(Q5_OPTS, k)!)
  const p: Record<string, unknown> = {
    quiz_survey_completed: true,
    quiz_survey_completed_at: new Date().toISOString(),
    quiz_survey_reason: labelIn(Q1_OPTS, r.q1),
    quiz_survey_brand_perception: labelIn(Q_BRAND_OPTS, r.q_brand),
    quiz_survey_finished_quiz: r.q2_rating === 1,
    quiz_survey_blockers_ranked: blockers,
    quiz_survey_top_blocker: blockers[0],
    quiz_survey_would_buy: labelIn(Q6_OPTS, r.q6),
  }
  if (r.quiz_result) p.quiz_survey_quiz_result = r.quiz_result
  if (r.q1_other) p.quiz_survey_reason_other = r.q1_other
  if (r.q2_text) p.quiz_survey_quit_reason = r.q2_text
  if (r.q3_rating) p.quiz_survey_match = r.q3_rating
  if (r.q3_why_other) p.quiz_survey_match_why = r.q3_why_other
  if (r.q4) p.quiz_survey_after_results = labelIn(Q4_OPTS, r.q4)
  if (r.q4_other) p.quiz_survey_after_results_other = r.q4_other
  if (r.q5_other) p.quiz_survey_blocker_other = r.q5_other
  if (r.q5_country) p.quiz_survey_country = r.q5_country
  if (r.q7) p.quiz_survey_change_one_thing = r.q7
  if (r.q8?.length) p.quiz_survey_buy_channels = r.q8.map(k => labelIn(Q8_OPTS, k))
  if (r.discount_code) p.quiz_survey_code = r.discount_code
  if (r.invite_id) p.quiz_survey_invite_id = r.invite_id
  return p
}

// The Klaviyo metric that triggers the code email flow. Override with KLAVIYO_SURVEY_EVENT if the flow listens to another name.
const SURVEY_EVENT_NAME = process.env.KLAVIYO_SURVEY_EVENT || 'Quiz Survey Completed'

// Klaviyo explains a rejection in the response body, so keep the start of it in the error that gets stored.
async function klaviyoFail(what: string, res: Response): Promise<Error> {
  const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
  return new Error(`${what} ${res.status}${body ? `: ${body}` : ''}`)
}

// Throws on failure so the caller can record it and the sync button can retry.
export async function pushToKlaviyo(r: SurveyRow): Promise<void> {
  const key = process.env.KLAVIYO_API_KEY
  if (!key) throw new Error('KLAVIYO_API_KEY is not set')
  if (!r.email && !r.klaviyo_kx) throw new Error('No email or _kx token on this response')
  const headers = { Authorization: `Klaviyo-API-Key ${key}`, revision: '2024-10-15', 'Content-Type': 'application/json' }
  const properties = klaviyoProperties(r)

  // Profile properties need an email. With only a _kx token the event still attaches to the right profile.
  if (r.email) {
    const profile = await fetch('https://a.klaviyo.com/api/profile-import/', {
      method: 'POST', headers,
      body: JSON.stringify({ data: { type: 'profile', attributes: { email: r.email, properties } } }),
    })
    if (!profile.ok) throw await klaviyoFail('Klaviyo profile update', profile)
  }

  const event = await fetch('https://a.klaviyo.com/api/events/', {
    method: 'POST', headers,
    body: JSON.stringify({
      data: {
        type: 'event',
        attributes: {
          unique_id: `quizsurvey-${r.respondent_id}`,
          time: new Date().toISOString(),
          // invite_id and session_id use the same names as the Quiz Answers event, so the resume link
          // https://waer.co/pages/invite?id={{ event.invite_id }}&token={{ event.session_id }}#/result works in a flow on this event.
          // session_id is the link token, so it goes on the event only, never on the profile.
          properties: { ...properties, discount_code: r.discount_code, results_url: r.results_url ?? undefined, invite_id: r.invite_id ?? undefined, session_id: r.journey_session_id ?? undefined },
          metric: { data: { type: 'metric', attributes: { name: SURVEY_EVENT_NAME } } },
          profile: { data: { type: 'profile', attributes: r.email ? { email: r.email } : { _kx: r.klaviyo_kx } } },
        },
      },
    }),
  })
  if (!event.ok) throw await klaviyoFail('Klaviyo event', event)
}
