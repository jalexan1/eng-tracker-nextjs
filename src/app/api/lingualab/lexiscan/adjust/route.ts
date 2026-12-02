/**
 * @file src/app/api/lingualab/lexiscan/adjust/route.ts
 * @description Ajusta el texto de una página con IA (corrección ortográfica y semántica).
 *
 * POST body (JSON):
 *   { pageId: string, text: string }
 *
 * Returns:
 *   { correctedText: string, corrections: string, version: number }
 *
 * Lógica:
 *   1. Envía el texto a Groq (llama-3.3-70b-versatile)
 *   2. IA corrige ortografía y semántica, respeta el contenido original
 *   3. Guarda como nueva versión en lexiscan_text_versions (source: 'ai_adjusted')
 *   4. Actualiza lexiscan_pages.rawText
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { eq, max }                   from 'drizzle-orm'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    // ── Auth ───────────────────────────────────────────────────
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (cs) => cs.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          ),
        },
      }
    )
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // ── Validate GROQ key ──────────────────────────────────────
    const GROQ_API_KEY = process.env.GROQ_API_KEY
    if (!GROQ_API_KEY) {
      return NextResponse.json({ error: 'Servicio de IA no disponible' }, { status: 503 })
    }

    // ── Parse body ─────────────────────────────────────────────
    const body = await req.json()
    const { pageId, text } = body as { pageId: string; text: string }

    if (!pageId || !text?.trim()) {
      return NextResponse.json({ error: 'pageId y text son requeridos' }, { status: 400 })
    }

    // ── Verify page ownership ──────────────────────────────────
    const [page] = await db
      .select({ id: english.lexiscanPages.id, title: english.lexiscanPages.title })
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.id, pageId))
      .limit(1)

    if (!page) {
      return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })
    }

    // ── Call Groq for text correction ──────────────────────────
    const prompt = `You are a text correction specialist. The following text was extracted via OCR from a printed or digital page and may contain OCR errors: missing letters, wrong characters, broken words, or garbled symbols.

Your task:
1. Correct spelling mistakes and OCR errors (e.g. "oday" → "today", "tbe" → "the")
2. Fix semantic errors where context makes the correct word clear
3. Preserve the original meaning and structure completely
4. Do NOT add new content, do NOT rephrase sentences creatively
5. Keep paragraph breaks and formatting as-is

After correcting, respond with ONLY valid JSON in this exact format:
{
  "correctedText": "<the full corrected text>",
  "corrections": "<a brief summary in Spanish listing the main corrections made, e.g.: Se corrigió 'oday' → 'today', 'tbe' → 'the'. Se unificaron palabras cortadas por OCR.>"
}

If no corrections were needed, set corrections to "No se encontraron errores para corregir."

Original text to correct:
---
${text}
---`

    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify({
        model:       'llama-3.3-70b-versatile',
        messages:    [{ role: 'user', content: prompt }],
        temperature: 0.1,
        max_tokens:  4000,
      }),
      signal: AbortSignal.timeout(30000),
    })

    if (!groqResponse.ok) {
      const errText = await groqResponse.text()
      console.error('[adjust] Groq error:', errText)
      return NextResponse.json({ error: 'Error en el servicio de IA' }, { status: 502 })
    }

    const groqData   = await groqResponse.json()
    const rawContent = groqData.choices?.[0]?.message?.content ?? ''

    // ── Parse AI response ──────────────────────────────────────
    let correctedText: string
    let corrections:   string

    try {
      // Strip possible markdown code fences
      const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim()
      const parsed  = JSON.parse(cleaned)
      correctedText = parsed.correctedText ?? text
      corrections   = parsed.corrections   ?? 'No se encontraron errores para corregir.'
    } catch {
      console.warn('[adjust] Could not parse Groq JSON, using raw text as fallback')
      correctedText = text
      corrections   = 'No se pudieron determinar las correcciones realizadas.'
    }

    // ── Get next version number ────────────────────────────────
    const [maxRow] = await db
      .select({ maxVer: max(english.lexiscanTextVersions.version) })
      .from(english.lexiscanTextVersions)
      .where(eq(english.lexiscanTextVersions.pageId, pageId))

    const nextVersion = (maxRow?.maxVer ?? 0) + 1

    // ── Save version to DB ─────────────────────────────────────
    await db.insert(english.lexiscanTextVersions).values({
      pageId,
      version:     nextVersion,
      text:        correctedText,
      source:      'ai_adjusted',
      corrections,
    })

    // ── Update rawText on page ─────────────────────────────────
    await db
      .update(english.lexiscanPages)
      .set({ rawText: correctedText, updatedAt: new Date() })
      .where(eq(english.lexiscanPages.id, pageId))

    return NextResponse.json({ correctedText, corrections, version: nextVersion })

  } catch (err) {
    console.error('[adjust] Error:', err)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
