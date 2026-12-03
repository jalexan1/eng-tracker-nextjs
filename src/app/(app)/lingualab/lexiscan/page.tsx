'use client'

/**
 * LexiScan — Vista principal (Admin)
 * Muestra todas las páginas procesadas con CRUD completo:
 * texto extraído, verbos, frases clave, evaluaciones.
 */

import { useEffect, useState, useCallback } from 'react'
import { useRouter }                        from 'next/navigation'
import Link                                 from 'next/link'

// ─── Tipos ─────────────────────────────────────────────────────────────────
interface Verb {
  id: string
  verbBase: string
  verbPastSimple: string | null
  verbPastParticiple: string | null
  verbPresentParticiple: string | null
  translationEs: string | null
}

interface Sentence {
  id: string
  sentenceEn: string
  sentenceEs: string | null
  difficulty: string | null
}

interface Evaluation {
  id: string
  status: string | null
  totalQuestions: number | null
  correctCount: number | null
  createdAt: string
}

interface Question {
  id: string
  questionNumber: number
  questionType: string
  questionText: string
  options: { label: string; value: string }[] | null
  correctAnswer: string | null
  studentAnswer: string | null
  isCorrect: boolean | null
  aiGrade: number | null
  aiFeedback: string | null
}

interface LexiPage {
  id: string
  title: string | null
  rawText: string | null
  status: string | null
  createdAt: string
  verbCount: number
  sentenceCount: number
  evaluation: Evaluation | null
}

interface PageDetail {
  page: LexiPage
  verbs: Verb[]
  sentences: Sentence[]
  evaluation: Evaluation | null
  questions: Question[]
}

// ─── Helpers ───────────────────────────────────────────────────────────────
function difficultyColor(d: string | null) {
  if (d === 'beginner')     return 'text-green-400 bg-green-500/10'
  if (d === 'advanced')     return 'text-red-400 bg-red-500/10'
  return 'text-yellow-400 bg-yellow-500/10'
}

function statusBadge(s: string | null) {
  if (s === 'ready')      return <span className="text-[9px] px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 font-semibold">Listo</span>
  if (s === 'processing') return <span className="text-[9px] px-2 py-0.5 rounded-full bg-yellow-500/15 text-yellow-400 font-semibold">Procesando</span>
  if (s === 'completed')  return <span className="text-[9px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 font-semibold">Completada</span>
  return <span className="text-[9px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-semibold">{s ?? '—'}</span>
}

