/**
 * POST /api/english/videos/import
 * Pipeline: YouTube URL → transcript → IA extrae verbos/frases/categoría → DB
 *
 * fetchTranscript — 6 estrategias en cascada:
 *
 *  1. InnerTube IOS   — cliente iOS oficial (lo que usa yt-dlp en 2024-2025)
 *  2. InnerTube ANDROID v19.44 — cliente Android actualizado
 *  3. InnerTube MWEB  — mobile web, perfil de bot diferente al WEB bloqueado
 *  4. Invidious API   — proxy open-source de YouTube (no es AWS, bypasea bloqueos)
 *  5. timedtext directo — API pública /api/timedtext, funciona para CC manuales
 *  6. Groq Whisper    — descarga audio via Invidious → transcribe con IA de audio
 *
 * Cada estrategia cae en try/catch independiente.
 * Si todas fallan → guarda en Pendientes y devuelve 422.
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@lib/db'
import { eq } from 'drizzle-orm'

const GROQ_API_URL       = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_WHISPER_URL   = 'https://api.groq.com/openai/v1/audio/transcriptions'
const GROQ_MODEL         = 'openai/gpt-oss-120b'
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo'

// ─── Claves públicas de los clientes oficiales de YouTube ────────
// Estas claves están hardcodeadas en las apps oficiales de YouTube.
const YT_KEY_IOS     = 'AIzaSyB-63vPrdThhKuerbB2N19I4TPFU7CEQHQ'
const YT_KEY_ANDROID = 'AIzaSyA8eiZmM1LaS1KkMBDqnFhJzJy9XMuZq9Y'
const YT_KEY_WEB     = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'

// Instancias públicas de Invidious (alternativas a YouTube que actúan como proxy)
const INVIDIOUS_INSTANCES = [
  'https://inv.tux.pizza',
  'https://invidious.privacydev.net',
  'https://yt.artemislena.eu',
  'https://invidious.nerdvpn.de',
  'https://vid.puffyan.us',
]

// ─── Helpers ─────────────────────────────────────────────────────

function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([^&\s]+)/,
    /(?:youtu\.be\/)([^?\s]+)/,
    /(?:youtube\.com\/embed\/)([^?\s]+)/,
    /(?:youtube\.com\/shorts\/)([^?\s]+)/,
  ]
  for (const pattern of patterns) {
    const m = url.match(pattern)
    if (m?.[1]) return m[1]
  }
  return null
}

/** Convierte XML de captions (formato YouTube) en texto plano */
function parseXmlToText(xml: string): string | null {
  const parts = xml.match(/<text[^>]*>([^<]*)<\/text>/g) ?? []
  const text = parts
    .map((t) =>
      t
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\n/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' ')
  return text.length > 50 ? text : null
}

