import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const GROQ_TTS_URL   = 'https://api.groq.com/openai/v1/audio/speech'
const GROQ_TTS_MODEL = 'canopylabs/orpheus-v1-english'
const GROQ_TTS_VOICE = 'daniel'
const MAX_TEXT_LENGTH = 2000

export async function POST(req: NextRequest) {
  // Auth guard
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const groqKey = process.env.GROQ_API_KEY
  if (!groqKey) return NextResponse.json({ error: 'GROQ_API_KEY no configurado' }, { status: 503 })

  const body = await req.json().catch(() => ({})) as { text?: string; voice?: string }
  const text  = body.text?.trim()
  const voice = body.voice ?? GROQ_TTS_VOICE

  if (!text) return NextResponse.json({ error: 'Campo "text" requerido' }, { status: 400 })
  if (text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json({ error: `Texto supera ${MAX_TEXT_LENGTH} chars` }, { status: 413 })
  }

  try {
    const groqRes = await fetch(GROQ_TTS_URL, {
      method: 'POST',
      headers: {
        Authorization:  `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model:           GROQ_TTS_MODEL,
        input:           text,
        voice,
        response_format: 'wav',
      }),
    })

    if (!groqRes.ok) {
      const errText = await groqRes.text()
      if (groqRes.status === 429) {
        return NextResponse.json({ error: 'Rate limit TTS. Espera un momento.' }, { status: 429 })
      }
      return NextResponse.json({ error: `Groq TTS ${groqRes.status}: ${errText}` }, { status: 502 })
    }

    const audioBuffer = await groqRes.arrayBuffer()
    if (audioBuffer.byteLength === 0) {
      return NextResponse.json({ error: 'Audio vacío de Groq' }, { status: 502 })
    }

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type':   'audio/wav',
        'Content-Length': audioBuffer.byteLength.toString(),
        'Cache-Control':  'no-store',
      },
    })
  } catch (err) {
    console.error('[ai-v2/tts]', err)
    return NextResponse.json({ error: 'Error interno TTS' }, { status: 500 })
  }
}
