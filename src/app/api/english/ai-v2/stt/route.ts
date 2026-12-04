import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const GROQ_STT_URL   = 'https://api.groq.com/openai/v1/audio/transcriptions'
const GROQ_STT_MODEL = 'whisper-large-v3-turbo'
const MAX_AUDIO_MB   = 25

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

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Body debe ser multipart/form-data' }, { status: 400 })
  }

  const audioFile = formData.get('audio')
  if (!audioFile || !(audioFile instanceof Blob)) {
    return NextResponse.json({ error: 'Campo "audio" requerido' }, { status: 400 })
  }

  if (audioFile.size === 0) {
    return NextResponse.json({ error: 'Audio vacío' }, { status: 400 })
  }

  if (audioFile.size / (1024 * 1024) > MAX_AUDIO_MB) {
    return NextResponse.json({ error: 'Audio supera 25MB' }, { status: 413 })
  }

  try {
    const groqForm = new FormData()
    // AudioWorklet genera WAV — lo nombramos .wav para Groq
    groqForm.append('file', audioFile, 'speech.wav')
    groqForm.append('model', GROQ_STT_MODEL)
    groqForm.append('language', 'en')
    groqForm.append('response_format', 'json')

    const groqRes = await fetch(GROQ_STT_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}` },
      body: groqForm,
    })

    if (!groqRes.ok) {
      const errText = await groqRes.text()
      if (groqRes.status === 429) {
        return NextResponse.json({ error: 'Rate limit STT. Espera un momento.' }, { status: 429 })
      }
      return NextResponse.json({ error: `Groq STT ${groqRes.status}: ${errText}` }, { status: 502 })
    }

    const data = await groqRes.json()
    const text = data.text?.trim() ?? ''

    return NextResponse.json({ text, model: GROQ_STT_MODEL })
  } catch (err) {
    console.error('[ai-v2/stt]', err)
    return NextResponse.json({ error: 'Error interno STT' }, { status: 500 })
  }
}
