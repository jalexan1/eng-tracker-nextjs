import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@lib/db'
import { eq } from 'drizzle-orm'

// ── Vercel Function timeout — 60s (requiere plan Pro; en Hobby el máx es 10s) ──
export const maxDuration = 60

// ── POST /api/lingualab/lexiscan ────────────────────────────────────────────
// Recibe una imagen, hace OCR con Gemini Vision y extrae verbos + frases.
export async function POST(req: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll() } }
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // ── Leer form data ────────────────────────────────────────────────────
    const formData = await req.formData()
    const imageFile = formData.get('image') as File | null
    const title     = (formData.get('title') as string | null)      ?? 'Página sin título'
    const bookName  = (formData.get('bookName') as string | null)   ?? null
    const pageNumberRaw = formData.get('pageNumber') as string | null
    const pageNumber    = pageNumberRaw ? parseInt(pageNumberRaw, 10) : null

    if (!imageFile) {
      return NextResponse.json({ error: 'No se recibió ninguna imagen' }, { status: 400 })
    }
    if (!imageFile.type.startsWith('image/')) {
      return NextResponse.json({ error: 'El archivo debe ser una imagen (JPG, PNG, WEBP)' }, { status: 400 })
    }
    if (imageFile.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'La imagen no puede superar 10MB' }, { status: 400 })
    }

    // ── Verificar API key ANTES de crear el registro en BD ────────────────
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY
    if (!GEMINI_API_KEY) {
      console.error('[LexiScan] GEMINI_API_KEY no está configurada en las variables de entorno de Vercel')
      return NextResponse.json({ error: 'GEMINI_API_KEY no configurada en el servidor' }, { status: 500 })
    }

    // ── Crear registro en DB (estado: processing) ─────────────────────────
    const [pageRecord] = await db
      .insert(english.lexiscanPages)
      .values({
        userId:    user.id,
        title,
        bookName,
        pageNumber,
        status:    'processing',
      })
      .returning()

    if (!pageRecord) {
      return NextResponse.json({ error: 'No se pudo crear el registro en BD' }, { status: 500 })
    }

    // ── Preparar imagen para Gemini ───────────────────────────────────────
    const imageBytes  = await imageFile.arrayBuffer()
    const base64Image = Buffer.from(imageBytes).toString('base64')
    const mimeType    = imageFile.type as 'image/jpeg' | 'image/png' | 'image/webp'

    console.log(`[LexiScan] Llamando a Gemini Vision. Imagen: ${imageFile.name} (${(imageFile.size / 1024).toFixed(1)} KB), MIME: ${mimeType}`)

    // ── Llamar a Gemini Vision (gemini-3.6-flash — reemplazo oficial de gemini-2.0-flash) ──
    const geminiPrompt = `You are an expert English language teacher and linguist.

TASK: Analyze the text in this book page image and extract the following:

1. FULL TEXT: Transcribe ALL the visible text exactly as it appears.

2. VERBS: Extract ALL English verbs present in the text. For each verb provide:
   - base form (infinitive without "to")
   - past simple
   - past participle
   - present participle (gerund, -ing form)
   - Spanish translation

3. KEY SENTENCES: Extract 5-10 interesting or useful sentences/phrases. For each:
   - The sentence in English
   - Spanish translation
   - Difficulty level: "beginner", "intermediate", or "advanced"

Respond ONLY with this exact JSON (no markdown, no extra text):
{
  "text": "full transcribed text here",
  "verbs": [
    { "base": "go", "pastSimple": "went", "pastParticiple": "gone", "presentParticiple": "going", "translationEs": "ir" }
  ],
  "sentences": [
    { "en": "Example sentence.", "es": "Oración de ejemplo.", "difficulty": "beginner" }
  ]
}`

    let geminiRes: Response
    try {
      geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Timeout: 55s (da margen antes del límite de Vercel)
          signal: AbortSignal.timeout(55000),
          body: JSON.stringify({
            contents: [{
              parts: [
                { inlineData: { mimeType, data: base64Image } },
                { text: geminiPrompt },
              ],
            }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 4096 },
          }),
        }
      )
    } catch (fetchErr) {
      // Timeout o error de red al llamar a Gemini
      const msg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
      console.error('[LexiScan] Error de red al llamar a Gemini:', msg)
      await db
        .update(english.lexiscanPages)
        .set({ status: 'error', errorMessage: `Timeout o error de red: ${msg}`, updatedAt: new Date() })
        .where(eq(english.lexiscanPages.id, pageRecord.id))
      return NextResponse.json(
        { error: `Error de conexión con Gemini: ${msg}` },
        { status: 502 }
      )
    }

    if (!geminiRes.ok) {
      const errText = await geminiRes.text()
      console.error(`[LexiScan] Gemini API error HTTP ${geminiRes.status}:`, errText)
      await db
        .update(english.lexiscanPages)
        .set({
          status: 'error',
          errorMessage: `Gemini HTTP ${geminiRes.status}: ${errText.slice(0, 200)}`,
          updatedAt: new Date(),
        })
        .where(eq(english.lexiscanPages.id, pageRecord.id))
      return NextResponse.json(
        { error: `Error Gemini (HTTP ${geminiRes.status}): ${errText.slice(0, 150)}` },
        { status: 502 }
      )
    }

    const geminiData = await geminiRes.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
    console.log(`[LexiScan] Gemini respondió OK. Texto extraído: ${rawText.length} chars`)

    // ── Parsear respuesta JSON de Gemini ──────────────────────────────────
    type GeminiParsed = {
      text: string
      verbs: Array<{
        base: string; pastSimple: string; pastParticiple: string
        presentParticiple: string; translationEs: string
      }>
      sentences: Array<{ en: string; es: string; difficulty: string }>
    }

    let parsed: GeminiParsed
    try {
      const clean = rawText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
      parsed = JSON.parse(clean) as GeminiParsed
    } catch {
      console.error('[LexiScan] JSON parse error. Raw:', rawText.slice(0, 500))
      await db
        .update(english.lexiscanPages)
        .set({ status: 'ready', rawText, updatedAt: new Date() })
        .where(eq(english.lexiscanPages.id, pageRecord.id))
      return NextResponse.json({ pageId: pageRecord.id, text: rawText, verbs: [], sentences: [] })
    }

    // ── Guardar resultados en DB ──────────────────────────────────────────
    await db
      .update(english.lexiscanPages)
      .set({ status: 'ready', rawText: parsed.text, updatedAt: new Date() })
      .where(eq(english.lexiscanPages.id, pageRecord.id))

    if (parsed.verbs.length > 0) {
      await db.insert(english.lexiscanVerbs).values(
        parsed.verbs.map((v) => ({
          pageId:               pageRecord.id,
          verbBase:             v.base,
          verbPastSimple:       v.pastSimple        || null,
          verbPastParticiple:   v.pastParticiple     || null,
          verbPresentParticiple: v.presentParticiple || null,
          translationEs:        v.translationEs     || null,
        }))
      )
    }

    if (parsed.sentences.length > 0) {
      await db.insert(english.lexiscanSentences).values(
        parsed.sentences.map((s) => ({
          pageId:     pageRecord.id,
          sentenceEn: s.en,
          sentenceEs: s.es   || null,
          difficulty: s.difficulty || 'intermediate',
        }))
      )
    }

    console.log(`[LexiScan] Éxito. pageId=${pageRecord.id} | verbos=${parsed.verbs.length} | frases=${parsed.sentences.length}`)

    return NextResponse.json({
      pageId:    pageRecord.id,
      text:      parsed.text,
      verbs:     parsed.verbs,
      sentences: parsed.sentences,
    })
  } catch (err) {
    console.error('[LexiScan] Unexpected error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
