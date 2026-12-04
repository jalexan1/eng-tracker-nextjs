'use client'

import { useState, useEffect, useCallback } from 'react'

interface UsuarioRow {
  id: string
  email: string
  fullName?: string
  role: string
  createdAt?: string
}

export default function UsuariosPage() {
  const [usuarios, setUsuarios] = useState<UsuarioRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Form state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState('Estudiante')
  const [creating, setCreating] = useState(false)
  const [createMsg, setCreateMsg] = useState('')
  const [createError, setCreateError] = useState('')

  const fetchUsuarios = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/sistema/usuarios')
      if (!res.ok) { setError('No se pudo cargar la lista de usuarios'); return }
      const data = await res.json() as { users?: UsuarioRow[] }
      setUsuarios(data.users ?? [])
    } catch {
      setError('Error de red al cargar usuarios')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchUsuarios() }, [fetchUsuarios])

  async function handleCrear(e: React.FormEvent) {
    e.preventDefault()
    setCreateMsg('')
    setCreateError('')
    if (!email || !password) { setCreateError('Email y contraseña son requeridos'); return }
    setCreating(true)
    try {
      const res = await fetch('/api/sistema/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, fullName, role }),
      })
      const data = await res.json() as { user?: UsuarioRow; error?: string }
      if (!res.ok) { setCreateError(data.error ?? 'Error al crear usuario'); return }
      setCreateMsg(`✓ Usuario ${data.user?.email ?? email} creado correctamente`)
      setEmail(''); setPassword(''); setFullName(''); setRole('Estudiante')
      fetchUsuarios()
    } catch {
      setCreateError('Error de red al crear usuario')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Usuarios</h1>
        <p className="text-sm text-gray-400 mt-1">Gestión de usuarios registrados en la plataforma</p>
      </div>

      {/* Tabla */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Listado de usuarios</h2>
          <button
            onClick={fetchUsuarios}
            className="text-xs text-gray-500 hover:text-indigo-300 transition-colors"
          >
            ↻ Actualizar
          </button>
        </div>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="px-5 py-6 text-sm text-gray-500">Cargando…</div>
          ) : error ? (
            <div className="px-5 py-6 text-sm text-red-400">{error}</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Nombre</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Rol</th>
                  <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Registrado</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((u) => (
                  <tr key={u.id} className="border-b border-border/50 hover:bg-white/2 transition-colors">
                    <td className="px-5 py-3 text-white font-medium">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-indigo-600/30 flex items-center justify-center text-xs text-indigo-300 font-bold">
                          {(u.fullName ?? u.email)?.[0]?.toUpperCase() ?? 'U'}
                        </div>
                        <span>{u.fullName ?? u.email?.split('@')[0] ?? '—'}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-gray-400">{u.email}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                        u.role === 'Administrador'
                          ? 'bg-purple-500/15 text-purple-300'
                          : 'bg-blue-500/15 text-blue-300'
                      }`}>
                        {u.role === 'Administrador' ? '🔐' : '📚'} {u.role}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-gray-500 text-xs">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString('es-CO') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-5 py-3 text-xs text-gray-600 border-t border-border">
          Para listar todos los usuarios se requiere <code className="text-gray-500">SUPABASE_SERVICE_ROLE_KEY</code> en variables de entorno.
        </div>
      </div>

      {/* Formulario crear usuario */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Crear nuevo usuario</h2>
        <form onSubmit={handleCrear} noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                required
                className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Contraseña inicial</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nombre completo</label>
              <input
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Nombre del estudiante"
                className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Rol</label>
              <select
                value={role}
                onChange={e => setRole(e.target.value)}
                className="w-full bg-[#1a1f2e] border border-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="Estudiante">Estudiante</option>
                <option value="Administrador">Administrador</option>
              </select>
            </div>
          </div>

          {createError && (
            <p className="mt-3 text-xs text-red-400">{createError}</p>
          )}
          {createMsg && (
            <p className="mt-3 text-xs text-green-400">{createMsg}</p>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded-lg transition-colors"
            >
              {creating ? 'Creando…' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
