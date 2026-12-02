/**
 * POST /api/lingualab/lexiscan/eval/[evalId]/answer
 * Recibe la respuesta del estudiante, la califica con IA y actualiza la DB.
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { eq, and }                   from 'drizzle-orm'

export const maxDuration = 30

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ evalId: string }> },
) {
  const { evalId } = await params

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

  const groqKey = process.env.GROQ_API_KEY
  if (!groqKey) {
    return NextResponse.json({ error: 'Servicio de IA no disponible' }, { status: 503 })
  }

  const { questionId, studentAnswer } = await req.json() as {
    questionId: string
    studentAnswer: string
  }

  if (!questionId || studentAnswer === undefined) {
    return NextResponse.json({ error: 'questionId y studentAnswer son requeridos' }, { status: 400 })
  }

  // ── Cargar evaluación + pregunta ───────────────────────────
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

  const [question] = await db
    .select()
    .from(english.lexiscanEvaluationQuestions)
    .where(and(
      eq(english.lexiscanEvaluationQuestions.id,           questionId),
      eq(english.lexiscanEvaluationQuestions.evaluationId, evalId),
    ))
    .limit(1)

  if (!question) {
    return NextResponse.json({ error: 'Pregunta no encontrada' }, { status: 404 })
  }

  // ── Calificación con IA ────────────────────────────────────
  const prompt = `You are an English language teacher grading a student's answer.

Question (${question.questionType}): ${question.questionText}
Correct Answer: ${question.correctAnswer}
Student Answer: ${studentAnswer}

Grade the student's answer. Be somewhat lenient with minor spelling variations but strict on grammar concepts.

Return ONLY a JSON object (no markdown):
{
  "isCorrect": true,
  "grade": "correct",
  "feedback": "Great job! 'Went' is the correct past tense of 'go'."
}

Rules:
- isCorrect: boolean
- grade: "correct" | "partial" | "incorrect"
- feedback: 1-2 sentences in English, helpful and encouraging
- For open_ended, grade based on grammar accuracy and understanding shown`

  let isCorrect  = false
  let gradeLabel = 'incorrect'
  let gradeScore = 0
  let feedback   = ''

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${groqKey}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify({
        model:       'llama-3.3-70b-versatile',
        messages:    [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens:  300,
      }),
      signal: AbortSignal.timeout(25000),
    })

    if (groqRes.ok) {
      const aiData  = await groqRes.json()
      const content = (aiData.choices?.[0]?.message?.content as string) ?? '{}'
      const clean   = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim()
      try {
        const parsed = JSON.parse(clean)
        isCorrect    = parsed.isCorrect === true
        gradeLabel   = parsed.grade ?? (isCorrect ? 'correct' : 'incorrect')
        feedback     = parsed.feedback ?? ''
      } catch {
        // Fallback: comparación simple
        isCorrect  = studentAnswer.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
        gradeLabel = isCorrect ? 'correct' : 'incorrect'
        feedback   = isCorrect ? 'Correct!' : `The correct answer is: ${question.correctAnswer}`
      }
    }
  } catch {
    // Fallback sin IA
    isCorrect  = studentAnswer.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase()
    gradeLabel = isCorrect ? 'correct' : 'incorrect'
    feedback   = isCorrect ? 'Correct!' : `The correct answer is: ${question.correctAnswer}`
  }

  gradeScore = gradeLabel === 'correct' ? 100 : gradeLabel === 'partial' ? 50 : 0

  // ── Guardar respuesta ──────────────────────────────────────
  await db
    .update(english.lexiscanEvaluationQuestions)
    .set({
      studentAnswer,
      aiGrade:    gradeScore,
      aiFeedback: feedback,
      isCorrect,
      answeredAt: new Date(),
    })
    .where(eq(english.lexiscanEvaluationQuestions.id, questionId))

  // ── Verificar si evaluación completada ─────────────────────
  const allQuestions = await db
    .select()
    .from(english.lexiscanEvaluationQuestions)
    .where(eq(english.lexiscanEvaluationQuestions.evaluationId, evalId))

  const answeredCount = allQuestions.filter((q) => q.answeredAt !== null).length
  const correctCount  = allQuestions.filter((q) => q.isCorrect === true).length
  const isComplete    = answeredCount >= allQuestions.length

  if (isComplete) {
    const scorePercentage = Math.round((correctCount / allQuestions.length) * 100)
    await db
      .update(english.lexiscanEvaluations)
      .set({
        status:          'completed',
        scorePercentage,
        correctCount,
        completedAt:     new Date(),
      })
      .where(eq(english.lexiscanEvaluations.id, evalId))
  }

  return NextResponse.json({
    isCorrect,
    grade:         gradeLabel,
    feedback,
    correctAnswer: isCorrect ? undefined : question.correctAnswer,
    isEvalComplete:  isComplete,
    answeredCount,
    totalQuestions:  allQuestions.length,
  })
}