/** Convierte VTT/SRT (formato Invidious) en texto plano */
function parseVttToText(vtt: string): string | null {
  const text = vtt
    .replace(/^WEBVTT[\s\S]*?\n\n/m, '')
    .replace(/NOTE[\s\S]*?\n\n/gm, '')
    .replace(/\d{1,2}:\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[.,]\d{3}[^\n]*/g, '')
    .replace(/^\d+\s*$/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return text.length > 50 ? text : null
}

/** Decodifica escapes unicode en URLs de YouTube */
function decodeYtUrl(raw: string): string {
  return raw
    .replace(/\\u0026/g, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
}

type CaptionTrack = { languageCode?: string; kind?: string; baseUrl?: string }

function pickEnglishTrack(tracks: CaptionTrack[]): CaptionTrack | null {
  return (
    tracks.find((t) => t.languageCode === 'en'  && !t.kind) ??
    tracks.find((t) => t.languageCode === 'en') ??
    tracks.find((t) => t.languageCode?.startsWith('en')) ??
    tracks[0] ??
    null
  )
}

/** Llama al endpoint InnerTube /player con un cliente dado */
async function innerTubeRequest(
  videoId: string,
  apiKey: string,
  clientName: string,
  clientVersion: string,
  extraHeaders: Record<string, string>,
  extraClientFields: Record<string, unknown>,
  timeoutMs = 12_000,
): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(
      `https://www.youtube.com/youtubei/v1/player?key=${apiKey}&prettyPrint=false`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify({
          videoId,
          context: {
            client: {
              clientName,
              clientVersion,
              hl: 'en',
              gl: 'US',
              ...extraClientFields,
            },
          },
          racyCheckOk:    true,
          contentCheckOk: true,
        }),
      },
    )

    if (!res.ok) return null

    const data = (await res.json()) as {
      captions?: {
        playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] }
      }
    }

    const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks
    if (!Array.isArray(tracks) || tracks.length === 0) return null

    const track = pickEnglishTrack(tracks)
    if (!track?.baseUrl) return null

    const captionRes = await fetch(decodeYtUrl(track.baseUrl), {
      signal: controller.signal,
    })
    if (!captionRes.ok) return null

    return parseXmlToText(await captionRes.text())
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 1 — InnerTube IOS
// yt-dlp cambió de ANDROID a IOS en 2024. Clave específica de iOS.
// No tiene bot-detection de browser.
// ════════════════════════════════════════════════════════════════
async function strategy1_ios(videoId: string): Promise<string | null> {
  return innerTubeRequest(
    videoId,
    YT_KEY_IOS,
    'IOS',
    '17.33.2',
    {
      'User-Agent':              'com.google.ios.youtube/17.33.2 (iPhone14,3; U; CPU iOS 15_6 like Mac OS X)',
      'X-YouTube-Client-Name':   '5',
      'X-YouTube-Client-Version': '17.33.2',
    },
    {
      deviceModel: 'iPhone14,3',
      osVersion:   '15.6.0.19G71',
      osName:      'iPhone',
    },
  )
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 2 — InnerTube ANDROID (versión 19.44.33)
// Versión más nueva que ZIP 30 (19.09.37 → 19.44.33).
// ════════════════════════════════════════════════════════════════
async function strategy2_android(videoId: string): Promise<string | null> {
  return innerTubeRequest(
    videoId,
    YT_KEY_ANDROID,
    'ANDROID',
    '19.44.33',
    {
      'User-Agent':              'com.google.android.youtube/19.44.33 (Linux; U; Android 11) gzip',
      'X-YouTube-Client-Name':   '3',
      'X-YouTube-Client-Version': '19.44.33',
    },
    {
      androidSdkVersion: 30,
      osName:            'Android',
      osVersion:         '11',
    },
  )
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 3 — InnerTube MWEB (Mobile Web)
// Perfil completamente diferente al WEB bloqueado.
// ════════════════════════════════════════════════════════════════
async function strategy3_mweb(videoId: string): Promise<string | null> {
  return innerTubeRequest(
    videoId,
    YT_KEY_WEB,
    'MWEB',
    '2.20231121.03.00',
    {
      'User-Agent':              'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
      'X-YouTube-Client-Name':   '2',
      'X-YouTube-Client-Version': '2.20231121.03.00',
      'Origin':                  'https://www.youtube.com',
      'Referer':                 `https://www.youtube.com/watch?v=${videoId}`,
    },
    {
      browserName:    'Safari',
      browserVersion: '17.2',
      osName:         'iPhone',
      osVersion:      '17.2.0',
      platform:       'MOBILE',
    },
  )
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 4 — Invidious API (proxy open-source de YouTube)
// Invidious corre en servidores propios fuera de AWS.
// Maneja el bot-detection internamente. Expone captions en VTT.
// ════════════════════════════════════════════════════════════════
async function strategy4_invidious(videoId: string): Promise<string | null> {
  for (const instance of INVIDIOUS_INSTANCES) {
    try {
      const ctrl = new AbortController()
      const t1   = setTimeout(() => ctrl.abort(), 10_000)

      const listRes = await fetch(`${instance}/api/v1/captions/${videoId}`, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; LangTracker/1.0)',
          Accept: 'application/json',
        },
      })
      clearTimeout(t1)

      if (!listRes.ok) continue

      type InvCaption = { label: string; language_code: string; url: string }
      const data = (await listRes.json()) as { captions?: InvCaption[] }
      const caps  = data.captions ?? []

      const track =
        caps.find((c) => c.language_code === 'en' && !c.label.toLowerCase().includes('auto')) ??
        caps.find((c) => c.language_code === 'en') ??
        caps.find((c) => c.language_code?.startsWith('en')) ??
        caps[0]

      if (!track?.url) continue

      const vttUrl = track.url.startsWith('http') ? track.url : `${instance}${track.url}`

      const ctrl2 = new AbortController()
      const t2    = setTimeout(() => ctrl2.abort(), 12_000)
      const vttRes = await fetch(vttUrl, {
        signal: ctrl2.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LangTracker/1.0)' },
      })
      clearTimeout(t2)

      if (!vttRes.ok) continue
      const parsed = parseVttToText(await vttRes.text())
      if (parsed) return parsed
    } catch {
      continue
    }
  }
  return null
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 5 — timedtext API directo
// API pública de YouTube para subtítulos CC manuales.
// No requiere InnerTube. Intenta múltiples idiomas y formatos.
// ════════════════════════════════════════════════════════════════
async function strategy5_timedtext(videoId: string): Promise<string | null> {
  const baseHeaders = {
    'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer:           `https://www.youtube.com/watch?v=${videoId}`,
  }

  // Intentar obtener la lista de tracks primero
  try {
    const listRes = await fetch(
      `https://www.youtube.com/api/timedtext?v=${videoId}&type=list`,
      { headers: baseHeaders },
    )
    if (listRes.ok) {
      const listXml   = await listRes.text()
      const langMatches = [...listXml.matchAll(/lang_code="([^"]+)"/g)]
      const langs     = langMatches.map((m) => m[1] ?? '').filter(Boolean)
      const preferred =
        langs.find((l) => l === 'en') ??
        langs.find((l) => l.startsWith('en')) ??
        langs[0]

      if (preferred) {
        for (const fmt of ['srv3', 'json3', 'vtt'] as const) {
          try {
            const r = await fetch(
              `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${preferred}&fmt=${fmt}`,
              { headers: baseHeaders },
            )
            if (!r.ok) continue
            const body = await r.text()
            if (!body || body.length < 50) continue

            if (fmt === 'srv3') {
              const p = parseXmlToText(body)
              if (p) return p
            } else if (fmt === 'json3') {
              try {
                const j = JSON.parse(body) as {
                  events?: Array<{ segs?: Array<{ utf8?: string }> }>
                }
                const t = (j.events ?? [])
                  .flatMap((e) => e.segs ?? [])
                  .map((s) => s.utf8 ?? '')
                  .join('')
                  .replace(/\n/g, ' ')
                  .trim()
                if (t.length > 50) return t
              } catch { /* continuar */ }
            } else {
              const p = parseVttToText(body)
              if (p) return p
            }
          } catch { /* continuar */ }
        }
      }
    }
  } catch { /* continuar */ }

  // Fallback: intentar URLs directas sin lista
  for (const params of [
    `v=${videoId}&lang=en&fmt=srv3`,
    `v=${videoId}&lang=en-US&fmt=srv3`,
    `v=${videoId}&lang=en&kind=asr&fmt=srv3`,
    `v=${videoId}&lang=en&fmt=vtt`,
  ]) {
    try {
      const r = await fetch(
        `https://www.youtube.com/api/timedtext?${params}`,
        { headers: baseHeaders },
      )
      if (!r.ok) continue
      const body = await r.text()
      if (!body || body.length < 50) continue
      const parsed = body.includes('<text') ? parseXmlToText(body) : parseVttToText(body)
      if (parsed) return parsed
    } catch { /* continuar */ }
  }

  return null
}

