/**
 * GET  /api/lingualab/lexiscan/pages/[pageId]  → detalle completo (verbos + frases + evaluación + preguntas)
 * DELETE /api/lingualab/lexiscan/pages/[pageId] → elimina página y todos sus datos asociados
 */
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@/lib/db'
import { eq, and } from 'drizzle-orm'

type Params = { params: Promise<{ pageId: string }> }

async function getAuth() {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// ── GET ────────────────────────────────────────────────────────────────────
export async function GET(_req: Request, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getAuth()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

    const [page] = await db
      .select()
      .from(english.lexiscanPages)
      .where(and(eq(english.lexiscanPages.id, pageId), eq(english.lexiscanPages.userId, user.id)))
      .limit(1)

    if (!page) return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    const [verbs, sentences, evaluations] = await Promise.all([
      db.select().from(english.lexiscanVerbs).where(eq(english.lexiscanVerbs.pageId, pageId)),
      db.select().from(english.lexiscanSentences).where(eq(english.lexiscanSentences.pageId, pageId)),
      db.select().from(english.lexiscanEvaluations).where(eq(english.lexiscanEvaluations.pageId, pageId)),
    ])

    // Si hay evaluación, traer sus preguntas
    let questions: typeof english.lexiscanEvaluationQuestions.$inferSelect[] = []
    const evaluation = evaluations[0] ?? null
    if (evaluation) {
      questions = await db
        .select()
        .from(english.lexiscanEvaluationQuestions)
        .where(eq(english.lexiscanEvaluationQuestions.evaluationId, evaluation.id))
        .orderBy(english.lexiscanEvaluationQuestions.questionNumber)
    }

    return NextResponse.json({ page, verbs, sentences, evaluation, questions })
  } catch (err) {
    console.error('[LexiScan/pages/[pageId]] GET error:', err)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}

// ── DELETE ─────────────────────────────────────────────────────────────────
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getAuth()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

    // Verificar que la página le pertenece al usuario
    const [page] = await db
      .select({ id: english.lexiscanPages.id })
      .from(english.lexiscanPages)
      .where(and(eq(english.lexiscanPages.id, pageId), eq(english.lexiscanPages.userId, user.id)))
      .limit(1)

    if (!page) return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    // Eliminar en cascade: preguntas → evaluaciones → verbos → frases → página
    const evaluations = await db
      .select({ id: english.lexiscanEvaluations.id })
      .from(english.lexiscanEvaluations)
      .where(eq(english.lexiscanEvaluations.pageId, pageId))

    for (const ev of evaluations) {
      await db
        .delete(english.lexiscanEvaluationQuestions)
        .where(eq(english.lexiscanEvaluationQuestions.evaluationId, ev.id))
    }
    await db.delete(english.lexiscanEvaluations).where(eq(english.lexiscanEvaluations.pageId, pageId))
    await db.delete(english.lexiscanVerbs).where(eq(english.lexiscanVerbs.pageId, pageId))
    await db.delete(english.lexiscanSentences).where(eq(english.lexiscanSentences.pageId, pageId))
    await db.delete(english.lexiscanPages).where(eq(english.lexiscanPages.id, pageId))

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[LexiScan/pages/[pageId]] DELETE error:', err)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
