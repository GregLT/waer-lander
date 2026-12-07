import { NextResponse } from 'next/server'
import { ADMIN_COOKIE, adminToken, checkPassword } from '@/lib/quizsurvey-auth'

// Form post from the admin page. Sets an httpOnly cookie so the password never appears in a URL.
export async function POST(req: Request) {
  const form = await req.formData()
  const ok = checkPassword(String(form.get('password') ?? ''))
  const res = NextResponse.redirect(new URL(ok ? '/quizsurvey/admin' : '/quizsurvey/admin?error=1', req.url), 303)
  if (ok) {
    res.cookies.set(ADMIN_COOKIE, adminToken()!, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 60 * 60 * 24 * 14,
    })
  }
  return res
}
