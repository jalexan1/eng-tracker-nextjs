import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'

export const metadata = { title: 'LexiScan — Mis Páginas' }

export default async function LexiscanPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-2xl">📖</span>
            <h1 className="text-2xl font-bold text-white">LexiScan</h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-medium">Beta</span>
          </div>
          <p className="text-sm text-gray-400">
            Carga una foto de página de libro → extrae texto con OCR → aprende verbos, frases y crea evaluaciones.
          </p>
        </div>
        <Link
          href="/lingualab/lexiscan/upload"
          className="flex-shrink-0 flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors"
        >
          <span>📸</span> Cargar Página
        </Link>
      </div>

      {/* Cómo funciona */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-4">¿Cómo funciona LexiScan?</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {[
            { step: '1', icon: '📸', label: 'Carga la imagen', desc: 'Fotografía una página de tu libro de inglés' },
            { step: '2', icon: '🔍', label: 'Extracción de texto', desc: 'Se extrae el texto de la imagen automáticamente' },
            { step: '3', icon: '📚', label: 'Análisis lingüístico', desc: 'Se extraen verbos (4 tiempos) y frases clave' },
            { step: '4', icon: '📝', label: 'Crear Evaluación', desc: 'Genera un quiz automático con el contenido' },
          ].map((item) => (
            <div key={item.step} className="flex flex-col items-center text-center gap-2">
              <div className="w-10 h-10 rounded-full bg-indigo-600/15 flex items-center justify-center">
                <span className="text-xl">{item.icon}</span>
              </div>
              <div>
                <p className="text-xs font-semibold text-white">{item.label}</p>
                <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Páginas escaneadas */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Mis páginas escaneadas</h2>
          <span className="text-xs text-gray-600">0 páginas</span>
        </div>

        {/* Estado vacío */}
        <div className="flex flex-col items-center justify-center py-16 text-center px-6">
          <span className="text-5xl mb-4">📚</span>
          <h3 className="text-sm font-semibold text-white mb-2">Aún no has escaneado ninguna página</h3>
          <p className="text-xs text-gray-500 mb-6 max-w-xs">
            Fotografía una página de tu libro de inglés y LexiScan extraerá los verbos, frases y te generará una evaluación.
          </p>
          <Link
            href="/lingualab/lexiscan/upload"
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors"
          >
            <span>📸</span> Cargar primera página
          </Link>
        </div>
      </div>
    </div>
  )
}
