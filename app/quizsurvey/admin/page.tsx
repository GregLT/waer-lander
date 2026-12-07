import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { ADMIN_COOKIE, isAdminCookie } from '@/lib/quizsurvey-auth'
import { getServiceClient } from '@/lib/quizsurvey-server'
import { computeStats, type AudienceRow, type RankRow, type ScaleStat, type StatRow, type Tally } from '@/lib/quizsurvey-stats'
import { AudienceForm, SyncButton } from './Controls'

export const dynamic = 'force-dynamic'

const COLS = 'email,quiz_result,completed,q1,q_brand,q2_rating,q2_text,q3_rating,q3_why_other,q4,q5,q5_country,q6,q7,q8,discount_code,code_redeemed,redeemed_revenue,completed_at,klaviyo_synced'

const pct = (x: number | null) => (x == null ? 'n/a' : `${(x * 100).toFixed(1)}%`)
const gbp = (x: number) => `£${x.toLocaleString('en-GB', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!process.env.QUIZ_ADMIN_PASSWORD) return notFound()
  const params = await searchParams

  if (!isAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value)) {
    return (
      <main style={{ padding: 40, fontFamily: 'system-ui, sans-serif', maxWidth: 360 }}>
        <h1 style={{ fontSize: 20 }}>Quiz survey admin</h1>
        <form method="post" action="/api/quizsurvey/admin/login" style={{ display: 'flex', gap: 8 }}>
          <input type="password" name="password" placeholder="Password" autoFocus style={{ flex: 1, padding: 10, fontSize: 14 }} />
          <button type="submit" style={{ padding: '10px 16px', background: '#1a1a1a', color: '#fff', border: 'none', borderRadius: 4 }}>Enter</button>
        </form>
        {params.error && <p style={{ color: '#b00020', fontSize: 13 }}>Wrong password.</p>}
      </main>
    )
  }

  const svc = getServiceClient()
  if (!svc) {
    return (
      <main style={{ padding: 40, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Admin</h1>
        <p style={{ color: 'red' }}>SUPABASE_SERVICE_ROLE_KEY is not set. Add it to the Vercel environment variables.</p>
      </main>
    )
  }

  const [resp, aud] = await Promise.all([
    svc.from('quiz_survey_responses').select(COLS).order('id', { ascending: false }),
    svc.from('quiz_survey_audience').select('grp,purchased,purchase_total'),
  ])
  if (resp.error) {
    return (
      <main style={{ padding: 40, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Admin</h1>
        <p style={{ color: 'red' }}>Error: {resp.error.message}. If it mentions a missing column, run supabase/migrations/005_quiz_survey_tracking.sql.</p>
      </main>
    )
  }

  const rows = (resp.data ?? []) as unknown as (StatRow & { klaviyo_synced: boolean | null })[]
  const s = computeStats(rows, (aud.data ?? []) as unknown as AudienceRow[])
  const klaviyoPending = rows.filter(r => r.completed && r.email && !r.klaviyo_synced).length

  return (
    <main style={{ padding: '40px 24px 80px', fontFamily: 'system-ui, sans-serif', maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Quiz Survey Admin</h1>
          <p style={{ margin: 0, color: '#666', fontSize: 14 }}>Results as of {new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' })}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <SyncButton />
          <a href="/api/quizsurvey/admin/export" style={{ background: '#fff', color: '#1a1a1a', border: '1px solid #1a1a1a', borderRadius: 4, padding: '8px 16px', fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase', textDecoration: 'none' }}>Export CSV</a>
        </div>
      </div>

      <div style={{ padding: '12px 16px', marginBottom: 28, fontSize: 13, borderRadius: 4, background: s.reachedTarget ? '#e8f7d4' : '#f4f1ec', border: `1px solid ${s.reachedTarget ? '#7ab33a' : '#ddd'}` }}>
        {s.reachedTarget
          ? `Target reached: ${s.n} completed responses. Any single answer is accurate to about ±${s.moe!.toFixed(0)} points, so these results are safe to act on.`
          : `${s.n} of ${s.target} completed responses. At ${s.target} any single answer is accurate to about ±10 points${s.n ? `; right now about ±${s.moe!.toFixed(0)}, so treat it as directional` : ''}.`}
      </div>

      <Section title="Overview">
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <Stat label="Started" value={s.started} />
          <Stat label="Completed" value={s.n} sub={pct(s.completionRate)} />
          <Stat label="Invited" value={s.invited} sub="from audience upload" />
          <Stat label="Response rate" value={pct(s.responseRate)} />
          <Stat label="Unique codes redeemed" value={`${s.codes.redeemed} of ${s.codes.unique}`} sub={pct(s.codes.rate)} />
          <Stat label="Code revenue" value={gbp(s.codes.revenue)} />
        </div>
        {(s.codes.fallback > 0 || klaviyoPending > 0) && (
          <p style={{ fontSize: 12, color: '#8a5a00', marginTop: 16 }}>
            {s.codes.fallback > 0 && `${s.codes.fallback} responses got the shared fallback code, which cannot be tracked per person (Shopify was not configured or failed). `}
            {klaviyoPending > 0 && `${klaviyoPending} completed responses are not in Klaviyo yet. Press Sync to retry.`}
          </p>
        )}
      </Section>

      <Section title="Holdout" note="Purchase rate since being assigned. If invited and control are close, the survey itself is not driving purchases.">
        <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
          <thead><tr>{['Group', 'People', 'Purchased', 'Rate', 'Revenue'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {(['invited', 'control'] as const).map(g => (
              <tr key={g}>
                <td style={{ ...td, textTransform: 'capitalize' }}>{g}</td><td style={td}>{s.holdout[g].n}</td><td style={td}>{s.holdout[g].purchased}</td>
                <td style={td}>{pct(s.holdout[g].rate)}</td><td style={td}>{gbp(s.holdout[g].revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <AudienceForm />
      </Section>

      <Section title="Q1 Main reason for taking the quiz"><Bars rows={s.q1} /></Section>
      <Section title="Q2 What they think WAER offers"><Bars rows={s.qBrand} /></Section>

      <Section title="Q3 Did they finish the quiz?">
        <Bars rows={[
          { k: 'yes', label: 'Saw their results', count: s.q2.finished, pct: s.n ? s.q2.finished / s.n : 0 },
          { k: 'no', label: 'Stopped early', count: s.q2.quit, pct: s.n ? s.q2.quit / s.n : 0 },
        ]} />
        {s.q2.why.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={sub}>Why they stopped, in their words</div>
            {s.q2.why.map((w, i) => <p key={i} style={{ fontSize: 13, margin: '4px 0' }}>{w}</p>)}
          </div>
        )}
      </Section>

      <Section title="Q4 How well results matched expectations" note="Only people who saw their results. The reason behind each score is under In their words.">
        <ScaleBars s={s.q3} />
      </Section>

      <Section title="Q5 What they did after results" note={`Only people who saw their results (${s.q4Base}).`}><Bars rows={s.q4} /></Section>

      <Section title="Q6 What stopped them buying, ranked" note="Everyone ranked the barriers they picked, biggest first.">
        <RankTable rows={s.q5} n={s.n} />
      </Section>

      <Section title="Q7 What would most have made them buy"><Bars rows={s.q6} /></Section>
      <Section title="Q9 Where they usually buy fragrance"><Bars rows={s.q8} /></Section>

      <Section title="Q4 and Q6 by quiz result" note="Small groups swing wildly. Read the base before the bar.">
        {s.byResult.length === 0 && <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>}
        {s.byResult.map(r => (
          <div key={r.result} style={{ borderTop: '1px solid #eee', padding: '16px 0' }}>
            <div style={{ fontSize: 14, marginBottom: 10 }}><strong>{r.result}</strong> <span style={{ color: '#888' }}>n={r.n}, saw results: {r.sawResults}</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
              <div><div style={sub}>Q4 match score</div><ScaleBars s={r.q3} /></div>
              <div><div style={sub}>Q6 what stopped them, ranked</div><RankTable rows={r.q5} n={r.n} /></div>
            </div>
          </div>
        ))}
      </Section>

      <Section title="Where they live (we do not ship there yet)" note="Asked only when someone picks that Q6 answer, and optional.">
        {s.countries.length === 0 && <p style={{ color: '#888', fontSize: 13 }}>Nothing yet</p>}
        {s.countries.map((c, i) => (
          <div key={i} style={{ borderTop: '1px solid #eee', padding: '6px 0', fontSize: 13, display: 'flex', justifyContent: 'space-between' }}><span>{c.label}</span><b>{c.count}</b></div>
        ))}
      </Section>

      <Section title="In their words" note="Q8 change one thing, and why they gave their Q4 score.">
        {s.text.length === 0 && <p style={{ color: '#888', fontSize: 13 }}>Nothing yet</p>}
        {s.text.map((t, i) => (
          <div key={i} style={{ borderTop: '1px solid #eee', padding: '10px 0', fontSize: 13 }}>
            <div style={{ color: '#888', fontSize: 11, marginBottom: 4 }}>{t.at ? new Date(t.at).toLocaleDateString('en-GB') : ''} · {t.quizResult ?? 'unknown result'}</div>
            {t.change && <div>Change: {t.change}</div>}
            {t.whyScore && <div style={{ color: '#666' }}>Why {t.score ?? '?'} out of 5: {t.whyScore}</div>}
          </div>
        ))}
      </Section>
    </main>
  )
}

const th: React.CSSProperties = { padding: '6px 12px', textAlign: 'left', borderBottom: '2px solid #ddd', fontWeight: 600, whiteSpace: 'nowrap' }
const td: React.CSSProperties = { padding: '6px 12px', borderBottom: '1px solid #eee' }
const sub: React.CSSProperties = { fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 36, paddingBottom: 36, borderBottom: '1px solid #eee' }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 4px' }}>{title}</h2>
      {note && <p style={{ fontSize: 12, color: '#888', margin: '0 0 14px' }}>{note}</p>}
      {!note && <div style={{ height: 12 }} />}
      {children}
    </section>
  )
}

function Stat({ label, value, sub: subText }: { label: string; value: string | number; sub?: string }) {
  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700 }}>{value}</div>
      <div style={{ fontSize: 12, color: '#666' }}>{label}</div>
      {subText && <div style={{ fontSize: 11, color: '#999' }}>{subText}</div>}
    </div>
  )
}

function Bars({ rows }: { rows: Tally[] }) {
  if (!rows.length) return <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rows.map(r => (
        <div key={r.k} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 200, fontSize: 13, color: '#444', flexShrink: 0 }}>{r.label}</div>
          <div style={{ flex: 1, background: '#eee', borderRadius: 3, height: 18 }}>
            <div style={{ width: `${Math.round(r.pct * 100)}%`, background: '#1a1a1a', height: '100%', borderRadius: 3, minWidth: r.count ? 4 : 0 }} />
          </div>
          <div style={{ width: 80, fontSize: 13, color: '#666', textAlign: 'right' }}>{r.count} ({Math.round(r.pct * 100)}%)</div>
        </div>
      ))}
    </div>
  )
}

function ScaleBars({ s }: { s: ScaleStat }) {
  if (!s.n) return <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>
  return (
    <>
      <p style={{ fontSize: 13, margin: '0 0 10px' }}>Average {s.mean!.toFixed(2)} out of 5 (base {s.n})</p>
      <Bars rows={s.dist.map(d => ({ k: String(d.v), label: String(d.v), count: d.count, pct: s.n ? d.count / s.n : 0 }))} />
    </>
  )
}

// Main drivers: how often each barrier was ranked first, and its average rank (1 is the biggest barrier).
function RankTable({ rows, n }: { rows: RankRow[]; n: number }) {
  if (!n) return <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', minWidth: 420 }}>
        <thead><tr>{['Barrier', 'Mentioned', 'Ranked first', 'Avg rank'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.k}>
              <td style={td}>{r.label}</td>
              <td style={td}>{r.count} ({Math.round(r.pct * 100)}%)</td>
              <td style={{ ...td, fontWeight: r.first ? 600 : 400 }}>{r.first} ({Math.round(r.firstPct * 100)}%)</td>
              <td style={td}>{r.avgRank == null ? 'n/a' : r.avgRank.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: 11, color: '#999', margin: '8px 0 0' }}>Base {n}. Often mentioned but rarely ranked first means a minor irritant, not a main driver.</p>
    </div>
  )
}