// ════════════════════════════════════════════════════════════════
// ESTRATEGIA 6 — Groq Whisper via Invidious Audio
//
// Cuando todas las estrategias de subtítulos fallan (bloqueo de
// YouTube desde Vercel/AWS), descargamos el stream de audio m4a
// (itag=140) a través de Invidious y lo enviamos a Groq Whisper.
//
// Flujo:
//   Invidious /latest_version?id={videoId}&itag=140&local=true
//     → audio m4a en memoria (~1 MB/min de video)
//     → POST https://api.groq.com/openai/v1/audio/transcriptions
//        model: whisper-large-v3-turbo
//        language: en
//     → texto transcrito
//
// Límites Groq free tier: 25 MB por archivo, 2,000 req/día.
// Un TED Talk de 18 min pesa ~18 MB → bien dentro del límite.
// Si supera el límite: retorna 429, nunca cobra.
// ════════════════════════════════════════════════════════════════
async function strategy6_groqWhisper(
  videoId: string,
  groqKey: string,
): Promise<string | null> {
  const MAX_AUDIO_BYTES = 24 * 1024 * 1024 // 24 MB (margen bajo el límite de 25 MB)

  for (const instance of INVIDIOUS_INSTANCES) {
    try {
      console.log(`[strategy6_groqWhisper] Intentando audio desde ${instance}`)

      // Paso 1 — Descargar stream de audio (itag=140 = m4a audio-only)
      const audioUrl = `${instance}/latest_version?id=${videoId}&itag=140&local=true`
      const ctrl     = new AbortController()
      const timer    = setTimeout(() => ctrl.abort(), 50_000) // 50 s para descarga

      let audioBuffer: ArrayBuffer
      try {
        const audioRes = await fetch(audioUrl, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LangTracker/1.0)' },
        })
        clearTimeout(timer)

        if (!audioRes.ok) {
          console.log(`[strategy6_groqWhisper] ${instance} → HTTP ${audioRes.status}`)
          continue
        }

        audioBuffer = await audioRes.arrayBuffer()
      } catch (err) {
        clearTimeout(timer)
        console.log(`[strategy6_groqWhisper] ${instance} → error descarga:`, err)
        continue
      }

      // Verificar tamaño (Groq free tier: 25 MB máximo)
      if (audioBuffer.byteLength === 0) {
        console.log(`[strategy6_groqWhisper] ${instance} → audio vacío`)
        continue
      }
      if (audioBuffer.byteLength > MAX_AUDIO_BYTES) {
        console.warn(
          `[strategy6_groqWhisper] Audio muy grande: ${(audioBuffer.byteLength / 1024 / 1024).toFixed(1)} MB > 24 MB`,
        )
        // No hacer continue — intentar de todos modos; Groq rechazará con error claro
      }

      console.log(
        `[strategy6_groqWhisper] Audio descargado: ${(audioBuffer.byteLength / 1024 / 1024).toFixed(2)} MB`,
      )

      // Paso 2 — Enviar a Groq Whisper
      const formData = new FormData()
      formData.append(
        'file',
        new Blob([audioBuffer], { type: 'audio/mp4' }),
        `${videoId}.m4a`,
      )
      formData.append('model',    GROQ_WHISPER_MODEL)
      formData.append('language', 'en')
      formData.append('response_format', 'text')

      const whisperCtrl  = new AbortController()
      const whisperTimer = setTimeout(() => whisperCtrl.abort(), 30_000) // 30 s para Whisper

      try {
        const whisperRes = await fetch(GROQ_WHISPER_URL, {
          method:  'POST',
          signal:  whisperCtrl.signal,
          headers: { Authorization: `Bearer ${groqKey}` },
          body:    formData,
        })
        clearTimeout(whisperTimer)

        if (!whisperRes.ok) {
          const errText = await whisperRes.text().catch(() => '')
          console.error(`[strategy6_groqWhisper] Groq Whisper HTTP ${whisperRes.status}: ${errText}`)
          // Si es 429 (rate limit) no tiene sentido intentar otra instancia
          if (whisperRes.status === 429) return null
          continue
        }

        // response_format=text → el body es texto plano directamente
        const transcript = (await whisperRes.text()).trim()
        if (transcript.length > 50) {
          console.log(`[strategy6_groqWhisper] OK → ${transcript.length} chars`)
          return transcript
        }

        console.log(`[strategy6_groqWhisper] Whisper devolvió texto muy corto`)
        return null
      } catch (err) {
        clearTimeout(whisperTimer)
        console.error(`[strategy6_groqWhisper] Error llamando Groq Whisper:`, err)
        return null
      }
    } catch (err) {
      console.error(`[strategy6_groqWhisper] Error inesperado con ${instance}:`, err)
      continue
    }
  }

  console.warn(`[strategy6_groqWhisper] Todas las instancias Invidious fallaron`)
  return null
}

