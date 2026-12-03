/**
 * PATCH  /api/lingualab/lexiscan/admin/pages/[pageId]
 * Actualiza metadatos de una página: title, bookName, pageNumber, status.
 *
 * DELETE /api/lingualab/lexiscan/admin/pages/[pageId]
 * Elimina la página y todos sus datos asociados (cascade manual).
 */
import { NextRequest, NextResponse } from 'next/server'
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

async function findPage(pageId: string, userId: string) {
  const [page] = await db
    .select({ id: english.lexiscanPages.id })
    .from(english.lexiscanPages)
    .where(and(eq(english.lexiscanPages.id, pageId), eq(english.lexiscanPages.userId, userId)))
    .limit(1)
  return page ?? null
}

// ── PATCH — actualizar metadatos ───────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getAuth()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

    const page = await findPage(pageId, user.id)
    if (!page) return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    const body = await req.json() as {
      title?:      string | null
      bookName?:   string | null
      pageNumber?: number | null
      status?:     'processing' | 'ready' | 'error'
    }

    // Solo actualizamos los campos permitidos
    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    }
    if ('title'      in body) updates.title      = body.title      ?? null
    if ('bookName'   in body) updates.bookName   = body.bookName   ?? null
    if ('pageNumber' in body) updates.pageNumber = body.pageNumber ?? null
    if ('status'     in body && body.status)
      updates.status = body.status

    await db
      .update(english.lexiscanPages)
      .set(updates)
      .where(eq(english.lexiscanPages.id, pageId))

    const [updated] = await db
      .select()
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.id, pageId))
      .limit(1)

    return NextResponse.json({ page: updated })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[LexiScan/admin/pages/[id]] PATCH error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ── DELETE — eliminar con cascade ──────────────────────────────────────────
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const { pageId } = await params
    const user = await getAuth()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

    const page = await findPage(pageId, user.id)
    if (!page) return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })

    // Cascade: preguntas → evaluaciones → verbos → frases → página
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
    await db.delete(english.lexiscanTextVersions).where(eq(english.lexiscanTextVersions.pageId, pageId))
    await db.delete(english.lexiscanPages).where(eq(english.lexiscanPages.id, pageId))

    return NextResponse.json({ ok: true, deletedId: pageId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[LexiScan/admin/pages/[id]] DELETE error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
