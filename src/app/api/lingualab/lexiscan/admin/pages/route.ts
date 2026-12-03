/**
 * GET  /api/lingualab/lexiscan/admin/pages
 * Lista TODOS los registros de lexiscan_pages del usuario (sin filtros).
 * Para uso exclusivo del módulo Admin CRUD.
 */
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@/lib/db'
import { eq, inArray, sql, desc } from 'drizzle-orm'

export async function GET() {
  try {
    const cookieStore = cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n: string) => cookieStore.get(n)?.value } },
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

    // Todos los registros — sin filtro de status
    const pages = await db
      .select()
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.userId, user.id))
      .orderBy(desc(english.lexiscanPages.createdAt))

    if (pages.length === 0) return NextResponse.json({ pages: [], total: 0 })

    const pageIds = pages.map((p) => p.id)

    const [verbCounts, sentenceCounts, evaluations] = await Promise.all([
      db.select({
        pageId: english.lexiscanVerbs.pageId,
        count:  sql<number>`cast(count(*) as int)`,
      })
      .from(english.lexiscanVerbs)
      .where(inArray(english.lexiscanVerbs.pageId, pageIds))
      .groupBy(english.lexiscanVerbs.pageId),

      db.select({
        pageId: english.lexiscanSentences.pageId,
        count:  sql<number>`cast(count(*) as int)`,
      })
      .from(english.lexiscanSentences)
      .where(inArray(english.lexiscanSentences.pageId, pageIds))
      .groupBy(english.lexiscanSentences.pageId),

      db.select({
        pageId:         english.lexiscanEvaluations.pageId,
        id:             english.lexiscanEvaluations.id,
        status:         english.lexiscanEvaluations.status,
        totalQuestions: english.lexiscanEvaluations.totalQuestions,
        correctCount:   english.lexiscanEvaluations.correctCount,
      })
      .from(english.lexiscanEvaluations)
      .where(inArray(english.lexiscanEvaluations.pageId, pageIds)),
    ])

    const verbMap     = new Map(verbCounts.map(r  => [r.pageId,  r.count]))
    const sentenceMap = new Map(sentenceCounts.map(r => [r.pageId, r.count]))
    const evalMap     = new Map(evaluations.map(e  => [e.pageId,  e]))

    const result = pages.map((p) => ({
      ...p,
      verbCount:     verbMap.get(p.id)     ?? 0,
      sentenceCount: sentenceMap.get(p.id) ?? 0,
      evaluation:    evalMap.get(p.id)     ?? null,
    }))

    return NextResponse.json({ pages: result, total: result.length })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[LexiScan/admin/pages] GET error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
