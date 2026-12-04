import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { AiMentorScreen } from '@/modules/english/ai-mentor-v2'

export const metadata = { title: 'AI Mentor v2 | LangTracker' }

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
