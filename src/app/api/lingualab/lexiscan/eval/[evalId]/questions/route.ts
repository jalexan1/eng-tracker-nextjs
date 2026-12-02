/**
 * GET /api/lingualab/lexiscan/eval/[evalId]/questions
 * Devuelve las preguntas de una evaluación LexiScan (sin respuestas correctas).
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { eq, and }                   from 'drizzle-orm'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ evalId: string }> },
) {
  const { evalId } = await params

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

  const [evaluation] = await db
    .select()
    .from(english.lexiscanEvaluations)
    .where(and(
      eq(english.lexiscanEvaluations.id,     evalId),
      eq(english.lexiscanEvaluations.userId, user.id),
    ))
    .limit(1)

  if (!evaluation) {
    return NextResponse.json({ error: 'Evaluación no encontrada' }, { status: 404 })
  }

  const questions = await db
    .select({
      id:             english.lexiscanEvaluationQuestions.id,
      questionNumber: english.lexiscanEvaluationQuestions.questionNumber,
      questionType:   english.lexiscanEvaluationQuestions.questionType,
      questionText:   english.lexiscanEvaluationQuestions.questionText,
      options:        english.lexiscanEvaluationQuestions.options,
      answeredAt:     english.lexiscanEvaluationQuestions.answeredAt,
    })
    .from(english.lexiscanEvaluationQuestions)
    .where(eq(english.lexiscanEvaluationQuestions.evaluationId, evalId))
    .orderBy(english.lexiscanEvaluationQuestions.questionNumber)

  return NextResponse.json({ questions, total: questions.length })
}
