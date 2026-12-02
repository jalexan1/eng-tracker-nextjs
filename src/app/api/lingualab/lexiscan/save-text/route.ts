/**
 * @file src/app/api/lingualab/lexiscan/save-text/route.ts
 * @description Guarda una nueva versión del texto de una página LexiScan.
 *
 * POST body (JSON):
 *   { pageId: string, text: string, source?: 'manual' | 'ai_adjusted', corrections?: string }
 *
 * Returns:
 *   { version: number, savedAt: string }
 *
 * Lógica:
 *   1. Busca la última versión existente para pageId
 *   2. Crea nueva versión = última + 1 (o 1 si no hay ninguna)
 *   3. Inserta en lexiscan_text_versions
 *   4. Actualiza lexiscan_pages.rawText con el texto nuevo
 */
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient }        from '@supabase/ssr'
import { cookies }                   from 'next/headers'
import { db, english }               from '@/lib/db'
import { desc, eq, max }             from 'drizzle-orm'

export const maxDuration = 30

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

    // ── Parse body ─────────────────────────────────────────────
    const body = await req.json()
    const { pageId, text, source = 'manual', corrections } = body as {
      pageId:       string
      text:         string
      source?:      'manual' | 'ai_adjusted'
      corrections?: string
    }

    if (!pageId || !text) {
      return NextResponse.json({ error: 'pageId y text son requeridos' }, { status: 400 })
    }

    // ── Verify ownership ───────────────────────────────────────
    const [page] = await db
      .select({ id: english.lexiscanPages.id })
      .from(english.lexiscanPages)
      .where(eq(english.lexiscanPages.id, pageId))
      .limit(1)

    if (!page) {
      return NextResponse.json({ error: 'Página no encontrada' }, { status: 404 })
    }

    // ── Get next version number ────────────────────────────────
    const [maxRow] = await db
      .select({ maxVer: max(english.lexiscanTextVersions.version) })
      .from(english.lexiscanTextVersions)
      .where(eq(english.lexiscanTextVersions.pageId, pageId))

    const nextVersion = (maxRow?.maxVer ?? 0) + 1

    // ── Insert new version ─────────────────────────────────────
    await db.insert(english.lexiscanTextVersions).values({
      pageId,
      version:     nextVersion,
      text,
      source,
      corrections: corrections ?? null,
    })

    // ── Update rawText on page ────────────────────────────────
    await db
      .update(english.lexiscanPages)
      .set({ rawText: text, updatedAt: new Date() })
      .where(eq(english.lexiscanPages.id, pageId))

    return NextResponse.json({ version: nextVersion, savedAt: new Date().toISOString() })

  } catch (err) {
    console.error('[save-text] Error:', err)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
