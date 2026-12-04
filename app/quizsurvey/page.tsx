'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'

// ─── QUESTION DATA ────────────────────────────────────────────────────────────
interface Opt { k: string; label: string; hasText?: boolean; fixed?: boolean }

const Q1_OPTS: Opt[] = [
  { k: 'find_me',   label: 'Find a fragrance for me' },
  { k: 'gift',      label: 'Looking for a gift' },
  { k: 'curious',   label: 'Just curious' },
  { k: 'compare',   label: 'Compare with what I wear now' },
  { k: 'instagram', label: 'Saw it on Instagram' },
  { k: 'tiktok',    label: 'Saw it on TikTok' },
  { k: 'discount',  label: 'Wanted the discount' },
  { k: 'other',     label: 'Other', hasText: true, fixed: true },
]

const Q_BRAND_OPTS: Opt[] = [
  { k: 'vial_rotate',  label: 'Fine fragrance in a travel vial you can refill and rotate' },
  { k: 'quiz_only',    label: 'A fragrance quiz to recommend scents' },
  { k: 'samples',      label: 'Fragrance samples to try before buying full size' },
  { k: 'subscription', label: 'A fragrance subscription service' },
  { k: 'not_sure',     label: 'Not sure', fixed: true },
]

const Q4_OPTS: Opt[] = [
  { k: 'left',        label: 'Left straight away' },
  { k: 'browsed',     label: 'Browsed the site' },
  { k: 'saved',       label: 'Saved it for later' },
  { k: 'compared',    label: 'Compared other brands' },
  { k: 'shared',      label: 'Shared with someone' },
  { k: 'bought_else', label: 'Bought elsewhere' },
  { k: 'other',       label: 'Other', hasText: true, fixed: true },
]

const Q5_OPTS: Opt[] = [
  { k: 'smell',    label: 'Cannot smell it first' },
  { k: 'price',    label: 'Price' },
  { k: 'vial',     label: 'Unsure about the vial format' },
  { k: 'brand',    label: 'Do not know the brand yet' },
  { k: 'results',  label: 'Did not trust the results' },
  { k: 'ready',    label: 'Not ready to buy' },
  { k: 'delivery', label: 'Delivery cost' },
  { k: 'forgot',   label: 'Forgot' },
  { k: 'other',    label: 'Other', hasText: true, fixed: true },
]

const Q6_OPTS: Opt[] = [
  { k: 'sample',    label: 'Free sample' },
  { k: 'price',     label: 'Lower entry price' },
  { k: 'guarantee', label: 'Money-back guarantee' },
  { k: 'reviews',   label: 'Reviews' },
  { k: 'detail',    label: 'More detail on my results' },
  { k: 'advice',    label: 'Advice from a real person' },
  { k: 'nothing',   label: 'Nothing would have', fixed: true },
]

const Q8_OPTS: Opt[] = [
  { k: 'sephora',     label: 'Sephora' },
  { k: 'boots',       label: 'Boots' },
  { k: 'brand_sites', label: 'Brand websites' },
  { k: 'tiktok_shop', label: 'TikTok Shop' },
  { k: 'amazon',      label: 'Amazon' },
  { k: 'dept_stores', label: 'Department stores' },
  { k: 'other',       label: 'Other', hasText: true, fixed: true },
]

// ─── UTILS ───────────────────────────────────────────────────────────────────
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function randomize(opts: Opt[]): Opt[] {
  return [...shuffle(opts.filter(o => !o.fixed)), ...opts.filter(o => o.fixed)]
}
function genId() {
  return 'qr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10)
}
function getDevice() {
  const ua = navigator.userAgent
  if (/Mobi|Android/i.test(ua)) return 'mobile'
  if (/iPad|Tablet/i.test(ua)) return 'tablet'
  return 'desktop'
}

// ─── TYPES ───────────────────────────────────────────────────────────────────
type Screen =
  | 'intro' | 'q1' | 'q_brand' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6' | 'q7' | 'q8'
  | 'submitting' | 'thanks' | 'done'

