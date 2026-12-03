import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@lib/db'
import { eq } from 'drizzle-orm'

// Vercel Function timeout — 60s (requiere plan Pro; en Hobby el máx es 10s)
export const maxDuration = 60

// ── POST /api/lingualab/lexiscan ────────────────────────────────────────────
// El cliente ya hizo el OCR con Tesseract.js en el navegador.
// Aquí recibimos el TEXTO extraído y usamos Groq para análisis lingüístico.
// Sin Gemini. Sin imágenes. Sin rate-limits de API de visión.
export async function POST(req: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────
    const cookieStore = cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // ── Leer form data ────────────────────────────────────────────────────
    const formData     = await req.formData()
    const ocrText      = (formData.get('text')       as string | null)?.trim() ?? ''
    const title        = (formData.get('title')      as string | null) ?? 'Página sin título'
    const bookName     = (formData.get('bookName')   as string | null) ?? null
    const pageNumberRaw = formData.get('pageNumber') as string | null
    const pageNumber   = pageNumberRaw ? parseInt(pageNumberRaw, 10) : null

    if (!ocrText) {
      return NextResponse.json({ error: 'No se recibió texto OCR' }, { status: 400 })
    }

    // ── Verificar GROQ_API_KEY antes de crear registro en BD ──────────────
    const GROQ_API_KEY = process.env.GROQ_API_KEY
    if (!GROQ_API_KEY) {
      return NextResponse.json(
        { error: 'GROQ_API_KEY no configurada en las variables de entorno de Vercel' },
        { status: 500 },
      )
    }

    // ── Crear registro en DB (estado: processing) ─────────────────────────
    const [pageRecord] = await db
      .insert(english.lexiscanPages)
      .values({ userId: user.id, title, bookName, pageNumber, status: 'processing' })
      .returning()

    if (!pageRecord) {
      return NextResponse.json({ error: 'No se pudo crear el registro en BD' }, { status: 500 })
    }

    console.log(`[LexiScan] Texto OCR recibido: ${ocrText.length} chars. Llamando a Groq…`)

    // ── Llamar a Groq para análisis lingüístico ───────────────────────────
    const groqPrompt = `You are an expert English language teacher and linguist.

Analyze the following English text extracted from a book page and provide:

1. VERBS: Extract ALL English verbs present. For each verb:
   - base form (infinitive without "to")
   - past simple
   - past participle
   - present participle (gerund, -ing form)
   - Spanish translation

2. KEY SENTENCES: Extract 5-10 interesting or useful sentences. For each:
   - The sentence in English
   - Spanish translation
   - Difficulty level: "beginner", "intermediate", or "advanced"

TEXT TO ANALYZE:
---
${ocrText.slice(0, 3000)}
---

Respond ONLY with this exact JSON (no markdown, no extra text):
{
  "verbs": [
    { "base": "go", "pastSimple": "went", "pastParticiple": "gone", "presentParticiple": "going", "translationEs": "ir" }
  ],
  "sentences": [
    { "en": "Example sentence.", "es": "Oración de ejemplo.", "difficulty": "beginner" }
  ]
}`

    let groqRes: Response
    try {
      groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization:  `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          model:       'llama-3.3-70b-versatile',
          messages:    [{ role: 'user', content: groqPrompt }],
          temperature: 0.1,
          max_tokens:  2048,
        }),
      })
    } catch (fetchErr) {
      const msg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr)
      console.error('[LexiScan] Error de red al llamar a Groq:', msg)
      // Guardamos el texto OCR aunque el análisis falle — no se pierde el trabajo
      await db
        .update(english.lexiscanPages)
        .set({ status: 'ready', rawText: ocrText, updatedAt: new Date() })
        .where(eq(english.lexiscanPages.id, pageRecord.id))
      return NextResponse.json({ pageId: pageRecord.id, text: ocrText, verbs: [], sentences: [] })
    }

    if (!groqRes.ok) {
      const errText = await groqRes.text()
      console.error(`[LexiScan] Groq HTTP ${groqRes.status}:`, errText)
      await db
        .update(english.lexiscanPages)
        .set({ status: 'ready', rawText: ocrText, updatedAt: new Date() })
        .where(eq(english.lexiscanPages.id, pageRecord.id))
      return NextResponse.json({ pageId: pageRecord.id, text: ocrText, verbs: [], sentences: [] })
    }

    // ── Parsear respuesta de Groq ─────────────────────────────────────────
    type GroqParsed = {
      verbs:     Array<{ base: string; pastSimple: string; pastParticiple: string; presentParticiple: string; translationEs: string }>
      sentences: Array<{ en: string; es: string; difficulty: string }>
    }

    const groqData   = await groqRes.json() as { choices?: Array<{ message?: { content?: string } }> }
    const rawContent = groqData.choices?.[0]?.message?.content ?? ''
    console.log(`[LexiScan] Groq OK. Respuesta: ${rawContent.length} chars`)

    let parsed: GroqParsed = { verbs: [], sentences: [] }
    try {
      const clean = rawContent.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim()
      parsed = JSON.parse(clean) as GroqParsed
    } catch {
      console.error('[LexiScan] JSON parse error en respuesta Groq. Raw:', rawContent.slice(0, 300))
    }

    // ── Guardar resultados en DB ──────────────────────────────────────────
    await db
      .update(english.lexiscanPages)
      .set({ status: 'ready', rawText: ocrText, updatedAt: new Date() })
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
        })),
      )
    }

    if (parsed.sentences.length > 0) {
      await db.insert(english.lexiscanSentences).values(
        parsed.sentences.map((s) => ({
          pageId:     pageRecord.id,
          sentenceEn: s.en,
          sentenceEs: s.es        || null,
          difficulty: s.difficulty || 'intermediate',
        })),
      )
    }

    console.log(`[LexiScan] Éxito. pageId=${pageRecord.id} | verbos=${parsed.verbs.length} | frases=${parsed.sentences.length}`)

    return NextResponse.json({
      pageId:    pageRecord.id,
      text:      ocrText,
      verbs:     parsed.verbs,
      sentences: parsed.sentences,
    })
  } catch (err) {
    console.error('[LexiScan] Unexpected error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error interno del servidor' },
      { status: 500 },
    )
  }
}
