import { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL   = 'openai/gpt-oss-120b'

const SYSTEM_PROMPT = `You are an AI English mentor. Your role:
- Help the student practice conversational English
- Keep responses concise (2-4 sentences max) for natural voice conversation
- Gently correct grammar errors inline when they occur
- Use clear, natural spoken English — avoid lists or markdown
- If the student asks in Spanish, respond in English but acknowledge the question
- Be encouraging and patient`

export async function POST(req: NextRequest) {
  // Auth guard
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return new Response(JSON.stringify({ error: 'No autenticado' }), { status: 401 })
  }

  const groqKey = process.env.GROQ_API_KEY
  if (!groqKey) {
    return new Response(JSON.stringify({ error: 'GROQ_API_KEY no configurado' }), { status: 503 })
  }

  const body = await req.json().catch(() => ({}))
  const { messages } = body as {
    messages: { role: 'user' | 'assistant'; content: string }[]
  }

  if (!messages?.length) {
    return new Response(JSON.stringify({ error: 'messages requerido' }), { status: 400 })
  }

  const groqMessages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...messages.slice(-10), // últimas 10 para mantener contexto sin pasarnos de tokens
  ]

  try {
    const groqRes = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model:       GROQ_MODEL,
        messages:    groqMessages,
        max_tokens:  256,       // respuestas cortas para voz
        temperature: 0.7,
        stream:      true,      // SSE streaming
      }),
    })

    if (!groqRes.ok) {
      const err = await groqRes.text()
      return new Response(JSON.stringify({ error: `Groq LLM ${groqRes.status}: ${err}` }), { status: 502 })
    }

    // Pasar el stream de Groq directo al cliente
    return new Response(groqRes.body, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection':    'keep-alive',
      },
    })
  } catch (err) {
    console.error('[ai-v2/chat]', err)
    return new Response(JSON.stringify({ error: 'Error interno LLM' }), { status: 500 })
  }
}