interface Answers {
  q1?: string
  q1_other?: string
  q_brand?: string
  q2_rating?: number    // 1 = completed quiz, 0 = did not complete
  q2_text?: string      // why they did not complete (if q2_rating = 0)
  q3_rating?: number
  q3_why_other?: string // open text: why they gave that score
  q4?: string
  q4_other?: string
  q5?: string[]         // ranked list: index 0 = biggest barrier
  q5_other?: string
  q5_order?: string[]
  q6?: string
  q7?: string
  q8?: string[]
  q8_other?: string
  q8_order?: string[]
}

interface Orders { q1: Opt[]; q_brand: Opt[]; q4: Opt[]; q5: Opt[]; q6: Opt[]; q8: Opt[] }

const PROGRESS: Record<Screen, number> = {
  intro: 0, q1: 10, q_brand: 20, q2: 30, q3: 40, q4: 50,
  q5: 60, q6: 70, q7: 80, q8: 90, submitting: 97, thanks: 100, done: 100,
}

const STEP_NUM: Partial<Record<Screen, number>> = {
  q1: 1, q_brand: 2, q2: 3, q3: 4, q4: 5, q5: 6, q6: 7, q7: 8, q8: 9,
}
const TOTAL_QUESTIONS = 9

// ─── PARTIAL SAVE ─────────────────────────────────────────────────────────────
async function partialSave(payload: Record<string, unknown>) {
  try {
    await fetch('/api/quizsurvey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch { /* non-fatal */ }
}

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────
export default function QuizSurvey() {
  const [screen, setScreen]             = useState<Screen>('intro')
  const [answers, setAnswers]           = useState<Answers>({})
  const [orders, setOrders]             = useState<Orders | null>(null)
  const [discountCode, setDiscountCode] = useState<string | null>(null)
  const [submitError, setSubmitError]   = useState(false)
  const [copied, setCopied]             = useState(false)
  const historyRef      = useRef<Screen[]>([])
  const respondentRef   = useRef('')
  const startedAtRef    = useRef(0)
  const kxRef           = useRef('')   // Klaviyo _kx token from email link
  const quizResultRef   = useRef('')
  const returnUrlRef    = useRef('')   // results panel URL to send them back to

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    kxRef.current         = params.get('_kx') || ''
    quizResultRef.current = params.get('result') || ''
    returnUrlRef.current  = params.get('return_url') || ''

    try {
      let id = localStorage.getItem('waer_quiz_survey_rid')
      if (!id) { id = genId(); localStorage.setItem('waer_quiz_survey_rid', id) }
      respondentRef.current = id
      if (localStorage.getItem('waer_quiz_survey_done') === 'submitted') setScreen('done')
    } catch {
      respondentRef.current = genId()
    }

    setOrders({
      q1:      randomize(Q1_OPTS),
      q_brand: randomize(Q_BRAND_OPTS),
      q4:      randomize(Q4_OPTS),
      q5:      randomize(Q5_OPTS),
      q6:      randomize(Q6_OPTS),
      q8:      randomize(Q8_OPTS),
    })
  }, [])

  function basePayload(partial: boolean, to: Screen, merged: Answers) {
    return {
      respondent_id: respondentRef.current,
      klaviyo_kx:    kxRef.current || undefined,
      quiz_result:   quizResultRef.current || undefined,
      return_url:    returnUrlRef.current || undefined,
      started_at:    new Date(startedAtRef.current || Date.now()).toISOString(),
      device:        getDevice(),
      completed:     !partial,
      current_screen: to,
      ...(!partial ? {
        completed_at: new Date().toISOString(),
        time_taken_s: Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000),
      } : {}),
      q5_order: orders?.q5.map(o => o.k),
      q8_order: orders?.q8.map(o => o.k),
      ...merged,
    }
  }

  function goBack() {
    const prev = historyRef.current.pop()
    if (prev) { setScreen(prev); window.scrollTo(0, 0) }
  }

  function go(to: Screen, updatedAnswers: Answers, partial = true) {
    historyRef.current.push(screen)
    setAnswers(updatedAnswers)
    setScreen(to)
    window.scrollTo(0, 0)
    if (partial) partialSave(basePayload(true, to, updatedAnswers))
  }

  async function submit(finalAnswers: Answers) {
    historyRef.current.push(screen)
    setAnswers(finalAnswers)
    setScreen('submitting')
    window.scrollTo(0, 0)
    try {
      const res = await fetch('/api/quizsurvey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(basePayload(false, 'thanks', finalAnswers)),
      })
      const data = await res.json().catch(() => ({}))
      setDiscountCode(data.code || 'QUIZTHANKYOU10')
      try { localStorage.setItem('waer_quiz_survey_done', 'submitted') } catch {}
      setScreen('thanks')
      window.scrollTo(0, 0)
    } catch {
      setDiscountCode('QUIZTHANKYOU10')
      setScreen('thanks')
      window.scrollTo(0, 0)
    }
  }

  if (!orders) return <div style={{ minHeight:'100vh', background:'var(--color-bg)' }} />

  const stepNum = STEP_NUM[screen]
  const questionsLeft = stepNum !== undefined ? TOTAL_QUESTIONS - stepNum : null

  return (
    <>
      <style>{`
        .quiz-img-panel { display: none; }
        @media (min-width: 768px) { .quiz-img-panel { display: block; } }
      `}</style>
      <div style={{ minHeight:'100vh', display:'flex', background:'var(--color-bg)', color:'var(--color-text)' }}>
        <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', justifyContent: screen === 'thanks' || screen === 'done' || screen === 'submitting' || screen === 'intro' ? 'center' : 'flex-start' }}>
          {screen !== 'intro' && screen !== 'thanks' && screen !== 'done' && screen !== 'submitting' && (
            <div style={{ height:2, background:'rgba(0,0,0,0.08)', position:'sticky', top:0, zIndex:20 }}>
              <div style={{ height:'100%', background:'var(--accent)', width:`${PROGRESS[screen]}%`, transition:'width 0.35s ease' }} />
            </div>
          )}
          <div style={{ maxWidth:540, width:'100%', padding:'0 clamp(20px,5vw,56px)' }}>
            {screen !== 'intro' && screen !== 'thanks' && screen !== 'done' && screen !== 'submitting' && (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'20px 0 0' }}>
                <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                  {historyRef.current.length > 0 && (
                    <button onClick={goBack} style={{ background:'none', border:'none', padding:0, cursor:'pointer', color:'var(--color-text-40)', display:'flex', alignItems:'center', gap:6, fontFamily:'var(--font-display)', fontSize:11, letterSpacing:'0.08em', textTransform:'uppercase' }}>
                      <svg width="14" height="10" viewBox="0 0 14 10" fill="none"><path d="M5 1L1 5L5 9M1 5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      Back
                    </button>
                  )}
                  <Image src="/assets/WAER_Wordmark_Black.png" alt="WAER" width={80} height={28} style={{ objectFit:'contain', height:28, width:'auto' }} />
                </div>
                <span style={{ fontFamily:'var(--font-display)', fontSize:11, letterSpacing:'0.1em', textTransform:'uppercase', color:'var(--color-text-40)' }}>
                  {questionsLeft !== null && questionsLeft > 0
                    ? `${questionsLeft} left`
                    : questionsLeft === 0 ? 'Last question' : ''}
                </span>
              </div>
            )}

            {screen === 'intro'      && <IntroScreen onStart={() => { startedAtRef.current = Date.now(); setScreen('q1') }} />}
            {screen === 'done'       && <AlreadyDone />}
            {screen === 'submitting' && <SubmittingScreen />}
            {screen === 'thanks'     && <ThanksScreen code={discountCode} returnUrl={returnUrlRef.current} error={submitError} copied={copied} onCopy={() => { if (discountCode) { navigator.clipboard.writeText(discountCode).catch(() => {}); setCopied(true) } }} />}

            {screen === 'q1'      && <Q1Screen      answers={answers} opts={orders.q1}      onNext={a => go('q_brand', a)} />}
            {screen === 'q_brand' && <QBrandScreen  answers={answers} opts={orders.q_brand} onNext={a => go('q2', a)} />}
            {screen === 'q2'      && <Q2Screen      answers={answers}                        onNext={a => go('q3', a)} />}
            {screen === 'q3'      && <Q3Screen      answers={answers}                        onNext={a => go('q4', a)} />}
            {screen === 'q4'      && <Q4Screen      answers={answers} opts={orders.q4}      onNext={a => go('q5', a)} />}
            {screen === 'q5'      && <Q5Screen      answers={answers} opts={orders.q5}      onNext={a => go('q6', a)} />}
            {screen === 'q6'      && <Q6Screen      answers={answers} opts={orders.q6}      onNext={a => go('q7', a)} />}
            {screen === 'q7'      && <Q7Screen      answers={answers}                        onNext={a => go('q8', a)} onSkip={() => go('q8', answers)} />}
            {screen === 'q8'      && <Q8Screen      answers={answers} opts={orders.q8}      onSubmit={a => submit(a)} onSkip={() => submit(answers)} />}
          </div>
        </div>

        <div className="quiz-img-panel" style={{ width:'42%', flexShrink:0, position:'sticky', top:0, height:'100vh', overflow:'hidden' }}>
          <Image
            src="/assets/Vanilla Hour in the WAER Box.png"
            alt=""
            fill
            style={{ objectFit:'cover', objectPosition:'center' }}
            priority
          />
        </div>
      </div>
    </>
  )
}

