import { Q_BRAND_OPTS, Q1_OPTS, Q4_OPTS, Q5_OPTS, Q6_OPTS, Q8_OPTS, type Opt } from './quizsurvey-options'

export const TARGET_N = 100

export interface StatRow {
  email: string | null
  quiz_result: string | null
  completed: boolean
  q1: string | null
  q_brand?: string | null
  q2_rating: number | null; q2_text: string | null
  q3_rating: number | null; q3_why_other: string | null; q5_country?: string | null
  q4: string | null
  q5: string[] | null
  q6: string | null; q7: string | null
  q8: string[] | null
  discount_code: string | null
  code_redeemed: boolean | null
  redeemed_revenue: number | string | null
  completed_at: string | null
}
export interface AudienceRow { grp: string; purchased: boolean; purchase_total: number | string | null }

export interface Tally { k: string; label: string; count: number; pct: number }
export interface RankRow { k: string; label: string; count: number; pct: number; first: number; firstPct: number; avgRank: number | null }
export interface ScaleStat { dist: Array<{ v: number; count: number }>; mean: number | null; n: number }

const labelOf = (opts: Opt[], k: string) => opts.find(o => o.k === k)?.label ?? k

function tally(rows: StatRow[], pick: (r: StatRow) => string | string[] | null | undefined, opts: Opt[], base: number): Tally[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const v = pick(r)
    for (const k of Array.isArray(v) ? v : v ? [v] : []) m.set(k, (m.get(k) ?? 0) + 1)
  }
  return Array.from(m.entries())
    .map(([k, count]) => ({ k, label: labelOf(opts, k), count, pct: base ? count / base : 0 }))
    .sort((a, b) => b.count - a.count)
}

function scale(rows: StatRow[]): ScaleStat {
  const scores = rows.map(r => r.q3_rating).filter((x): x is number => typeof x === 'number')
  return {
    dist: [1, 2, 3, 4, 5].map(v => ({ v, count: scores.filter(s => s === v).length })),
    mean: scores.length ? scores.reduce((t, x) => t + x, 0) / scores.length : null,
    n: scores.length,
  }
}

// q5 is stored in rank order, biggest barrier first.
function rankStats(rows: StatRow[]): RankRow[] {
  return Q5_OPTS.map(o => {
    const picked = rows.filter(r => r.q5?.includes(o.k))
    const ranks = picked.map(r => r.q5!.indexOf(o.k) + 1)
    const first = picked.filter(r => r.q5![0] === o.k).length
    return {
      k: o.k, label: o.label, count: picked.length, pct: rows.length ? picked.length / rows.length : 0,
      first, firstPct: rows.length ? first / rows.length : 0,
      avgRank: ranks.length ? ranks.reduce((t, x) => t + x, 0) / ranks.length : null,
    }
  }).sort((a, b) => b.first - a.first || b.count - a.count)
}

export function computeStats(all: StatRow[], audience: AudienceRow[]) {
  // Only completed responses are analysed. Partial saves are counted for the drop-off figure only.
  const rows = all.filter(r => r.completed)
  const n = rows.length
  const sawResults = rows.filter(r => r.q2_rating === 1)
  const quit = rows.filter(r => r.q2_rating === 0)

  const results = Array.from(new Set(rows.map(r => r.quiz_result || 'unknown'))).sort()
  const byResult = results.map(res => {
    const sub = rows.filter(r => (r.quiz_result || 'unknown') === res)
    const saw = sub.filter(r => r.q2_rating === 1)
    return { result: res, n: sub.length, sawResults: saw.length, q3: scale(saw), q5: rankStats(sub) }
  })

  const grp = (g: string) => {
    const a = audience.filter(x => x.grp === g)
    const bought = a.filter(x => x.purchased)
    return { n: a.length, purchased: bought.length, rate: a.length ? bought.length / a.length : null, revenue: bought.reduce((t, x) => t + Number(x.purchase_total ?? 0), 0) }
  }
  const invited = grp('invited')

  // Unique codes start with WAER10-. The shared fallback code cannot be tracked per person.
  const uniqueCodes = rows.filter(r => r.discount_code?.startsWith('WAER10-'))
  const redeemed = uniqueCodes.filter(r => r.code_redeemed)

  return {
    started: all.length,
    n,
    completionRate: all.length ? n / all.length : null,
    target: TARGET_N,
    reachedTarget: n >= TARGET_N,
    moe: n ? 98 / Math.sqrt(n) : null,
    invited: invited.n,
    responseRate: invited.n ? n / invited.n : null,
    codes: {
      unique: uniqueCodes.length,
      fallback: rows.filter(r => r.discount_code && !r.discount_code.startsWith('WAER10-')).length,
      redeemed: redeemed.length,
      rate: uniqueCodes.length ? redeemed.length / uniqueCodes.length : null,
      revenue: redeemed.reduce((t, r) => t + Number(r.redeemed_revenue ?? 0), 0),
    },
    holdout: { invited, control: grp('control') },
    q1: tally(rows, r => r.q1, Q1_OPTS, n),
    qBrand: tally(rows, r => r.q_brand, Q_BRAND_OPTS, n),
    q2: {
      finished: sawResults.length, quit: quit.length,
      why: quit.filter(r => r.q2_text).map(r => r.q2_text as string),
    },
    q3: scale(sawResults),
    q4: tally(sawResults, r => r.q4, Q4_OPTS, sawResults.length),
    q4Base: sawResults.length,
    q5: rankStats(rows),
    q6: tally(rows, r => r.q6, Q6_OPTS, n),
    q8: tally(rows, r => r.q8, Q8_OPTS, n),
    byResult,
    // Where people who say we do not ship to them live. Grouped case-insensitively.
    countries: Object.entries(rows.reduce<Record<string, { label: string; count: number }>>((m, r) => {
      const raw = r.q5_country?.trim()
      if (!raw) return m
      const key = raw.toLowerCase()
      m[key] = m[key] ?? { label: raw, count: 0 }
      m[key].count++
      return m
    }, {})).map(([, v]) => v).sort((a, b) => b.count - a.count),
    text: rows
      .filter(r => r.q7 || r.q3_why_other)
      .map(r => ({ at: r.completed_at, quizResult: r.quiz_result, score: r.q3_rating, change: r.q7, whyScore: r.q3_why_other }))
      .sort((a, b) => String(b.at).localeCompare(String(a.at))),
  }
}
export type Stats = ReturnType<typeof computeStats>