// ════════════════════════════════════════════════════════════════
// ORQUESTADOR — 6 estrategias en cascada con logging
// ════════════════════════════════════════════════════════════════
async function fetchTranscript(
  videoId: string,
  groqKey: string,
): Promise<string | null> {
  const strategies = [
    { name: 'IOS InnerTube',     fn: () => strategy1_ios(videoId) },
    { name: 'ANDROID InnerTube', fn: () => strategy2_android(videoId) },
    { name: 'MWEB InnerTube',    fn: () => strategy3_mweb(videoId) },
    { name: 'Invidious API',     fn: () => strategy4_invidious(videoId) },
    { name: 'timedtext directo', fn: () => strategy5_timedtext(videoId) },
    { name: 'Groq Whisper',      fn: () => strategy6_groqWhisper(videoId, groqKey) },
  ]

  for (const { name, fn } of strategies) {
    try {
      const result = await fn()
      if (result) {
        console.log(`[fetchTranscript] OK ${name} → ${result.length} chars`)
        return result
      }
      console.log(`[fetchTranscript] -- ${name} → sin resultado`)
    } catch (err) {
      console.error(`[fetchTranscript] ERR ${name} →`, err)
    }
  }

  console.warn(`[fetchTranscript] Todas las estrategias fallaron para ${videoId}`)
  return null
}

