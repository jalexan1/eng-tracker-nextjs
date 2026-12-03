/**
 * PATCH  /api/lingualab/lexiscan/admin/pages/[pageId]
 * UPDATE: title, bookName, pageNumber, status
 *
 * DELETE /api/lingualab/lexiscan/admin/pages/[pageId]
 * DELETE en cascada: preguntas → evaluaciones → versiones → verbos → oraciones → página
 *
 * API EXCLUSIVA admin — no compartida con vista del alumno.
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { eq, and, inArray }          from 'drizzle-orm'

type Params = { params: Promise<{ pageId: string }> }

async function getUser() {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
  )
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

async function findPage(pageId: string, userId: string) {
  const [row] = await db
    .select({ id: english.lexiscanPages.id })
    .from(english.lexiscanPages)
    .where(and(
      eq(english.lexiscanPages.id,     pageId),
      eq(english.lexiscanPages.userId, userId),
    ))
    .limit(1)
  return row ?? null
}

// ── PATCH — actualizar metadatos ────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getUser()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    if (!await findPage(pageId, user.id))
      return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    const body = await req.json() as {
      title?:      string | null
      bookName?:   string | null
      pageNumber?: number | null
      status?:     'processing' | 'ready' | 'error'
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if ('title'      in body) updates.title      = body.title      ?? null
    if ('bookName'   in body) updates.bookName   = body.bookName   ?? null
    if ('pageNumber' in body) updates.pageNumber = body.pageNumber ?? null
    if ('status'     in body && body.status) updates.status = body.status

    await db
      .update(english.lexiscanPages)
      .set(updates)
      .where(eq(english.lexiscanPages.id, pageId))

    const [updated] = await db
      .select()
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.id, pageId))
      .limit(1)

    // Serializar fechas para el cliente
    const page = updated ? {
      ...updated,
      createdAt: updated.createdAt instanceof Date ? updated.createdAt.toISOString() : String(updated.createdAt ?? ''),
      updatedAt: updated.updatedAt instanceof Date ? updated.updatedAt.toISOString() : String(updated.updatedAt ?? ''),
    } : null
    return NextResponse.json({ page })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[admin/pages/[id]] PATCH error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ── DELETE — cascada completa ───────────────────────────────────────────────
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getUser()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    if (!await findPage(pageId, user.id))
      return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    // 1. Obtener IDs de evaluaciones para borrar preguntas
    const evals = await db
      .select({ id: english.lexiscanEvaluations.id })
      .from(english.lexiscanEvaluations)
      .where(eq(english.lexiscanEvaluations.pageId, pageId))

    if (evals.length > 0) {
      const evalIds = evals.map(e => e.id)
      // 2. Borrar preguntas de evaluación
      await db
        .delete(english.lexiscanEvaluationQuestions)
        .where(inArray(english.lexiscanEvaluationQuestions.evaluationId, evalIds))
      // 3. Borrar evaluaciones
      await db
        .delete(english.lexiscanEvaluations)
        .where(inArray(english.lexiscanEvaluations.id, evalIds))
    }

    // 4. Borrar versiones de texto
    await db
      .delete(english.lexiscanTextVersions)
      .where(eq(english.lexiscanTextVersions.pageId, pageId))

    // 5. Borrar verbos
    await db
      .delete(english.lexiscanVerbs)
      .where(eq(english.lexiscanVerbs.pageId, pageId))

    // 6. Borrar oraciones
    await db
      .delete(english.lexiscanSentences)
      .where(eq(english.lexiscanSentences.pageId, pageId))

    // 7. Borrar la página
    await db
      .delete(english.lexiscanPages)
      .where(eq(english.lexiscanPages.id, pageId))

    return NextResponse.json({ deleted: true, pageId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[admin/pages/[id]] DELETE error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
