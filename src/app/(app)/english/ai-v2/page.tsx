import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import dynamic from 'next/dynamic'

export const metadata = { title: 'AI Mentor v2 | LangTracker' }

// SSR desactivado — AiMentorScreen usa AudioContext, Canvas y hooks de browser
const AiMentorScreen = dynamic(
  () => import('@/modules/english/ai-mentor-v2').then(m => m.AiMentorScreen),
  { ssr: false }
)

export default async function AiMentorV2Page() {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/login')

  return <AiMentorScreen />
}
