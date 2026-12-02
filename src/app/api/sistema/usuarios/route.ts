import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// ── GET /api/sistema/usuarios ─────────────────────────────────────────────────
export async function GET(_req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Con service role key se puede listar usuarios; aquí retornamos el usuario actual
  // como demostración. En producción usar supabase-admin con SERVICE_ROLE_KEY.
  return NextResponse.json({
    users: [{
      id:        user.id,
      email:     user.email,
      createdAt: user.created_at,
      role:      'Administrador',
    }],
  })
}

// ── POST /api/sistema/usuarios ────────────────────────────────────────────────
// Crea un nuevo usuario via Supabase Admin API.
export async function POST(req: NextRequest) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json() as { email?: string; password?: string; fullName?: string; role?: string }
  const { email, password, fullName } = body

  if (!email || !password) {
    return NextResponse.json({ error: 'Email y contraseña son requeridos' }, { status: 400 })
  }

  // Usar la Admin API de Supabase con SERVICE_ROLE_KEY
  const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Configuración del servidor incompleta' }, { status: 500 })
  }

  const adminRes = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName ?? '' },
      }),
    }
  )

  if (!adminRes.ok) {
    const err = await adminRes.json() as { message?: string }
    return NextResponse.json({ error: err.message ?? 'Error al crear usuario' }, { status: adminRes.status })
  }

  const newUser = await adminRes.json() as { id: string; email: string }
  return NextResponse.json({ user: newUser }, { status: 201 })
}