// ─── Panel de detalle de página ────────────────────────────────────────────
function PageDetailPanel({
  detail,
  onClose,
  onDelete,
  onCreateEval,
  onStartEval,
  creatingEval,
}: {
  detail:       PageDetail
  onClose:      () => void
  onDelete:     (id: string) => void
  onCreateEval: (pageId: string) => void
  onStartEval:  (evalId: string) => void
  creatingEval: boolean
}) {
  const [tab, setTab] = useState<'texto' | 'verbos' | 'frases' | 'evaluacion'>('texto')
  const { page, verbs, sentences, evaluation, questions } = detail

  const tabs: { key: typeof tab; label: string; count?: number }[] = [
    { key: 'texto',      label: '📄 Texto'     },
    { key: 'verbos',     label: '⚡ Verbos',    count: verbs.length     },
    { key: 'frases',     label: '💬 Frases',    count: sentences.length },
    { key: 'evaluacion', label: '📝 Evaluación' },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end">
      {/* Overlay */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel lateral */}
      <aside className="relative z-10 w-full max-w-2xl h-full bg-[#0d0f1a] border-l border-border flex flex-col shadow-2xl">

        {/* Header del panel */}
        <div className="px-5 py-4 border-b border-border flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-bold text-white truncate">{page.title ?? 'Sin título'}</h2>
            <div className="flex items-center gap-2 mt-1">
              {statusBadge(page.status)}
              <span className="text-[10px] text-gray-600">{new Date(page.createdAt).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              <span className="text-[10px] text-gray-700">•</span>
              <span className="text-[10px] text-gray-600">{page.verbCount} verbos · {page.sentenceCount} frases</span>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => onDelete(page.id)}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
            >
              🗑 Eliminar
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-500 hover:bg-white/8 hover:text-white transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-0 border-b border-border px-5">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === t.key
                  ? 'border-indigo-500 text-indigo-300'
                  : 'border-transparent text-gray-500 hover:text-gray-300'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1 text-[9px] px-1.5 py-0.5 bg-white/8 rounded-full">{t.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Contenido del tab */}
        <div className="flex-1 overflow-y-auto">

          {/* ── Texto extraído ── */}
          {tab === 'texto' && (
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Texto extraído del análisis</h3>
              </div>
              {page.rawText ? (
                <pre className="text-xs text-gray-300 bg-black/30 rounded-xl p-4 whitespace-pre-wrap leading-relaxed border border-border font-mono max-h-[60vh] overflow-y-auto">
                  {page.rawText}
                </pre>
              ) : (
                <div className="text-center py-10 text-gray-600 text-sm">Sin texto extraído</div>
              )}
              <Link
                href={`/lingualab/lexiscan/upload`}
                className="inline-flex items-center gap-2 text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                ✏️ Cargar nueva versión
              </Link>
            </div>
          )}

          {/* ── Verbos ── */}
          {tab === 'verbos' && (
            <div className="p-5">
              {verbs.length === 0 ? (
                <div className="text-center py-10 text-gray-600 text-sm">No se detectaron verbos</div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-gray-600 mb-3">{verbs.length} verbos detectados por la IA</p>
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border bg-black/20">
                          <th className="px-3 py-2.5 text-left text-gray-500 font-semibold">Base</th>
                          <th className="px-3 py-2.5 text-left text-gray-500 font-semibold">Past Simple</th>
                          <th className="px-3 py-2.5 text-left text-gray-500 font-semibold">Past Part.</th>
                          <th className="px-3 py-2.5 text-left text-gray-500 font-semibold">-ing</th>
                          <th className="px-3 py-2.5 text-left text-gray-500 font-semibold">Español</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {verbs.map((v) => (
                          <tr key={v.id} className="hover:bg-white/3 transition-colors">
                            <td className="px-3 py-2 text-indigo-300 font-semibold">{v.verbBase}</td>
                            <td className="px-3 py-2 text-gray-300">{v.verbPastSimple ?? '—'}</td>
                            <td className="px-3 py-2 text-gray-300">{v.verbPastParticiple ?? '—'}</td>
                            <td className="px-3 py-2 text-gray-400">{v.verbPresentParticiple ?? '—'}</td>
                            <td className="px-3 py-2 text-gray-500 italic">{v.translationEs ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Frases ── */}
          {tab === 'frases' && (
            <div className="p-5 space-y-3">
              {sentences.length === 0 ? (
                <div className="text-center py-10 text-gray-600 text-sm">No se detectaron frases clave</div>
              ) : (
                <>
                  <p className="text-xs text-gray-600">{sentences.length} frases clave extraídas</p>
                  <div className="space-y-3">
                    {sentences.map((s) => (
                      <div key={s.id} className="bg-black/20 rounded-xl p-4 border border-border">
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <p className="text-sm text-white leading-snug">{s.sentenceEn}</p>
                          <span className={`text-[9px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 ${difficultyColor(s.difficulty)}`}>
                            {s.difficulty ?? 'intermediate'}
                          </span>
                        </div>
                        {s.sentenceEs && <p className="text-xs text-gray-500 italic">{s.sentenceEs}</p>}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Evaluación ── */}
          {tab === 'evaluacion' && (
            <div className="p-5 space-y-4">
              {!evaluation ? (
                <div className="flex flex-col items-center py-12 text-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-600/15 flex items-center justify-center">
                    <span className="text-2xl">📝</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white mb-1">Sin evaluación generada</h3>
                    <p className="text-xs text-gray-500 max-w-xs">
                      Genera un quiz automático con verbos y frases de esta página.
                    </p>
                  </div>
                  <button
                    onClick={() => onCreateEval(page.id)}
                    disabled={creatingEval}
                    className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:cursor-wait"
                  >
                    {creatingEval ? (
                      <><span className="animate-spin">⏳</span> Generando…</>
                    ) : (
                      <><span>✨</span> Generar Evaluación</>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Stats de la evaluación */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-black/20 rounded-xl p-3 text-center border border-border">
                      <p className="text-lg font-bold text-indigo-300">{evaluation.totalQuestions ?? 0}</p>
                      <p className="text-[10px] text-gray-500">Preguntas</p>
                    </div>
                    <div className="bg-black/20 rounded-xl p-3 text-center border border-border">
                      <p className="text-lg font-bold text-green-400">{evaluation.correctCount ?? 0}</p>
                      <p className="text-[10px] text-gray-500">Correctas</p>
                    </div>
                    <div className="bg-black/20 rounded-xl p-3 text-center border border-border">
                      {statusBadge(evaluation.status)}
                      <p className="text-[10px] text-gray-500 mt-1">Estado</p>
                    </div>
                  </div>

                  {/* Botón para ir a la evaluación */}
                  {evaluation.status !== 'completed' && (
                    <button
                      onClick={() => onStartEval(evaluation.id)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded-xl font-semibold transition-colors"
                    >
                      <span>🚀</span> {evaluation.status === 'pending' ? 'Iniciar Evaluación' : 'Continuar Evaluación'}
                    </button>
                  )}

                  {/* Preguntas */}
                  {questions.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Preguntas generadas</h4>
                      {questions.map((q) => (
                        <div key={q.id} className={`rounded-xl p-4 border ${
                          q.isCorrect === true  ? 'border-green-500/30 bg-green-500/5' :
                          q.isCorrect === false ? 'border-red-500/30 bg-red-500/5' :
                          'border-border bg-black/20'
                        }`}>
                          <div className="flex items-start gap-2 mb-2">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/8 text-gray-500 font-mono flex-shrink-0">
                              #{q.questionNumber}
                            </span>
                            <p className="text-xs text-white leading-snug">{q.questionText}</p>
                            {q.isCorrect !== null && (
                              <span className="flex-shrink-0 text-sm">{q.isCorrect ? '✅' : '❌'}</span>
                            )}
                          </div>

                          {q.options && q.options.length > 0 && (
                            <div className="grid grid-cols-2 gap-1 mb-2">
                              {q.options.map((opt) => (
                                <div
                                  key={opt.value}
                                  className={`text-[10px] px-2 py-1 rounded-lg border ${
                                    opt.value === q.correctAnswer
                                      ? 'border-green-500/40 bg-green-500/10 text-green-300'
                                      : opt.value === q.studentAnswer && q.studentAnswer !== q.correctAnswer
                                      ? 'border-red-500/40 bg-red-500/10 text-red-300'
                                      : 'border-border text-gray-500'
                                  }`}
                                >
                                  {opt.label}
                                </div>
                              ))}
                            </div>
                          )}

                          {q.aiFeedback && (
                            <p className="text-[10px] text-gray-500 italic border-t border-border pt-2 mt-2">
                              💬 {q.aiFeedback}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

// ─── Componente principal ─────────────────────────────────────────────────
export default function LexiscanPage() {
  const router = useRouter()

  const [pages,       setPages]       = useState<LexiPage[]>([])
  const [loading,     setLoading]     = useState(true)
  const [showUpload,  setShowUpload]  = useState(false)
  const [detail,      setDetail]      = useState<PageDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState<string | null>(null)
  const [deleting,    setDeleting]    = useState<string | null>(null)
  const [creatingEval, setCreatingEval] = useState(false)
  const [howOpen,     setHowOpen]     = useState(false)
  const [apiError,    setApiError]    = useState<string | null>(null)

  // ── Cargar lista de páginas ────────────────────────────────────────────
  const fetchPages = useCallback(async () => {
    setLoading(true)
    setApiError(null)
    try {
      const res = await fetch('/api/lingualab/lexiscan/pages')
      const data = await res.json() as { pages?: LexiPage[]; error?: string }
      if (!res.ok) {
        setApiError(`HTTP ${res.status}: ${data.error ?? 'Error desconocido'}`)
        setPages([])
        return
      }
      setPages(data.pages ?? [])
    } catch (e) {
      setApiError(`Error de red: ${e instanceof Error ? e.message : String(e)}`)
      setPages([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchPages() }, [fetchPages])

  // ── Ver detalle ───────────────────────────────────────────────────────
  const handleViewDetail = async (pageId: string) => {
    setLoadingDetail(pageId)
    try {
      const res = await fetch(`/api/lingualab/lexiscan/pages/${pageId}`)
      const data = await res.json() as PageDetail
      setDetail(data)
    } finally {
      setLoadingDetail(null)
    }
  }

  // ── Eliminar página ───────────────────────────────────────────────────
  const handleDelete = async (pageId: string) => {
    if (!confirm('¿Eliminar esta página y todos sus datos asociados?')) return
    setDeleting(pageId)
    try {
      await fetch(`/api/lingualab/lexiscan/pages/${pageId}`, { method: 'DELETE' })
      setDetail(null)
      await fetchPages()
    } finally {
      setDeleting(null)
    }
  }

  // ── Crear evaluación ──────────────────────────────────────────────────
  const handleCreateEval = async (pageId: string) => {
    setCreatingEval(true)
    try {
      const res = await fetch('/api/lingualab/lexiscan/eval', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ pageId }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error' })) as { error: string }
        alert(`Error: ${err.error}`)
        return
      }
      const data = await res.json() as { evaluationId: string }
      router.push(`/lingualab/lexiscan/eval/${data.evaluationId}` as never)
    } finally {
      setCreatingEval(false)
    }
  }

  const handleStartEval = (evalId: string) => {
    router.push(`/lingualab/lexiscan/eval/${evalId}` as never)
  }

  // ─────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-full p-6 max-w-6xl mx-auto space-y-5">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 flex items-center justify-center">
            <span className="text-xl">🔍</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-white">LexiScan</h1>
              <span className="text-[9px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold">Admin</span>
            </div>
            <p className="text-xs text-gray-500">Extrae, edita y evalúa contenido en inglés desde imágenes</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* ¿Cómo funciona? — tooltip compacto */}
          <div className="relative">
            <button
              onClick={() => setHowOpen((o) => !o)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-border text-gray-500 hover:border-indigo-500/40 hover:text-indigo-300 transition-colors"
            >
              <span>ℹ️</span> ¿Cómo funciona?
            </button>
            {howOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setHowOpen(false)} />
                <div className="absolute right-0 top-full mt-2 z-20 w-72 bg-[#0d0f1a] border border-border rounded-2xl p-4 shadow-2xl">
                  <p className="text-xs font-semibold text-white mb-3">Flujo de trabajo</p>
                  <div className="space-y-3">
                    {[
                      { icon: '📸', label: 'Carga una imagen', desc: 'Cualquier imagen con texto en inglés' },
                      { icon: '🔍', label: 'OCR automático',    desc: 'Extrae el texto directamente en tu navegador' },
                      { icon: '⚡', label: 'Análisis con IA',   desc: 'Detecta verbos, frases y vocabulario clave' },
                      { icon: '📝', label: 'Genera evaluación', desc: 'Quiz automático para practicar el contenido' },
                    ].map((step) => (
                      <div key={step.label} className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-lg bg-indigo-600/15 flex items-center justify-center flex-shrink-0">
                          <span className="text-sm">{step.icon}</span>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-white">{step.label}</p>
                          <p className="text-[10px] text-gray-500">{step.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Nueva página toggle */}
          <button
            onClick={() => setShowUpload((o) => !o)}
            className={`flex items-center gap-2 px-4 py-2 text-sm rounded-xl font-semibold transition-all duration-200 ${
              showUpload
                ? 'bg-white/8 text-gray-400 hover:bg-white/12'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            <span>{showUpload ? '✕' : '📸'}</span>
            {showUpload ? 'Cerrar' : 'Nueva página'}
          </button>
        </div>
      </div>

      {/* ── Panel de carga inline (toggle) ── */}
      {showUpload && (
        <div className="bg-black/30 rounded-2xl border border-indigo-500/20 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Cargar nueva página</h2>
            <span className="text-xs text-gray-500">El OCR se ejecuta en tu navegador</span>
          </div>
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="w-14 h-14 rounded-2xl bg-indigo-600/15 flex items-center justify-center border-2 border-dashed border-indigo-500/30">
              <span className="text-2xl">📸</span>
            </div>
            <p className="text-sm text-gray-400 text-center max-w-xs">
              Abre el editor completo para cargar y procesar una imagen con contenido en inglés
            </p>
            <a
              href="/lingualab/lexiscan/upload"
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded-xl font-semibold transition-colors"
            >
              <span>🚀</span> Abrir editor de carga
            </a>
          </div>
        </div>
      )}

      {/* ── Banner de error API ── */}
      {apiError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 flex items-start gap-3">
          <span className="text-red-400 text-lg flex-shrink-0">⚠️</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-red-400 mb-0.5">Error al cargar páginas</p>
            <p className="text-[11px] text-red-300/70 font-mono break-all">{apiError}</p>
          </div>
          <button onClick={fetchPages} className="text-xs text-red-400 hover:text-red-300 flex-shrink-0 underline">
            Reintentar
          </button>
        </div>
      )}

      {/* ── Grid de páginas ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-widest">Contenido procesado</h2>
          <span className="text-xs text-gray-700">{pages.length} página{pages.length !== 1 ? 's' : ''}</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <div className="text-3xl animate-pulse mb-3">🔍</div>
              <p className="text-sm text-gray-500">Cargando páginas…</p>
            </div>
          </div>
        ) : pages.length === 0 ? (
          <div className="bg-surface border border-border rounded-2xl flex flex-col items-center py-16 text-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 flex items-center justify-center">
              <span className="text-3xl">📄</span>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white mb-1">Aún no hay páginas procesadas</h3>
              <p className="text-xs text-gray-500 max-w-xs">
                Carga una imagen con texto en inglés y LexiScan extraerá verbos, frases y generará una evaluación automática.
              </p>
            </div>
            <button
              onClick={() => setShowUpload(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded-xl font-semibold transition-colors"
            >
              <span>📸</span> Cargar primera página
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pages.map((page) => (
              <div
                key={page.id}
                className={`bg-surface border rounded-2xl p-4 flex flex-col gap-3 transition-all duration-200 ${
                  loadingDetail === page.id ? 'opacity-60' : 'hover:border-indigo-500/30 hover:bg-indigo-500/3'
                } ${deleting === page.id ? 'opacity-30' : ''} border-border cursor-pointer`}
                onClick={() => handleViewDetail(page.id)}
              >
                {/* Top */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{page.title ?? 'Sin título'}</h3>
                    <p className="text-[10px] text-gray-600 mt-0.5">
                      {new Date(page.createdAt).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  {statusBadge(page.status)}
                </div>

                {/* Preview del texto */}
                {page.rawText && (
                  <p className="text-[10px] text-gray-500 leading-relaxed line-clamp-3 bg-black/20 rounded-lg px-3 py-2 font-mono">
                    {page.rawText.slice(0, 150)}{page.rawText.length > 150 ? '…' : ''}
                  </p>
                )}

                {/* Stats */}
                <div className="flex items-center gap-3 text-[10px] text-gray-600">
                  <span className="flex items-center gap-1"><span>⚡</span>{page.verbCount} verbos</span>
                  <span className="flex items-center gap-1"><span>💬</span>{page.sentenceCount} frases</span>
                  {page.evaluation && (
                    <span className="flex items-center gap-1 text-indigo-400">
                      <span>📝</span>
                      {page.evaluation.status === 'completed'
                        ? `${page.evaluation.correctCount ?? 0}/${page.evaluation.totalQuestions ?? 0} ✓`
                        : 'Eval. lista'}
                    </span>
                  )}
                </div>

                {/* Acciones */}
                <div className="flex items-center gap-2 pt-1 border-t border-border mt-auto">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleViewDetail(page.id) }}
                    disabled={loadingDetail === page.id}
                    className="flex-1 text-xs py-1.5 rounded-lg bg-indigo-600/15 text-indigo-300 hover:bg-indigo-600/25 transition-colors font-medium"
                  >
                    {loadingDetail === page.id ? '⏳ Cargando…' : '👁 Ver detalle'}
                  </button>
                  {!page.evaluation ? (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleCreateEval(page.id) }}
                      disabled={creatingEval}
                      className="flex-1 text-xs py-1.5 rounded-lg bg-purple-600/15 text-purple-300 hover:bg-purple-600/25 transition-colors font-medium"
                    >
                      {creatingEval ? '⏳' : '✨ Generar eval'}
                    </button>
                  ) : (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleStartEval(page.evaluation!.id) }}
                      className="flex-1 text-xs py-1.5 rounded-lg bg-green-600/15 text-green-300 hover:bg-green-600/25 transition-colors font-medium"
                    >
                      🚀 {page.evaluation.status === 'completed' ? 'Ver resultados' : 'Iniciar eval'}
                    </button>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(page.id) }}
                    disabled={deleting === page.id}
                    className="p-1.5 rounded-lg text-gray-600 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                  >
                    🗑
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Panel de detalle (slide-over) ── */}
      {detail && (
        <PageDetailPanel
          detail={detail}
          onClose={() => setDetail(null)}
          onDelete={handleDelete}
          onCreateEval={handleCreateEval}
          onStartEval={handleStartEval}
          creatingEval={creatingEval}
        />
      )}
    </div>
  )
}