// ─── SCREEN COMPONENTS ───────────────────────────────────────────────────────

function IntroScreen({ onStart }: { onStart: () => void }) {
  return (
    <div style={{ paddingTop:48, paddingBottom:64 }}>
      <Image src="/assets/WAER_Wordmark_Black.png" alt="WAER" width={100} height={32} style={{ objectFit:'contain', height:32, width:'auto', marginBottom:48 }} />
      <h1 style={s.heading}>Tell us what happened.</h1>
      <p style={{ ...s.body, maxWidth:420, marginBottom:40 }}>
        You took the WAER fragrance quiz but did not buy. We want to know why. 9 quick questions, about 2 minutes. As a thank you, you will get a £10 code at the end.
      </p>
      <button style={s.btnPrimary} onClick={onStart}>Start</button>
    </div>
  )
}

function AlreadyDone() {
  return (
    <div style={{ paddingTop:48, paddingBottom:64 }}>
      <Image src="/assets/WAER_Wordmark_Black.png" alt="WAER" width={100} height={32} style={{ objectFit:'contain', height:32, width:'auto', marginBottom:48 }} />
      <h1 style={s.heading}>Already done!</h1>
      <p style={{ ...s.body, maxWidth:400 }}>It looks like you have already completed this survey from this device. Thank you for taking the time.</p>
    </div>
  )
}

