import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { db, shared } from '@lib/db'

// ── GET /api/sistema/roles ────────────────────────────────────────────────────
export async function GET(_req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const roles = await db.select().from(shared.roles)
  return NextResponse.json({ roles })
}

// ── POST /api/sistema/roles ───────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json() as { name?: string; description?: string }
  if (!body.name) {
    return NextResponse.json({ error: 'El nombre del rol es requerido' }, { status: 400 })
  }

  const [role] = await db.insert(shared.roles).values({
    name:        body.name,
    description: body.description ?? null,
    isDefault:   false,
  }).returning()

  return NextResponse.json({ role }, { status: 201 })
}
