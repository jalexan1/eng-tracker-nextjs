import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export const metadata = { title: 'Usuarios — Sistema' }

export default async function UsuariosPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Obtiene lista de usuarios desde auth.users via admin API
  // En producción esto se haría con service_role desde una API route
  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Usuarios</h1>
        <p className="text-sm text-gray-400 mt-1">Gestión de usuarios registrados en la plataforma</p>
      </div>

      {/* Acciones */}
      <div className="flex gap-3">
        <button className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors">
          <span>➕</span> Crear Usuario
        </button>
      </div>

      {/* Tabla placeholder */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-white">Listado de usuarios</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Nombre</th>
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Email</th>
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Rol</th>
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Estado</th>
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Registrado</th>
                <th className="px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {/* Usuario actual como demo */}
              <tr className="border-b border-border/50 hover:bg-white/2 transition-colors">
                <td className="px-5 py-3 text-white font-medium">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-indigo-600/30 flex items-center justify-center text-xs text-indigo-300 font-bold">
                      {user.email?.[0]?.toUpperCase() ?? 'U'}
                    </div>
                    <span>{user.email?.split('@')[0] ?? '—'}</span>
                  </div>
                </td>
                <td className="px-5 py-3 text-gray-400">{user.email}</td>
                <td className="px-5 py-3">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-purple-500/15 text-purple-300 font-medium">
                    🔐 Administrador
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-500/15 text-green-300 font-medium">
                    ● Activo
                  </span>
                </td>
                <td className="px-5 py-3 text-gray-500 text-xs">
                  {user.created_at ? new Date(user.created_at).toLocaleDateString('es-CO') : '—'}
                </td>
                <td className="px-5 py-3">
                  <button className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">Editar</button>
                </td>
              </tr>
              {/* Más usuarios se cargan dinámicamente */}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 text-xs text-gray-600 border-t border-border">
          Para gestionar todos los usuarios registrados, se requiere acceso con service_role key desde el servidor.
        </div>
      </div>

      {/* Formulario crear usuario */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Crear nuevo usuario</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Email</label>
            <input
              type="email"
              placeholder="correo@ejemplo.com"
              className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Contraseña inicial</label>
            <input
              type="password"
              placeholder="••••••••"
              className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nombre completo</label>
            <input
              type="text"
              placeholder="Nombre del estudiante"
              className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Rol</label>
            <select className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500">
              <option value="Estudiante">Estudiante</option>
              <option value="Administrador">Administrador</option>
            </select>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors">
            Crear usuario
          </button>
        </div>
      </div>
    </div>
  )
}
