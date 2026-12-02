import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, shared } from '@lib/db'
import { eq, and } from 'drizzle-orm'

// ── GET /api/sistema/permisos ─────────────────────────────────────────────────
// Devuelve todos los permisos de roles × módulos.
export async function GET(_req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const [roles, modules, perms] = await Promise.all([
    db.select().from(shared.roles),
    db.select().from(shared.modules).orderBy(shared.modules.sortOrder),
    db.select().from(shared.rolePermissions),
  ])

  return NextResponse.json({ roles, modules, perms })
}

// ── POST /api/sistema/permisos ────────────────────────────────────────────────
// Guarda una matriz completa de permisos.
// Body: { perms: Array<{ roleId: number; moduleKey: string; hasAccess: boolean }> }
export async function POST(req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json() as {
    perms?: Array<{ roleId: number; moduleKey: string; hasAccess: boolean }>
  }

  if (!Array.isArray(body.perms) || body.perms.length === 0) {
    return NextResponse.json({ error: 'Permisos inválidos' }, { status: 400 })
  }

  // Upsert cada permiso
  for (const p of body.perms) {
    await db
      .insert(shared.rolePermissions)
      .values({
        roleId:    p.roleId,
        moduleKey: p.moduleKey,
        hasAccess: p.hasAccess,
        updatedBy: user.id,
      })
      .onConflictDoUpdate({
        target: [shared.rolePermissions.roleId, shared.rolePermissions.moduleKey],
        set: {
          hasAccess: p.hasAccess,
          updatedAt: new Date(),
          updatedBy: user.id,
        },
      })
  }

  return NextResponse.json({ ok: true })
}
