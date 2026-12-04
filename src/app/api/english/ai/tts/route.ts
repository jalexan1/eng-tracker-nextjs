import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const GROQ_TTS_URL   = 'https://api.groq.com/openai/v1/audio/speech'
const GROQ_TTS_MODEL = 'canopylabs/orpheus-v1-english'  // Orpheus TTS — reemplazo oficial de playai-tts
const GROQ_TTS_VOICE = 'daniel'                         // Voz masculina clara en inglés

// Límite de texto: Groq acepta hasta ~4096 tokens; usamos 2000 chars como límite conservador
const MAX_TEXT_LENGTH = 2000

export async function POST(req: NextRequest) {
  // ── Auth guard ────────────────────────────────────────────────────────────
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  // ── API Key ───────────────────────────────────────────────────────────────
  const groqKey = process.env.GROQ_API_KEY
  if (!groqKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY no está configurado en las variables de entorno' },
      { status: 503 },
    )
  }

  // ── Body ──────────────────────────────────────────────────────────────────
  let body: { text?: string; voice?: string } = {}
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { error: 'El body debe ser JSON con un campo "text"' },
      { status: 400 },
    )
  }

  const text  = body.text?.trim()
  const voice = body.voice ?? GROQ_TTS_VOICE

  if (!text) {
    return NextResponse.json(
      { error: 'El campo "text" es requerido' },
      { status: 400 },
    )
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `El texto excede el límite de ${MAX_TEXT_LENGTH} caracteres (recibido: ${text.length})` },
      { status: 413 },
    )
  }

  // ── Groq TTS ──────────────────────────────────────────────────────────────
  try {
    const start = Date.now()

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
        response_format: 'wav',   // WAV es compatible con todos los navegadores sin codec
      }),
    })

    if (!groqRes.ok) {
      const errText = await groqRes.text()
      console.error('[TTS Groq] error:', groqRes.status, errText)

      if (groqRes.status === 429) {
        return NextResponse.json(
          { error: 'Límite de solicitudes TTS alcanzado. Espera un momento e intenta de nuevo.' },
          { status: 429 },
        )
      }

      return NextResponse.json(
        { error: `Error en Groq TTS (${groqRes.status}): ${errText}` },
        { status: 502 },
      )
    }

    // Devolver el audio directamente como stream
    const audioBuffer = await groqRes.arrayBuffer()

    if (audioBuffer.byteLength === 0) {
      return NextResponse.json(
        { error: 'Groq devolvió un audio vacío. Intenta de nuevo.' },
        { status: 502 },
      )
    }

    const latencyMs = Date.now() - start

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type':     'audio/wav',
        'Content-Length':   audioBuffer.byteLength.toString(),
        'X-Latency-Ms':     latencyMs.toString(),
        'X-TTS-Model':      GROQ_TTS_MODEL,
        'X-TTS-Voice':      voice,
        'Cache-Control':    'no-store',
      },
    })
  } catch (err) {
    console.error('[TTS] error inesperado:', err)
    return NextResponse.json(
      { error: 'Error interno al generar el audio. Intenta de nuevo.' },
      { status: 500 },
    )
  }
}