function SubmittingScreen() {
  return (
    <div style={{ paddingTop:96, paddingBottom:80, display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center' }}>
      <div style={{ width:40, height:40, border:'2px solid rgba(0,0,0,0.12)', borderTopColor:'var(--accent)', borderRadius:'50%', animation:'spin 0.8s linear infinite', marginBottom:24 }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p style={s.body}>Saving your answers...</p>
    </div>
  )
}

function ThanksScreen({ code, returnUrl, copied, onCopy }: { code: string | null; returnUrl?: string; error: boolean; copied: boolean; onCopy: () => void }) {
  return (
    <div style={{ paddingTop:72, paddingBottom:80, display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center' }}>
      <div style={{ width:52, height:52, border:'2px solid var(--accent)', borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--accent)', marginBottom:28 }}>
        <svg width="22" height="16" viewBox="0 0 22 16" fill="none"><path d="M2 8L8 14L20 2" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </div>
      <h2 style={{ ...s.heading, marginBottom:8 }}>Thank you.</h2>
      <p style={{ ...s.body, marginBottom:28, maxWidth:380 }}>
        Your answers will help us make the quiz better. Here is your £10 off code, redeemable at waer.co with no minimum spend.
      </p>
      {code && (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:16, padding:'18px 20px', border:'1px solid rgba(0,0,0,0.15)', borderRadius:4, background:'rgba(0,0,0,0.04)', width:'100%', maxWidth:380, marginBottom:28 }}>
          <span style={{ fontFamily:'var(--font-display)', fontSize:20, fontWeight:700, letterSpacing:'0.18em', textTransform:'uppercase' }}>{code}</span>
          <button style={s.btnCopy} onClick={onCopy}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      )}
      <a
        href={returnUrl || 'https://waer.co'}
        target="_blank"
        rel="noreferrer"
        style={{ ...s.btnPrimary, display:'inline-block', textDecoration:'none', marginBottom:32 }}
      >
        {returnUrl ? 'Back to your results' : 'Shop at waer.co'}
      </a>
      {returnUrl && (
        <a href="https://waer.co" target="_blank" rel="noreferrer" style={{ ...s.body, fontSize:13, color:'var(--color-text-40)', marginBottom:16 }}>
          Or shop at waer.co
        </a>
      )}
      <p style={{ ...s.body, maxWidth:340, fontSize:13 }}>
        {returnUrl
          ? 'Apply your code at checkout when you find your fragrance.'
          : 'Your quiz results are in the email we sent you. Head back there to see your recommended fragrances and apply your code.'}
      </p>
    </div>
  )
}

// ─── QUESTION SCREENS ────────────────────────────────────────────────────────

function Q1Screen({ answers, opts, onNext }: { answers: Answers; opts: Opt[]; onNext: (a: Answers) => void }) {
  const [sel, setSel]     = useState(answers.q1 || '')
  const [other, setOther] = useState(answers.q1_other || '')
  const selectedOpt = opts.find(o => o.k === sel)

  function handleSelect(k: string) {
    setSel(k)
    const opt = opts.find(o => o.k === k)
    if (!opt?.hasText) setTimeout(() => onNext({ ...answers, q1: k }), 150)
  }

  return (
    <QWrap section="The quiz" heading="What was your main reason for taking the quiz?" sub="Pick one.">
      <SingleSelect opts={opts} selected={sel} otherVal={other} onSelect={handleSelect} onOther={setOther} />
      {selectedOpt?.hasText && (
        <NavRow onNext={() => onNext({ ...answers, q1: sel, q1_other: other || undefined })} />
      )}
    </QWrap>
  )
}

function QBrandScreen({ answers, opts, onNext }: { answers: Answers; opts: Opt[]; onNext: (a: Answers) => void }) {
  const [sel, setSel] = useState(answers.q_brand || '')

  function handleSelect(k: string) {
    setSel(k)
    setTimeout(() => onNext({ ...answers, q_brand: k }), 150)
  }

  return (
    <QWrap section="The brand" heading="Which of these best describes what you think WAER offers?" sub="Pick one.">
      <SingleSelect opts={opts} selected={sel} onSelect={handleSelect} />
    </QWrap>
  )
}

function Q2Screen({ answers, onNext }: { answers: Answers; onNext: (a: Answers) => void }) {
  const [sel, setSel] = useState<number | undefined>(answers.q2_rating)
  const [why, setWhy] = useState(answers.q2_text || '')

  function handleSelect(v: number) {
    setSel(v)
    if (v === 1) setTimeout(() => onNext({ ...answers, q2_rating: 1 }), 150)
  }

  return (
    <QWrap section="The quiz" heading="Did you complete the quiz?">
      <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:24 }}>
        {[{ v: 1, label: 'Yes, I finished it' }, { v: 0, label: 'No, I stopped early' }].map(opt => (
          <button
            key={opt.v}
            style={{ ...s.optBtn, ...(sel === opt.v ? s.optBtnSel : {}) }}
            onClick={() => handleSelect(opt.v)}
          >
            <span style={{ ...s.dot, ...(sel === opt.v ? s.dotSel : {}) }}>
              {sel === opt.v && <span style={{ width:6, height:6, borderRadius:'50%', background:'white' }} />}
            </span>
            {opt.label}
          </button>
        ))}
      </div>
      {sel === 0 && (
        <>
          <p style={{ ...s.body, marginBottom:8 }}>What stopped you? (Optional)</p>
          <textarea
            style={{ ...s.textarea, minHeight:80 }}
            placeholder="Leave blank to skip..."
            value={why}
            onChange={e => setWhy(e.target.value)}
          />
          <NavRow onNext={() => onNext({ ...answers, q2_rating: 0, q2_text: why || undefined })} />
        </>
      )}
    </QWrap>
  )
}

function Q3Screen({ answers, onNext }: { answers: Answers; onNext: (a: Answers) => void }) {
  const [rating, setRating] = useState<number | undefined>(answers.q3_rating)
  const [text, setText]     = useState(answers.q3_why_other || '')
  return (
    <QWrap section="Your results" heading="How well did your results match what you expected?" sub="1 = not at all, 5 = exactly right.">
      <ScaleRating value={rating} onChange={setRating} labels={['Not at all', 'Not very well', 'Ok', 'Pretty well', 'Exactly right']} />
      {rating !== undefined && (
        <>
          <p style={{ ...s.body, marginBottom:8 }}>What made you give that score? (Optional)</p>
          <textarea
            style={{ ...s.textarea, minHeight:80 }}
            placeholder="Leave blank to skip..."
            value={text}
            onChange={e => setText(e.target.value)}
          />
        </>
      )}
      <NavRow onNext={() => rating !== undefined ? onNext({ ...answers, q3_rating: rating, q3_why_other: text || undefined }) : undefined} disabled={rating === undefined} />
    </QWrap>
  )
}

function Q4Screen({ answers, opts, onNext }: { answers: Answers; opts: Opt[]; onNext: (a: Answers) => void }) {
  const [sel, setSel]     = useState(answers.q4 || '')
  const [other, setOther] = useState(answers.q4_other || '')
  const selectedOpt = opts.find(o => o.k === sel)

  function handleSelect(k: string) {
    setSel(k)
    const opt = opts.find(o => o.k === k)
    if (!opt?.hasText) setTimeout(() => onNext({ ...answers, q4: k }), 150)
  }

  return (
    <QWrap section="Your results" heading="What did you do after seeing your results?" sub="Pick one.">
      <SingleSelect opts={opts} selected={sel} otherVal={other} onSelect={handleSelect} onOther={setOther} />
      {selectedOpt?.hasText && (
        <NavRow onNext={() => onNext({ ...answers, q4: sel, q4_other: other || undefined })} />
      )}
    </QWrap>
  )
}

function Q5Screen({ answers, opts, onNext }: { answers: Answers; opts: Opt[]; onNext: (a: Answers) => void }) {
  const [ranked, setRanked] = useState<string[]>(answers.q5 || [])
  const [other, setOther]   = useState(answers.q5_other || '')

  function handleTap(k: string) {
    if (ranked.includes(k)) setRanked(ranked.filter(x => x !== k))
    else setRanked([...ranked, k])
  }

  return (
    <QWrap section="Not bought yet" heading="What stopped you buying?" sub="Tap in order of biggest barrier first. Select all that apply.">
      <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:12 }}>
        {opts.map(opt => {
          const rankIdx = ranked.indexOf(opt.k)
          const isRanked = rankIdx !== -1
          return (
            <div key={opt.k}>
              <button
                style={{ ...s.optBtn, ...(isRanked ? s.optBtnSel : {}) }}
                onClick={() => handleTap(opt.k)}
              >
                <span style={{ ...s.dot, borderRadius:3, ...(isRanked ? s.dotSel : {}), fontSize:11, fontFamily:'var(--font-display)', fontWeight:700 }}>
                  {isRanked ? rankIdx + 1 : ''}
                </span>
                {opt.label}
              </button>
              {opt.hasText && isRanked && (
                <input style={{ ...s.input, marginTop:6 }} type="text" placeholder="Please specify..." value={other} onChange={e => setOther(e.target.value)} onClick={e => e.stopPropagation()} />
              )}
            </div>
          )
        })}
      </div>
      {ranked.length > 0 && (
        <p style={{ ...s.body, fontSize:12, marginBottom:20 }}>Tap a selected item to remove it.</p>
      )}
      <NavRow onNext={() => ranked.length ? onNext({ ...answers, q5: ranked, q5_other: other || undefined, q5_order: opts.map(o => o.k) }) : undefined} disabled={!ranked.length} />
    </QWrap>
  )
}

