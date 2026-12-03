/**
 * GET /api/lingualab/lexiscan/pages
 * Lista todas las páginas LexiScan del usuario autenticado,
 * incluyendo conteo de verbos, frases y si tiene evaluación.
 */
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, english } from '@/lib/db'
import { eq, sql } from 'drizzle-orm'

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

    // Páginas del usuario
    const pages = await db
      .select()
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.userId, user.id))
      .orderBy(sql`${english.lexiscanPages.createdAt} DESC`)

    if (pages.length === 0) return NextResponse.json({ pages: [] })

    const pageIds = pages.map((p) => p.id)

    // Conteo de verbos por página
    const verbCounts = await db
      .select({
        pageId: english.lexiscanVerbs.pageId,
        count:  sql<number>`cast(count(*) as int)`,
      })
      .from(english.lexiscanVerbs)
      .where(sql`${english.lexiscanVerbs.pageId} = ANY(ARRAY[${sql.join(pageIds.map(id => sql`${id}::uuid`), sql`, `)}])`)
      .groupBy(english.lexiscanVerbs.pageId)

    // Conteo de frases por página
    const sentenceCounts = await db
      .select({
        pageId: english.lexiscanSentences.pageId,
        count:  sql<number>`cast(count(*) as int)`,
      })
      .from(english.lexiscanSentences)
      .where(sql`${english.lexiscanSentences.pageId} = ANY(ARRAY[${sql.join(pageIds.map(id => sql`${id}::uuid`), sql`, `)}])`)
      .groupBy(english.lexiscanSentences.pageId)

    // Evaluaciones por página
    const evaluations = await db
      .select()
      .from(english.lexiscanEvaluations)
      .where(sql`${english.lexiscanEvaluations.pageId} = ANY(ARRAY[${sql.join(pageIds.map(id => sql`${id}::uuid`), sql`, `)}])`)

    // Mapas para lookups O(1)
    const verbMap      = new Map(verbCounts.map(r => [r.pageId, r.count]))
    const sentenceMap  = new Map(sentenceCounts.map(r => [r.pageId, r.count]))
    const evalMap      = new Map(evaluations.map(e => [e.pageId, e]))

    const result = pages.map((p) => ({
      ...p,
      verbCount:     verbMap.get(p.id)     ?? 0,
      sentenceCount: sentenceMap.get(p.id) ?? 0,
      evaluation:    evalMap.get(p.id)     ?? null,
    }))

    return NextResponse.json({ pages: result })
  } catch (err) {
    console.error('[LexiScan/pages] GET error:', err)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
