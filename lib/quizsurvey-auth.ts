import { createHash, timingSafeEqual } from 'node:crypto'

export const ADMIN_COOKIE = 'quizsurvey_admin'

// The cookie holds a hash of the password, never the password itself, and is httpOnly.
const token = (password: string) => createHash('sha256').update(`quizsurvey-admin:${password}`).digest('hex')

export function checkPassword(given: string): boolean {
  const real = process.env.QUIZ_ADMIN_PASSWORD
  if (!real || !given) return false
  const a = Buffer.from(token(given)), b = Buffer.from(token(real))
  return a.length === b.length && timingSafeEqual(a, b)
}

export const adminToken = () => (process.env.QUIZ_ADMIN_PASSWORD ? token(process.env.QUIZ_ADMIN_PASSWORD) : null)

export function isAdminCookie(value: string | undefined): boolean {
  const t = adminToken()
  if (!t || !value) return false
  const a = Buffer.from(value), b = Buffer.from(t)
  return a.length === b.length && timingSafeEqual(a, b)
}