function Q6Screen({ answers, opts, onNext }: { answers: Answers; opts: Opt[]; onNext: (a: Answers) => void }) {
  const [sel, setSel] = useState(answers.q6 || '')

  function handleSelect(k: string) {
    setSel(k)
    setTimeout(() => onNext({ ...answers, q6: k }), 150)
  }

  return (
    <QWrap section="Not bought yet" heading="What would most have made you buy?" sub="Pick one.">
      <SingleSelect opts={opts} selected={sel} onSelect={handleSelect} />
    </QWrap>
  )
}

function Q7Screen({ answers, onNext, onSkip }: { answers: Answers; onNext: (a: Answers) => void; onSkip: () => void }) {
  const [val, setVal] = useState(answers.q7 || '')
  return (
    <QWrap section="Almost done" heading="If you could change one thing about the quiz or results, what would it be?" sub="Leave blank to skip.">
      <textarea style={s.textarea} placeholder="Anything at all..." value={val} onChange={e => setVal(e.target.value)} />
      <NavRow onNext={() => onNext({ ...answers, q7: val || undefined })} onSkip={onSkip} />
    </QWrap>
  )
}

function Q8Screen({ answers, opts, onSubmit, onSkip }: { answers: Answers; opts: Opt[]; onSubmit: (a: Answers) => void; onSkip: () => void }) {
  const [sel, setSel]     = useState<string[]>(answers.q8 || [])
  const [other, setOther] = useState(answers.q8_other || '')
  function toggle(k: string) {
    if (sel.includes(k)) setSel(sel.filter(x => x !== k))
    else setSel([...sel, k])
  }
  return (
    <QWrap section="Almost done" heading="Where do you usually buy fragrance?" sub="Tick all that apply. Leave blank to skip.">
      <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:28 }}>
        {opts.map(opt => {
          const active = sel.includes(opt.k)
          return (
            <div key={opt.k}>
              <button
                style={{ ...s.optBtn, ...(active ? s.optBtnSel : {}) }}
                onClick={() => toggle(opt.k)}
              >
                <span style={{ ...s.dot, borderRadius:3, ...(active ? s.dotSel : {}) }}>
                  {active && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
                </span>
                {opt.label}
              </button>
              {opt.hasText && active && (
                <input style={{ ...s.input, marginTop:6 }} type="text" placeholder="Please specify..." value={other} onChange={e => setOther(e.target.value)} onClick={e => e.stopPropagation()} />
              )}
            </div>
          )
        })}
      </div>
      <NavRow nextLabel="Submit" onNext={() => onSubmit({ ...answers, q8: sel.length ? sel : undefined, q8_other: other || undefined, q8_order: opts.map(o => o.k) })} onSkip={onSkip} />
    </QWrap>
  )
}

