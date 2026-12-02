import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export const metadata = { title: 'Roles — Sistema' }

// Roles predefinidos del sistema
const SYSTEM_ROLES = [
  {
    name: 'Administrador',
    description: 'Acceso completo a todos los módulos y funciones de la plataforma.',
    icon: '🔐',
    color: 'purple',
    users: 1,
  },
  {
    name: 'Estudiante',
    description: 'Acceso a los módulos de aprendizaje habilitados por el administrador.',
    icon: '🎓',
    color: 'blue',
    users: 0,
  },
]

export default async function RolesPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Roles</h1>
        <p className="text-sm text-gray-400 mt-1">
          Define los roles del sistema y los usuarios asignados a cada uno.
          Los permisos de acceso por módulo se configuran en la sección <strong className="text-gray-300">Permisos</strong>.
        </p>
      </div>

      {/* Roles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {SYSTEM_ROLES.map((role) => (
          <div key={role.name} className="bg-surface border border-border rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl ${
                  role.color === 'purple' ? 'bg-purple-500/15' : 'bg-blue-500/15'
                }`}>
                  {role.icon}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">{role.name}</h3>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    role.color === 'purple'
                      ? 'bg-purple-500/15 text-purple-300'
                      : 'bg-blue-500/15 text-blue-300'
                  }`}>
                    {role.users} usuario{role.users !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
              <button className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">
                Editar
              </button>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">{role.description}</p>
            <div className="pt-2 border-t border-border flex gap-2">
              <button className="text-xs text-gray-500 hover:text-white transition-colors">
                👤 Asignar usuarios
              </button>
              <span className="text-gray-700">·</span>
              <button className="text-xs text-gray-500 hover:text-white transition-colors">
                🛡️ Ver permisos
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Crear nuevo rol */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Crear nuevo rol</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nombre del rol</label>
            <input
              type="text"
              placeholder="Ej: Tutor, Coordinador..."
              className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Descripción</label>
            <input
              type="text"
              placeholder="Descripción corta del rol..."
              className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors">
            Crear rol
          </button>
        </div>
      </div>

      {/* Nota informativa */}
      <div className="bg-blue-500/5 border border-blue-500/20 rounded-xl p-4">
        <p className="text-xs text-blue-400">
          <strong>ℹ️ Nota:</strong> Los roles <strong>Administrador</strong> y <strong>Estudiante</strong> son roles
          base del sistema y no pueden eliminarse. Puedes crear roles adicionales según las necesidades de tu institución.
          Recuerda configurar los permisos de módulo para cada rol en la sección <strong>Permisos</strong>.
        </p>
      </div>
    </div>
  )
}
