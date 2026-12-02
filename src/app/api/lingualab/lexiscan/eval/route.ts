/**
 * @file src/app/api/lingualab/lexiscan/eval/route.ts
 * @description Genera una evaluación a partir del contenido de una página LexiScan.
 *
 * POST body (JSON): { pageId: string }
 * Returns: { evaluationId: string }
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { eq, and }                   from 'drizzle-orm'

export const maxDuration = 60

type QuestionType = 'multiple_choice' | 'fill_blank' | 'translation' | 'open_ended'

interface AiQuestion {
  questionNumber: number
  questionType:   QuestionType
  questionText:   string
  options?:       { label: string; value: string }[]
  correctAnswer:  string
}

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

    const GROQ_API_KEY = process.env.GROQ_API_KEY
    if (!GROQ_API_KEY) {
      return NextResponse.json({ error: 'Servicio de IA no disponible' }, { status: 503 })
    }

    // ── Parse body ─────────────────────────────────────────────
    const { pageId } = await req.json() as { pageId: string }
    if (!pageId) {
      return NextResponse.json({ error: 'pageId es requerido' }, { status: 400 })
    }

    // ── Load page + verbs + sentences ──────────────────────────
    const [page] = await db
      .select()
      .from(english.lexiscanPages)
      .where(and(
        eq(english.lexiscanPages.id, pageId),
        eq(english.lexiscanPages.userId, user.id),
      ))
      .limit(1)

    if (!page) {
      return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })
    }

    const verbs     = await db.select().from(english.lexiscanVerbs)
      .where(eq(english.lexiscanVerbs.pageId, pageId))
    const sentences = await db.select().from(english.lexiscanSentences)
      .where(eq(english.lexiscanSentences.pageId, pageId))

    // ── Build AI prompt ────────────────────────────────────────
    const verbsList = verbs
      .map(v => `- ${v.verbBase} (past: ${v.verbPastSimple ?? '?'}, pp: ${v.verbPastParticiple ?? '?'}) — ${v.translationEs ?? ''}`)
      .join('\n') || '(sin verbos)'

    const sentencesList = sentences
      .map(s => `- "${s.sentenceEn}"`)
      .join('\n') || '(sin frases)'

    const prompt = `You are an English language evaluation creator. Based on the following reading page content, create exactly 10 English learning questions.

Page title: ${page.title ?? 'Sin título'}
Book/source: ${page.bookName ?? 'Sin fuente'}

Extracted text:
${page.rawText ?? ''}

Key verbs found:
${verbsList}

Key sentences found:
${sentencesList}

Create 10 questions of MIXED types. Use these types:
- "multiple_choice": question with 4 options (A, B, C, D)
- "fill_blank": fill in the blank sentence
- "translation": translate a sentence from English to Spanish or vice versa
- "open_ended": open-ended comprehension question

Rules:
- Questions must be based ONLY on the text above
- Mix the question types (at least 2 of each type)
- For multiple_choice, provide exactly 4 options as: [{"label":"A","value":"..."}, {"label":"B","value":"..."}, {"label":"C","value":"..."}, {"label":"D","value":"..."}]
- correctAnswer must be the full correct answer text (not just "A")
- Questions should test reading comprehension, vocabulary, and grammar
- Write questions in English

Respond ONLY with valid JSON array:
[
  {
    "questionNumber": 1,
    "questionType": "multiple_choice",
    "questionText": "...",
    "options": [{"label":"A","value":"..."},{"label":"B","value":"..."},{"label":"C","value":"..."},{"label":"D","value":"..."}],
    "correctAnswer": "..."
  },
  ...
]`

    // ── Call Groq ──────────────────────────────────────────────
    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify({
        model:       'llama-3.3-70b-versatile',
        messages:    [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens:  3000,
      }),
      signal: AbortSignal.timeout(30000),
    })

    if (!groqResponse.ok) {
      const errText = await groqResponse.text()
      console.error('[eval] Groq error:', errText)
      return NextResponse.json({ error: 'Error generando preguntas' }, { status: 502 })
    }

    const groqData   = await groqResponse.json()
    const rawContent = groqData.choices?.[0]?.message?.content ?? '[]'

    // ── Parse questions ────────────────────────────────────────
    let questions: AiQuestion[] = []
    try {
      const cleaned = rawContent
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/,     '')
        .trim()
      questions = JSON.parse(cleaned)
    } catch {
      console.error('[eval] Could not parse questions JSON:', rawContent.slice(0, 200))
      return NextResponse.json({ error: 'Error procesando preguntas de la IA' }, { status: 500 })
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return NextResponse.json({ error: 'La IA no generó preguntas válidas' }, { status: 500 })
    }

    // ── Save evaluation to DB ──────────────────────────────────
    const [evaluation] = await db
      .insert(english.lexiscanEvaluations)
      .values({
        userId:         user.id,
        pageId,
        totalQuestions: questions.length,
        status:         'pending',
      })
      .returning({ id: english.lexiscanEvaluations.id })

    // ── Save questions ─────────────────────────────────────────
    await db.insert(english.lexiscanEvaluationQuestions).values(
      questions.map((q) => ({
        evaluationId:   evaluation.id,
        questionNumber: q.questionNumber,
        questionType:   q.questionType,
        questionText:   q.questionText,
        options:        q.options ?? null,
        correctAnswer:  q.correctAnswer,
      }))
    )

    return NextResponse.json({ evaluationId: evaluation.id })

  } catch (err) {
    console.error('[eval] Error:', err)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
