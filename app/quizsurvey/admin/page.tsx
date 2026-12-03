import { createClient } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'

const SUPABASE_URL = 'https://uagrnylqcgqzkigvbljd.supabase.co'

type Row = {
  id: number
  email: string | null
  quiz_result: string | null
  completed: boolean
  q1: string | null
  q2_rating: number | null
  q3_rating: number | null
  q3_why: string[] | null
  q4: string | null
  q5: string[] | null
  q6: string | null
  q7: string | null
  q8: string[] | null
  started_at: string
  completed_at: string | null
}

function pct(n: number, total: number) {
  if (!total) return '0%'
  return `${Math.round((n / total) * 100)}%`
}

function countValues(rows: Row[], field: keyof Row): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const row of rows) {
    const val = row[field]
    if (!val) continue
    if (Array.isArray(val)) {
      for (const v of val) {
        counts[v] = (counts[v] || 0) + 1
      }
    } else {
      const s = String(val)
      counts[s] = (counts[s] || 0) + 1
    }
  }
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]))
}

function countByResult(rows: Row[], field: keyof Row): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const row of rows) {
    const result = row.quiz_result || 'unknown'
    const val = row[field]
    if (!val) continue
    if (!out[result]) out[result] = {}
    if (Array.isArray(val)) {
      for (const v of val) {
        out[result][v] = (out[result][v] || 0) + 1
      }
    } else {
      const s = String(val)
      out[result][s] = (out[result][s] || 0) + 1
    }
  }
  return out
}

function BarChart({ counts, total }: { counts: Record<string, number>; total: number }) {
  if (!Object.keys(counts).length) return <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {Object.entries(counts).map(([label, n]) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 180, fontSize: 13, color: '#444', flexShrink: 0 }}>{label}</div>
          <div style={{ flex: 1, background: '#eee', borderRadius: 3, height: 18 }}>
            <div
              style={{
                width: pct(n, total),
                background: '#1a1a1a',
                height: '100%',
                borderRadius: 3,
                minWidth: n ? 4 : 0,
              }}
            />
          </div>
          <div style={{ width: 60, fontSize: 13, color: '#666', textAlign: 'right' }}>
            {n} ({pct(n, total)})
          </div>
        </div>
      ))}
    </div>
  )
}