// ─── SHARED UI ────────────────────────────────────────────────────────────────

function QWrap({ section, heading, sub, children }: { section: string; heading: string; sub?: string; children: React.ReactNode }) {
  return (
    <div style={{ paddingTop:32, paddingBottom:'max(80px, calc(env(safe-area-inset-bottom, 0px) + 72px))' }}>
      <div style={{ fontFamily:'var(--font-display)', fontSize:11, fontWeight:500, letterSpacing:'0.14em', textTransform:'uppercase', color:'var(--accent)', marginBottom:10 }}>{section}</div>
      <h2 style={s.heading}>{heading}</h2>
      {sub && <p style={{ ...s.body, marginBottom:28 }}>{sub}</p>}
      {children}
    </div>
  )
}

function ScaleRating({ value, onChange, labels }: { value: number | undefined; onChange: (v: number) => void; labels: string[] }) {
  return (
    <div style={{ marginBottom:28 }}>
      <div style={{ display:'flex', gap:8, marginBottom:8 }}>
        {[1,2,3,4,5].map(n => (
          <button
            key={n}
            onClick={() => onChange(n)}
            style={{
              width:48, height:48,
              border: `1.5px solid ${value === n ? 'var(--color-text)' : 'rgba(0,0,0,0.18)'}`,
              borderRadius:4,
              background: value === n ? 'var(--color-text)' : 'transparent',
              color: value === n ? 'var(--color-bg)' : 'var(--color-text)',
              fontFamily:'var(--font-display)',
              fontSize:16, fontWeight:700,
              cursor:'pointer',
              transition:'all 0.1s',
            }}
          >{n}</button>
        ))}
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, color:'var(--color-text-40)', fontFamily:'var(--font-display)', letterSpacing:'0.04em' }}>
        <span>{labels[0]}</span>
        <span>{labels[4]}</span>
      </div>
    </div>
  )
}

