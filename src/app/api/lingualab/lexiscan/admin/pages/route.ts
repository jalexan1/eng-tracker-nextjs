/**
 * GET /api/lingualab/lexiscan/admin/pages
 *
 * API EXCLUSIVA del módulo admin — NO compartida con la vista del alumno.
 * Retorna TODOS los registros del usuario con todos los datos relacionados:
 *   - Conteo de verbos, oraciones, evaluaciones
 *   - Historial completo de versiones de texto
 *   - Datos de auditoría: createdAt, updatedAt, userId
 */
import { NextResponse }       from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies }            from 'next/headers'
import { db, english }        from '@/lib/db'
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

    // ── 1. Todos los registros sin filtro de status ────────────────────────
    const pages = await db
      .select()
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.userId, user.id))
      .orderBy(desc(english.lexiscanPages.createdAt))

    if (pages.length === 0) return NextResponse.json({ pages: [], total: 0 })

    const pageIds = pages.map((p) => p.id)

    // ── 2. Conteos relacionados ────────────────────────────────────────────
    const [verbCounts, sentenceCounts, evalData, textVersions] = await Promise.all([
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
        pageId:          english.lexiscanEvaluations.pageId,
        count:           sql<number>`cast(count(*) as int)`,
        latestScore:     sql<number | null>`max(${english.lexiscanEvaluations.scorePercentage})`,
        latestStatus:    sql<string>`(array_agg(${english.lexiscanEvaluations.status} order by ${english.lexiscanEvaluations.createdAt} desc))[1]`,
      })
      .from(english.lexiscanEvaluations)
      .where(inArray(english.lexiscanEvaluations.pageId, pageIds))
      .groupBy(english.lexiscanEvaluations.pageId),

      // Versiones de texto — todas para poder mostrar historial
      db.select({
        pageId:    english.lexiscanTextVersions.pageId,
        version:   english.lexiscanTextVersions.version,
        source:    english.lexiscanTextVersions.source,
        createdAt: english.lexiscanTextVersions.createdAt,
      })
      .from(english.lexiscanTextVersions)
      .where(inArray(english.lexiscanTextVersions.pageId, pageIds))
      .orderBy(desc(english.lexiscanTextVersions.version)),
    ])

    // ── 3. Mapas auxiliares ────────────────────────────────────────────────
    const verbMap    = new Map(verbCounts.map(r => [r.pageId, r.count]))
    const sentMap    = new Map(sentenceCounts.map(r => [r.pageId, r.count]))
    const evalMap    = new Map(evalData.map(r => [r.pageId, r]))

    // Agrupar versiones por página
    const versionsMap = new Map<string, { version: number; source: string; createdAt: Date }[]>()
    for (const v of textVersions) {
      const arr = versionsMap.get(v.pageId) ?? []
      arr.push({ version: v.version, source: v.source, createdAt: v.createdAt })
      versionsMap.set(v.pageId, arr)
    }

    // ── 4. Resultado enriquecido ───────────────────────────────────────────
    const result = pages.map((p) => {
      const versions   = versionsMap.get(p.id) ?? []
      const latestVer  = versions[0] ?? null
      const eval_      = evalMap.get(p.id)

      return {
        // Identificadores
        id:             p.id,
        userId:         p.userId,
        // Metadatos editables
        title:          p.title,
        bookName:       p.bookName,
        pageNumber:     p.pageNumber,
        // Estado
        status:         p.status,
        errorMessage:   p.errorMessage,
        // Auditoría (serializar a string — Drizzle devuelve Date objects)
        createdAt:      p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt ?? ''),
        updatedAt:      p.updatedAt instanceof Date ? p.updatedAt.toISOString() : String(p.updatedAt ?? ''),
        // Imagen y texto
        imageUrl:       p.imageUrl,
        rawTextPreview: p.rawText ? p.rawText.slice(0, 120) + (p.rawText.length > 120 ? '…' : '') : null,
        // Versiones de texto
        versionCount:   versions.length,
        latestVersion:  latestVer ? latestVer.version  : 0,
        latestSource:   latestVer ? latestVer.source    : null,
        latestVersionAt: latestVer?.createdAt instanceof Date ? latestVer.createdAt.toISOString() : (latestVer?.createdAt ?? null),
        // Conteos de contenido
        verbCount:      verbMap.get(p.id)    ?? 0,
        sentenceCount:  sentMap.get(p.id)    ?? 0,
        // Evaluación
        evalCount:      eval_ ? eval_.count : 0,
        evalScore:      eval_ ? eval_.latestScore : null,
        evalStatus:     eval_ ? eval_.latestStatus : null,
      }
    })

    return NextResponse.json({ pages: result, total: result.length })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[admin/pages] GET error:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
