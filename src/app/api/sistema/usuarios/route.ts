import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// ── helpers ───────────────────────────────────────────────────────────────────
function getServiceRoleKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? null
}

async function requireAuth() {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll() } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// ── GET /api/sistema/usuarios ─────────────────────────────────────────────────
export async function GET(_req: NextRequest) {
  const user = await requireAuth()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const SERVICE_ROLE_KEY = getServiceRoleKey()

  // Sin service_role_key solo podemos retornar el usuario actual
  if (!SERVICE_ROLE_KEY) {
    return NextResponse.json({
      users: [{
        id:        user.id,
        email:     user.email,
        fullName:  user.user_metadata?.full_name ?? '',
        createdAt: user.created_at,
        role:      'Administrador',
      }],
      warning: 'SUPABASE_SERVICE_ROLE_KEY no configurada — mostrando solo el usuario actual',
    })
  }

  // Con service_role_key listamos todos los usuarios vía Admin API
  const adminRes = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=100`,
    {
      headers: {
        'apikey': SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      },
    }
  )

  if (!adminRes.ok) {
    // Fallback: retornar al menos el usuario actual
    return NextResponse.json({
      users: [{
        id:        user.id,
        email:     user.email,
        fullName:  user.user_metadata?.full_name ?? '',
        createdAt: user.created_at,
        role:      'Administrador',
      }],
    })
  }

  const data = await adminRes.json() as { users?: Array<{
    id: string
    email: string
    created_at: string
    user_metadata?: { full_name?: string; role?: string }
    app_metadata?: { role?: string }
  }> }

  const users = (data.users ?? []).map(u => ({
    id:        u.id,
    email:     u.email,
    fullName:  u.user_metadata?.full_name ?? '',
    createdAt: u.created_at,
    role:      u.user_metadata?.role ?? u.app_metadata?.role ?? 'Estudiante',
  }))

  return NextResponse.json({ users })
}

// ── POST /api/sistema/usuarios ────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const user = await requireAuth()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const SERVICE_ROLE_KEY = getServiceRoleKey()
  if (!SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY no configurada en el servidor' }, { status: 500 })
  }

  const body = await req.json() as { email?: string; password?: string; fullName?: string; role?: string }
  const { email, password, fullName, role } = body

  if (!email || !password) {
    return NextResponse.json({ error: 'Email y contraseña son requeridos' }, { status: 400 })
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
        user_metadata: {
          full_name: fullName ?? '',
          role: role ?? 'Estudiante',
        },
      }),
    }
  )

  const resBody = await adminRes.json() as {
    id?: string
    email?: string
    message?: string
    msg?: string
    code?: string
  }

  if (!adminRes.ok) {
    // 422 = usuario ya existe
    if (adminRes.status === 422) {
      return NextResponse.json(
        { error: `El email ${email} ya está registrado en el sistema` },
        { status: 422 }
      )
    }
    return NextResponse.json(
      { error: resBody.message ?? resBody.msg ?? 'Error al crear usuario' },
      { status: adminRes.status }
    )
  }

  return NextResponse.json(
    { user: { id: resBody.id, email: resBody.email } },
    { status: 201 }
  )
}
