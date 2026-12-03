import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'WAER — Quick question',
  description: 'You took the WAER fragrance quiz. Tell us what you thought. 8 questions, 2 minutes, £10 thank you code.',
  openGraph: {
    title: 'WAER — Quick question',
    description: 'You took the WAER fragrance quiz. Tell us what you thought. 8 questions, 2 minutes, £10 thank you code.',
    images: [{ url: '/assets/og-image.png' }],
  },
}

export default function QuizSurveyLayout({ children }: { children: React.ReactNode }) {
  return children
}