// ─── Llama a Groq para analizar el transcript ────────────────────
async function analyzeWithAI(transcript: string, groqKey: string) {
  const systemPrompt = `You are an English language learning assistant.
Analyze this video transcript and extract educational data in JSON format.
Return ONLY valid JSON, no markdown, no explanation.`

  const userPrompt = `Analyze this English video transcript and return a JSON object with:
{
  "title": "short descriptive title for the video content (max 60 chars)",
  "category": "one of: irregular-verbs, phrasal-verbs, pronunciation, grammar, vocabulary, listening, general",
  "verbs": [
    {
      "verbBase": "go",
      "verbPast": "went",
      "verbParticiple": "gone",
      "contextSentence": "exact sentence from transcript where verb appears"
    }
  ],
  "sentences": [
    {
      "sentenceEn": "key English sentence from transcript",
      "sentenceEs": "Spanish translation",
      "difficulty": "beginner|intermediate|advanced"
    }
  ]
}

Rules:
- Extract up to 15 most important irregular verbs found in the transcript
- Extract up to 20 key sentences (useful for language learning)
- Keep verbBase as the infinitive without "to"
- If a verb is regular or not notable, skip it
- sentenceEs must be accurate Spanish translation

Transcript:
${transcript.slice(0, 6000)}`

  const res = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${groqKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model:       GROQ_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userPrompt },
      ],
      max_tokens:  3000,
      temperature: 0.3,
    }),
  })

  if (!res.ok) throw new Error(`Groq error: ${await res.text()}`)
  const data    = await res.json()
  const content = (data.choices?.[0]?.message?.content as string | undefined) ?? '{}'
  const clean   = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim()
  return JSON.parse(clean)
}

