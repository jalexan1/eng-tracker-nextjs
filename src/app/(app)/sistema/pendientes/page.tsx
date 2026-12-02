import { createServerClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export const metadata = { title: 'Pendientes — Sistema' }

const VIDEO_ALGORITHMS = [
  {
    id: 1,
    name: 'Strategy 1 — InnerTube iOS',
    description: 'Simula la app de YouTube para iOS enviando el client_id de iOS al endpoint InnerTube de Google para obtener los subtítulos automáticos del video.',
    failReason: 'YouTube bloquea solicitudes que provienen de IPs de datacenter (Vercel/AWS). Solo funcionan IPs residenciales.',
    statusCode: '429 / Sin respuesta',
    icon: '📱',
  },
  {
    id: 2,
    name: 'Strategy 2 — InnerTube Android',
    description: 'Igual que la estrategia iOS pero usando el client_id de Android para evadir detección de bot.',
    failReason: 'Mismo problema: IP de datacenter bloqueada por YouTube. No es un problema de client_id, es de IP.',
    statusCode: '429 / Sin respuesta',
    icon: '🤖',
  },
  {
    id: 3,
    name: 'Strategy 3 — InnerTube mWeb',
    description: 'Usa el client_id de la versión web móvil de YouTube (m.youtube.com) para obtener el transcript.',
    failReason: 'YouTube identifica la IP como datacenter y bloquea la solicitud antes de retornar cualquier transcript.',
    statusCode: '429 / Sin respuesta',
    icon: '🌐',
  },
  {
    id: 4,
    name: 'Strategy 4 — Invidious API (captions)',
    description: 'Usa instancias públicas de Invidious (front-end alternativo de YouTube) para obtener los captions del video sin pasar por los servidores de Google.',
    failReason: 'Las instancias públicas de Invidious en 2026 también corren en datacenters. YouTube las detecta y bloquea. Resultado: 422 Unprocessable Entity.',
    statusCode: '422',
    icon: '🔄',
  },
  {
    id: 5,
    name: 'Strategy 5 — timedtext directo',
    description: 'Llama directamente al endpoint público de timedtext de YouTube (youtube.com/api/timedtext?v=...) que solía ser accesible sin autenticación.',
    failReason: 'YouTube deprecó el acceso anónimo a timedtext desde IPs de datacenter. Retorna vacío o error 403.',
    statusCode: '403 / Vacío',
    icon: '📝',
  },
  {
    id: 6,
    name: 'Strategy 6 — Groq Whisper via Invidious Audio',
    description: 'Descarga el audio del video desde una instancia de Invidious y lo transcribe con el modelo whisper-large-v3-turbo de Groq (gratis, 2000 req/día).',
    failReason: 'Invidious actúa como proxy de YouTube. El audio descargado por Invidious también viene de YouTube, que bloquea la solicitud de audio desde la IP de Vercel/AWS. La API de Groq funciona perfectamente, pero el audio nunca llega.',
    statusCode: '422 (timeout ~45s)',
    icon: '🎙️',
  },
]

const SOLUTIONS = [
  {
    id: 'A',
    title: 'Camino A — Fetch de audio desde el navegador del usuario',
    description: 'El navegador del usuario tiene IP residencial. Podría descargar el audio de Invidious y enviarlo al servidor para transcribir con Groq Whisper.',
    pros: ['No requiere infraestructura adicional', 'IP residencial del usuario evita el bloqueo', 'Gratis (usa Groq free tier)'],
    cons: ['Archivo de audio puede ser grande (transferencia lenta)', 'Requiere implementación browser-side compleja', 'Límite de 25MB de Groq Whisper puede ser un problema para videos largos'],
    effort: 'Medio',
    icon: '🌐',
  },
  {
    id: 'B',
    title: 'Camino B — Carga manual del audio / video',
    description: 'El usuario descarga el audio o video manualmente y lo sube a la plataforma. Se transcribe con Groq Whisper.',
    pros: ['Más simple de implementar', 'Funciona con cualquier fuente de video', 'No depende de YouTube/Invidious'],
    cons: ['Proceso manual para el usuario', 'El usuario necesita herramientas para descargar audio/video'],
    effort: 'Bajo',
    icon: '📤',
  },
]

export default async function PendientesPage() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Pendientes</h1>
        <p className="text-sm text-gray-400 mt-1">
          Funcionalidades en investigación y problemas técnicos documentados.
        </p>
      </div>

      {/* Alerta principal */}
      <div className="bg-red-500/8 border border-red-500/25 rounded-xl p-5">
        <div className="flex gap-3">
          <span className="text-2xl flex-shrink-0">🚫</span>
          <div>
            <h2 className="text-sm font-bold text-red-400 mb-1">
              Importación de videos YouTube — BLOQUEADO desde Vercel
            </h2>
            <p className="text-xs text-red-300/80 leading-relaxed">
              Después de 6+ deploys y pruebas exhaustivas (Nov 2026), se confirmó que{' '}
              <strong>YouTube bloquea todas las solicitudes que provienen de IPs de datacenter</strong>{' '}
              (Vercel, AWS, GCP, etc.). Los 6 algoritmos implementados fallan. La solución requiere
              que las solicitudes a YouTube se realicen desde una IP residencial.
            </p>
          </div>
        </div>
      </div>

      {/* Algoritmos fallidos */}
      <div>
        <h2 className="text-base font-semibold text-white mb-4">
          🔬 Algoritmos implementados y diagnóstico de falla
        </h2>
        <div className="space-y-3">
          {VIDEO_ALGORITHMS.map((algo) => (
            <div key={algo.id} className="bg-surface border border-border rounded-xl p-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center text-base flex-shrink-0">
                  {algo.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-sm font-semibold text-white">{algo.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-mono">
                      {algo.statusCode}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-500 font-medium">
                      ✗ FALLA
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mb-2">{algo.description}</p>
                  <div className="bg-red-500/5 border border-red-500/15 rounded-lg px-3 py-2">
                    <p className="text-xs text-red-400/90">
                      <strong>Causa raíz:</strong> {algo.failReason}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Soluciones posibles */}
      <div>
        <h2 className="text-base font-semibold text-white mb-4">
          💡 Caminos de solución identificados
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SOLUTIONS.map((sol) => (
            <div key={sol.id} className="bg-surface border border-border rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-500/10 flex items-center justify-center text-xl flex-shrink-0">
                  {sol.icon}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{sol.title}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 font-medium">
                    Esfuerzo: {sol.effort}
                  </span>
                </div>
              </div>
              <p className="text-xs text-gray-500 leading-relaxed">{sol.description}</p>
              <div>
                <p className="text-[10px] font-semibold text-green-400 mb-1">✅ Ventajas</p>
                <ul className="space-y-0.5">
                  {sol.pros.map((p) => (
                    <li key={p} className="text-xs text-gray-500">• {p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-red-400 mb-1">⚠️ Desventajas</p>
                <ul className="space-y-0.5">
                  {sol.cons.map((c) => (
                    <li key={c} className="text-xs text-gray-500">• {c}</li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Estado actual del código */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-white mb-3">📦 Estado del código actual</h2>
        <div className="space-y-2 text-xs text-gray-500">
          <p>• Las estrategias 1-5 están <strong className="text-gray-400">deshabilitadas por defecto</strong> para evitar timeouts de 60s en Vercel.</p>
          <p>• El sistema va directamente a la <strong className="text-gray-400">Estrategia 6 (Groq Whisper)</strong>, que también falla pero falla rápido (~45s, aún dentro del límite).</p>
          <p>• Para re-habilitar las estrategias 1-5, se puede activar la variable de entorno <code className="bg-white/5 px-1 py-0.5 rounded">ENABLE_SUBTITLE_STRATEGIES=true</code> en Vercel.</p>
          <p>• La clave <code className="bg-white/5 px-1 py-0.5 rounded">GROQ_API_KEY</code> está configurada en Vercel. Plan gratuito: 2,000 req/día, límite de 25MB por audio.</p>
        </div>
      </div>
    </div>
  )
}