function CrossTab({ byResult, field }: { byResult: Record<string, Record<string, number>>; field: string }) {
  const results = Object.keys(byResult).sort()
  if (!results.length) return <p style={{ color: '#888', fontSize: 13 }}>No data yet</p>

  const allValues = Array.from(
    new Set(results.flatMap((r) => Object.keys(byResult[r])))
  ).sort()

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 13, minWidth: 400 }}>
        <thead>
          <tr>
            <th style={thStyle}>{field}</th>
            {results.map((r) => (
              <th key={r} style={thStyle}>{r}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {allValues.map((v) => (
            <tr key={v}>
              <td style={tdStyle}>{v}</td>
              {results.map((r) => (
                <td key={r} style={{ ...tdStyle, textAlign: 'center' }}>
                  {byResult[r][v] || 0}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const thStyle: React.CSSProperties = {
  padding: '6px 12px',
  textAlign: 'left',
  borderBottom: '2px solid #ddd',
  fontWeight: 600,
  whiteSpace: 'nowrap',
}
const tdStyle: React.CSSProperties = {
  padding: '5px 12px',
  borderBottom: '1px solid #eee',
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ password?: string }>
}) {
  const params = await searchParams
  const adminPassword = process.env.QUIZ_ADMIN_PASSWORD
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!adminPassword || params.password !== adminPassword) {
    return notFound()
  }

  if (!serviceKey) {
    return (
      <main style={{ padding: 40, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Admin</h1>
        <p style={{ color: 'red' }}>
          SUPABASE_SERVICE_ROLE_KEY is not set. Add it to Vercel environment variables.
        </p>
      </main>
    )
  }

  const supabase = createClient(SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  })

  const { data, error } = await supabase
    .from('quiz_survey_responses')
    .select(
      'id,email,quiz_result,completed,q1,q2_rating,q2_text,q3_rating,q3_why_other,q4,q4_other,q5,q6,q7,q8,started_at,completed_at'
    )
    .order('id', { ascending: false })

  if (error) {
    return (
      <main style={{ padding: 40, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Admin</h1>
        <p style={{ color: 'red' }}>Error: {error.message}</p>
      </main>
    )
  }

  const rows: Row[] = data || []
  const total = rows.length
  const completed = rows.filter((r) => r.completed)
  const completedCount = completed.length

  const q3CrossTab = countByResult(completed, 'q3_rating')
  const q5CrossTab = countByResult(completed, 'q5')

  return (
    <main style={{ padding: '40px 32px', fontFamily: 'system-ui, sans-serif', maxWidth: 860 }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Quiz Survey Admin</h1>
      <p style={{ margin: '0 0 36px', color: '#666', fontSize: 14 }}>
        Results as of {new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' })}
      </p>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Overview</h2>
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <Stat label="Total responses" value={total} />
          <Stat label="Completed" value={completedCount} />
          <Stat label="Completion rate" value={pct(completedCount, total)} />
        </div>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q1 - Where did you hear about WAER?</h2>
        <BarChart counts={countValues(completed, 'q1')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q2 - Did they complete the quiz? (1 = yes, 0 = no)</h2>
        <BarChart counts={countValues(completed, 'q2_rating')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q3 - How well did your result match your taste? (1-5)</h2>
        <BarChart counts={countValues(completed, 'q3_rating')} total={completedCount} />
        <h3 style={{ marginTop: 24, fontSize: 14, fontWeight: 600 }}>By quiz result type</h3>
        <CrossTab byResult={q3CrossTab} field="Rating" />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q4 - What put you off buying?</h2>
        <BarChart counts={countValues(completed, 'q4')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q5 - What stopped you buying? (ranked: index 0 = biggest barrier)</h2>
        <BarChart counts={countValues(completed, 'q5')} total={completedCount} />
        <h3 style={{ marginTop: 24, fontSize: 14, fontWeight: 600 }}>By quiz result type</h3>
        <CrossTab byResult={q5CrossTab} field="Option" />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q6 - How interested are you in fragrance?</h2>
        <BarChart counts={countValues(completed, 'q6')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q7 - What fragrance brands do you currently use?</h2>
        <BarChart counts={countValues(completed, 'q7')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Q8 - Which of these appeals most?</h2>
        <BarChart counts={countValues(completed, 'q8')} total={completedCount} />
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Responses ({total})</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', fontSize: 12, width: '100%' }}>
            <thead>
              <tr>
                {['#', 'Email', 'Quiz result', 'Done', 'Q1', 'Q2', 'Q3', 'Q4', 'Started'].map((h) => (
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.id}</td>
                  <td style={tdStyle}>{r.email || '-'}</td>
                  <td style={tdStyle}>{r.quiz_result || '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{r.completed ? 'Y' : ''}</td>
                  <td style={tdStyle}>{r.q1 || '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{r.q2_rating ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{r.q3_rating ?? '-'}</td>
                  <td style={tdStyle}>{r.q4 || '-'}</td>
                  <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                    {new Date(r.started_at).toLocaleDateString('en-GB')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div style={{ fontSize: 28, fontWeight: 700 }}>{value}</div>
      <div style={{ fontSize: 13, color: '#666' }}>{label}</div>
    </div>
  )
}

const sectionStyle: React.CSSProperties = {
  marginBottom: 40,
  paddingBottom: 40,
  borderBottom: '1px solid #eee',
}

const h2Style: React.CSSProperties = {
  fontSize: 16,
  fontWeight: 600,
  margin: '0 0 16px',
}
