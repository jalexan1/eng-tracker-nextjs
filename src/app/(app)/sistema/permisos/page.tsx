import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export const metadata = { title: 'Permisos — Sistema' }

// Módulos de la plataforma con su sección
const MODULES = [
  // Módulo Administrador
  { key: 'bbc_learning',       label: 'BBC Learning',      section: 'Módulo Administrador', icon: '📺' },
  { key: 'flashcards',         label: 'Flashcards',         section: 'Módulo Administrador', icon: '🃏' },
  { key: 'verbos_irregulares', label: 'Verbos Irregulares', section: 'Módulo Administrador', icon: '📚' },
  { key: 'asistente_ia',       label: 'Asistente IA',       section: 'Módulo Administrador', icon: '🤖' },
  { key: 'videos',             label: 'Videos',             section: 'Módulo Administrador', icon: '🎬' },
  // LinguaLab
  { key: 'lexiscan',           label: 'LexiScan',           section: 'LinguaLab',            icon: '📖' },
  // Sistema
  { key: 'usuarios',           label: 'Usuarios',           section: 'Sistema',              icon: '👤' },
  { key: 'roles',              label: 'Roles',              section: 'Sistema',              icon: '🔐' },
  { key: 'permisos',           label: 'Permisos',           section: 'Sistema',              icon: '🛡️' },
  { key: 'parametros',         label: 'Parámetros',         section: 'Sistema',              icon: '⚙️' },
  { key: 'pendientes',         label: 'Pendientes',         section: 'Sistema',              icon: '📋' },
]

const ROLES = ['Administrador', 'Estudiante']

// Permisos predeterminados: Administrador tiene todo, Estudiante tiene módulos de aprendizaje
const DEFAULT_PERMS: Record<string, Record<string, boolean>> = {
  Administrador: Object.fromEntries(MODULES.map((m) => [m.key, true])),
  Estudiante: {
    bbc_learning:       true,
    flashcards:         true,
    verbos_irregulares: true,
    asistente_ia:       true,
    videos:             true,
    lexiscan:           true,
    usuarios:           false,
    roles:              false,
    permisos:           false,
    parametros:         false,
    pendientes:         false,
  },
}

// Agrupa módulos por sección
const sections = Array.from(new Set(MODULES.map((m) => m.section)))

export default async function PermisosPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Permisos</h1>
        <p className="text-sm text-gray-400 mt-1">
          Matriz de acceso: define qué módulos puede ver cada rol.
          Activa o desactiva el acceso por módulo para cada rol.
        </p>
      </div>

      {/* Matriz de permisos */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-5 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider w-56">
                  Módulo
                </th>
                {ROLES.map((role) => (
                  <th key={role} className="px-5 py-4 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    {role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sections.map((section) => (
                <>
                  {/* Separador de sección */}
                  <tr key={`section-${section}`} className="bg-white/2">
                    <td
                      colSpan={ROLES.length + 1}
                      className="px-5 py-2 text-[10px] font-bold uppercase tracking-widest text-gray-600"
                    >
                      {section}
                    </td>
                  </tr>
                  {MODULES.filter((m) => m.section === section).map((mod) => (
                    <tr key={mod.key} className="border-t border-border/40 hover:bg-white/2 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{mod.icon}</span>
                          <span className="text-gray-300 text-sm">{mod.label}</span>
                        </div>
                      </td>
                      {ROLES.map((role) => {
                        const hasAccess = DEFAULT_PERMS[role]?.[mod.key] ?? false
                        const isAdmin = role === 'Administrador'
                        return (
                          <td key={role} className="px-5 py-3 text-center">
                            <label className={`relative inline-flex items-center ${isAdmin ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                              <input
                                type="checkbox"
                                defaultChecked={hasAccess}
                                disabled={isAdmin}
                                className="sr-only peer"
                              />
                              <div className={`w-9 h-5 rounded-full transition-colors peer-checked:bg-indigo-600 ${
                                hasAccess ? 'bg-indigo-600' : 'bg-gray-700'
                              }`}>
                                <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                                  hasAccess ? 'translate-x-4' : 'translate-x-0'
                                }`} />
                              </div>
                            </label>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-border flex items-center justify-between">
          <p className="text-xs text-gray-600">
            Los permisos del rol <strong className="text-gray-500">Administrador</strong> no pueden modificarse (acceso total).
          </p>
          <button className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs rounded-lg transition-colors">
            Guardar cambios
          </button>
        </div>
      </div>

      {/* Leyenda */}
      <div className="flex gap-6 text-xs text-gray-500">
        <div className="flex items-center gap-2">
          <div className="w-5 h-3 rounded-full bg-indigo-600" />
          <span>Acceso habilitado</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-5 h-3 rounded-full bg-gray-700" />
          <span>Acceso bloqueado</span>
        </div>
      </div>
    </div>
  )
}