function SingleSelect({ opts, selected, otherVal = '', onSelect, onOther }: { opts: Opt[]; selected: string; otherVal?: string; onSelect: (k: string) => void; onOther?: (v: string) => void }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:28 }}>
      {opts.map(opt => (
        <div key={opt.k}>
          <button
            style={{ ...s.optBtn, ...(selected === opt.k ? s.optBtnSel : {}) }}
            onClick={() => onSelect(opt.k)}
          >
            <span style={{ ...s.dot, ...(selected === opt.k ? s.dotSel : {}) }}>
              {selected === opt.k && <span style={{ width:6, height:6, borderRadius:'50%', background:'white' }} />}
            </span>
            {opt.label}
          </button>
          {opt.hasText && selected === opt.k && (
            <input style={{ ...s.input, marginTop:6 }} type="text" placeholder="Please specify..." value={otherVal} onChange={e => onOther?.(e.target.value)} onClick={e => e.stopPropagation()} />
          )}
        </div>
      ))}
    </div>
  )
}

function NavRow({ onNext, onSkip, disabled = false, nextLabel = 'Next' }: { onNext: () => void; onSkip?: () => void; disabled?: boolean; nextLabel?: string }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:16 }}>
      <button style={{ ...s.btnPrimary, opacity: disabled ? 0.35 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }} onClick={onNext} disabled={disabled}>{nextLabel}</button>
      {onSkip && <button style={s.btnSkip} onClick={onSkip}>Skip</button>}
    </div>
  )
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const s = {
  heading: {
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(22px, 5.5vw, 30px)',
    fontWeight: 700,
    letterSpacing: '0.02em',
    textTransform: 'uppercase' as const,
    lineHeight: 1.15,
    marginBottom: 6,
    textWrap: 'balance' as const,
  },
  body: {
    fontSize: 14,
    color: 'var(--color-text-40)',
    lineHeight: 1.6,
  },
  textarea: {
    width: '100%',
    minHeight: 110,
    padding: '14px 16px',
    border: '1px solid rgba(0,0,0,0.18)',
    borderRadius: 4,
    background: 'transparent',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-body)',
    fontSize: 15,
    resize: 'vertical' as const,
    marginBottom: 20,
    outline: 'none',
  },
  input: {
    width: '100%',
    padding: '13px 16px',
    border: '1px solid rgba(0,0,0,0.18)',
    borderRadius: 4,
    background: 'transparent',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-body)',
    fontSize: 15,
    marginBottom: 20,
    outline: 'none',
    boxSizing: 'border-box' as const,
  },
  optBtn: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '14px 16px',
    border: '1px solid rgba(0,0,0,0.14)',
    borderRadius: 4,
    background: 'transparent',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-body)',
    fontSize: 15,
    textAlign: 'left' as const,
    cursor: 'pointer',
    transition: 'border-color 0.1s, background 0.1s',
  },
  optBtnSel: {
    borderColor: 'var(--color-text)',
    background: 'rgba(0,0,0,0.04)',
  },
  dot: {
    flexShrink: 0,
    width: 18,
    height: 18,
    border: '1.5px solid rgba(0,0,0,0.3)',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.1s',
  },
  dotSel: {
    borderColor: 'var(--color-text)',
    background: 'var(--color-text)',
    color: 'white',
  },
  btnPrimary: {
    padding: '14px 28px',
    background: 'var(--color-text)',
    color: 'var(--color-bg)',
    border: 'none',
    borderRadius: 4,
    fontFamily: 'var(--font-display)',
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
  },
  btnSkip: {
    background: 'none',
    border: 'none',
    padding: '14px 0',
    fontFamily: 'var(--font-display)',
    fontSize: 11,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    color: 'var(--color-text-40)',
    cursor: 'pointer',
  },
  btnCopy: {
    flexShrink: 0,
    padding: '8px 16px',
    border: '1px solid rgba(0,0,0,0.2)',
    borderRadius: 4,
    background: 'transparent',
    fontFamily: 'var(--font-display)',
    fontSize: 11,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
    color: 'var(--color-text)',
  },
}