// ─── POST handler ─────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  // Auth
  const cookieStore = cookies()
  const supabase    = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }
  const userId = session.user.id

  // Body
  const body = await req.json().catch(() => ({})) as { url?: string }
  const url  = body.url?.trim()
  if (!url) {
    return NextResponse.json({ error: 'El campo url es requerido' }, { status: 400 })
  }

  const youtubeId = extractYouTubeId(url)
  if (!youtubeId) {
    return NextResponse.json({ error: 'URL de YouTube no válida' }, { status: 400 })
  }

  const groqKey = process.env.GROQ_API_KEY
  if (!groqKey) {
    return NextResponse.json({ error: 'GROQ_API_KEY no configurada en Vercel' }, { status: 503 })
  }

  // Crear registro en estado processing
  const [newVideo] = await db
    .insert(english.videos)
    .values({
      userId,
      youtubeUrl:   url,
      youtubeId,
      title:        'Procesando…',
      thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
      status:       'processing',
    })
    .returning()

  if (!newVideo) {
    return NextResponse.json({ error: 'Error al crear el registro del video' }, { status: 500 })
  }

  // ── Intentar obtener transcript con las 6 estrategias ───────────
  const transcript = await fetchTranscript(youtubeId, groqKey)

  if (!transcript) {
    await db.insert(english.pendingFeatures).values({
      userId,
      title:       `Video sin subtítulos: ${url}`,
      description: 'No fue posible extraer los subtítulos con las 6 estrategias disponibles (incluye Groq Whisper).',
      context:     'import-video',
      status:      'pending',
      priority:    1,
    })
    await db
      .update(english.videos)
      .set({ status: 'error', errorMessage: 'Sin subtítulos disponibles. Guardado en Pendientes.' })
      .where(eq(english.videos.id, newVideo.id))

    return NextResponse.json(
      {
        error:   'Este video no tiene subtítulos disponibles.',
        detail:  'Se intentaron 6 métodos distintos de extracción (incluyendo Groq Whisper). El video fue guardado en la lista de Pendientes.',
        videoId: newVideo.id,
        pending: true,
      },
      { status: 422 },
    )
  }

  // ── Analizar con IA ─────────────────────────────────────────────
  let aiData: {
    title?: string
    category?: string
    verbs?: { verbBase: string; verbPast?: string; verbParticiple?: string; contextSentence?: string }[]
    sentences?: { sentenceEn: string; sentenceEs?: string; difficulty?: string }[]
  }

  try {
    aiData = await analyzeWithAI(transcript, groqKey)
  } catch (err) {
    console.error('[AI Analysis Error]', err)
    await db
      .update(english.videos)
      .set({ status: 'error', errorMessage: 'Error en análisis IA' })
      .where(eq(english.videos.id, newVideo.id))
    return NextResponse.json({ error: 'Error al analizar el video con IA' }, { status: 500 })
  }

  // ── Guardar en DB ───────────────────────────────────────────────
  await db
    .update(english.videos)
    .set({
      title:     aiData.title ?? `Video ${youtubeId}`,
      category:  aiData.category ?? 'general',
      transcript,
      status:    'ready',
      updatedAt: new Date(),
    })
    .where(eq(english.videos.id, newVideo.id))

  if (aiData.verbs && aiData.verbs.length > 0) {
    await db.insert(english.videoVerbs).values(
      aiData.verbs.map((v) => ({
        videoId:         newVideo.id,
        verbBase:        v.verbBase,
        verbPast:        v.verbPast,
        verbParticiple:  v.verbParticiple,
        contextSentence: v.contextSentence,
      })),
    )
  }

  if (aiData.sentences && aiData.sentences.length > 0) {
    await db.insert(english.videoSentences).values(
      aiData.sentences.map((s) => ({
        videoId:    newVideo.id,
        sentenceEn: s.sentenceEn,
        sentenceEs: s.sentenceEs,
        difficulty: s.difficulty ?? 'intermediate',
      })),
    )
  }

  return NextResponse.json({
    success:        true,
    videoId:        newVideo.id,
    title:          aiData.title,
    category:       aiData.category,
    verbsCount:     aiData.verbs?.length    ?? 0,
    sentencesCount: aiData.sentences?.length ?? 0,
  })
}
// v33
