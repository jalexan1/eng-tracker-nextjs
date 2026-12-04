import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const GROQ_STT_MODEL = 'whisper-large-v3-turbo'

// Límites de Groq free tier: 8h audio/día, 2000 req/día
const MAX_AUDIO_MB = 25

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

  // ── Recibir audio multipart ───────────────────────────────────────────────
  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json(
      { error: 'El body debe ser multipart/form-data con un campo "audio"' },
      { status: 400 },
    )
  }

  const audioFile = formData.get('audio')
  if (!audioFile || !(audioFile instanceof Blob)) {
    return NextResponse.json(
      { error: 'El campo "audio" es requerido y debe ser un Blob/File' },
      { status: 400 },
    )
  }

  // Validar tamaño (Groq acepta hasta 25 MB)
  const sizeMB = audioFile.size / (1024 * 1024)
  if (sizeMB > MAX_AUDIO_MB) {
    return NextResponse.json(
      { error: `El audio excede el límite de ${MAX_AUDIO_MB} MB (tamaño recibido: ${sizeMB.toFixed(1)} MB)` },
      { status: 413 },
    )
  }

  if (audioFile.size === 0) {
    return NextResponse.json(
      { error: 'El audio está vacío. Asegúrate de haber grabado algo.' },
      { status: 400 },
    )
  }

  // ── Enviar a Groq Whisper ─────────────────────────────────────────────────
  try {
    const start = Date.now()

    // Construir FormData para Groq
    const groqForm = new FormData()
    groqForm.append('file', audioFile, 'audio.webm')
    groqForm.append('model', GROQ_STT_MODEL)
    groqForm.append('language', 'en') // inglés por defecto; se puede parametrizar
    groqForm.append('response_format', 'json')

    const groqRes = await fetch(GROQ_STT_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}` },
      body: groqForm,
    })

    if (!groqRes.ok) {
      const errText = await groqRes.text()
      console.error('[STT Groq] error:', groqRes.status, errText)

      // Rate limit
      if (groqRes.status === 429) {
        return NextResponse.json(
          { error: 'Límite de solicitudes STT alcanzado. Espera un momento e intenta de nuevo.' },
          { status: 429 },
        )
      }

      return NextResponse.json(
        { error: `Error en Groq STT (${groqRes.status}): ${errText}` },
        { status: 502 },
      )
    }

    const data = await groqRes.json()
    const transcript: string = data.text?.trim() ?? ''

    if (!transcript) {
      return NextResponse.json(
        { error: 'No se detectó voz en el audio. Habla más claro o cerca del micrófono.' },
        { status: 422 },
      )
    }

    return NextResponse.json({
      transcript,
      model:     GROQ_STT_MODEL,
      latencyMs: Date.now() - start,
    })
  } catch (err) {
    console.error('[STT] error inesperado:', err)
    return NextResponse.json(
      { error: 'Error interno al procesar el audio. Intenta de nuevo.' },
      { status: 500 },
    )
  }
}
