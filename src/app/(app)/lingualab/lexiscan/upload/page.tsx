'use client'

// ── LexiScan — Cargar Página ──────────────────────────────────────────────
// OCR en el NAVEGADOR con Tesseract.js (CDN).
// El servidor solo recibe el texto ya extraído y llama a la IA para análisis.
// ─────────────────────────────────────────────────────────────────────────

import { useState, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'

// ── Tesseract.js — carga dinámica desde CDN ────────────────────────────────
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'

function cargarTesseract(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') { reject(new Error('Solo navegador')); return }
    if ((window as unknown as Record<string, unknown>).Tesseract) { resolve(); return }
    const existing = document.querySelector(`script[src="${TESSERACT_CDN}"]`)
    if (existing) { existing.addEventListener('load', () => resolve()); return }
    const s = document.createElement('script')
    s.src = TESSERACT_CDN
    s.onload  = () => resolve()
    s.onerror = () => reject(new Error('No se pudo cargar el motor OCR desde CDN'))
    document.head.appendChild(s)
  })
}

async function ocr(imageDataUrl: string, onProgreso: (p: number) => void): Promise<string> {
  await cargarTesseract()
  const T = (window as unknown as Record<string, unknown>).Tesseract as {
    createWorker: (lang: string) => Promise<{
      recognize: (img: string) => Promise<{ data: { text: string } }>
      terminate:  () => Promise<void>
    }>
  }
  const worker = await T.createWorker('eng')
  // Tesseract v5 no expone logger en createWorker — simulamos progreso con timer
  let p = 0
  const timer = setInterval(() => { p = Math.min(p + 8, 90); onProgreso(p) }, 600)
  const { data: { text } } = await worker.recognize(imageDataUrl)
  clearInterval(timer)
  onProgreso(100)
  await worker.terminate()
  return text.trim()
}

// ── Tipos ─────────────────────────────────────────────────────────────────
type Verbo = { base: string; pastSimple: string; pastParticiple: string; presentParticiple: string; translationEs: string }
type Frase  = { en: string; es: string; difficulty: string }
type Result = { pageId: string; text: string; verbs: Verbo[]; sentences: Frase[] }

// ── Ajuste de texto ────────────────────────────────────────────────────────
type EstadoAjuste = 'idle' | 'ajustando' | 'confirmacion' | 'guardando_ajuste'

export default function LexiscanUploadPage() {
  const router       = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Estados de carga / procesamiento
  const [preview,    setPreview]    = useState<string | null>(null)
  const [file,       setFile]       = useState<File | null>(null)
  const [title,      setTitle]      = useState('')
  const [bookName,   setBookName]   = useState('')
  const [pageNumber, setPageNumber] = useState('')
  const [status,     setStatus]     = useState<'idle' | 'ocr' | 'analizando' | 'done' | 'error'>('idle')
  const [ocrPct,     setOcrPct]     = useState(0)
  const [result,     setResult]     = useState<Result | null>(null)
  const [errorMsg,   setErrorMsg]   = useState('')

  // Estados del panel "Texto extraído"
  const [textoEditado,    setTextoEditado]    = useState('')
  const [versionActual,   setVersionActual]   = useState(0)   // 0 = no guardado, 1+ = guardado
  const [guardando,       setGuardando]       = useState(false)
  const [guardado,        setGuardado]        = useState(false)
  const [copiado,         setCopiado]         = useState(false)

  // Estados del ajuste con IA
  const [estadoAjuste,    setEstadoAjuste]    = useState<EstadoAjuste>('idle')
  const [textoAjustado,   setTextoAjustado]   = useState('')
  const [correcciones,    setCorrecciones]    = useState('')

  // Estados de "Crear Evaluación"
  const [creandoEval,     setCreandoEval]     = useState(false)
  const [evalError,       setEvalError]       = useState('')

  // Cuando llega el resultado, inicializar el textarea con el texto OCR
  useEffect(() => {
    if (result) {
      setTextoEditado(result.text)
      setVersionActual(0)
      setGuardado(false)
      setEstadoAjuste('idle')
      setTextoAjustado('')
      setCorrecciones('')
      setEvalError('')
    }
  }, [result])

  // Precarga OCR engine en cuanto carga la página (evita espera al procesar)
  useEffect(() => { cargarTesseract().catch(() => null) }, [])

  const handleFileChange = useCallback((selectedFile: File | null) => {
    if (!selectedFile) return
    setFile(selectedFile)
    const reader = new FileReader()
    reader.onload = (e) => setPreview(e.target?.result as string)
    reader.readAsDataURL(selectedFile)
    setStatus('idle')
    setErrorMsg('')
    setResult(null)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const dropped = e.dataTransfer.files[0]
    if (dropped?.type.startsWith('image/')) handleFileChange(dropped)
  }, [handleFileChange])

  const handleSubmit = async () => {
    if (!file || !preview) return
    setErrorMsg('')
    setOcrPct(0)

    // ── Paso 1: OCR en el navegador ──────────────────────────────────────
    setStatus('ocr')
    let textoOcr = ''
    try {
      textoOcr = await ocr(preview, setOcrPct)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error en extracción de texto')
      setStatus('error')
      return
    }

    if (!textoOcr) {
      setErrorMsg('No se pudo extraer texto de la imagen. Intenta con una foto más nítida.')
      setStatus('error')
      return
    }

    // ── Paso 2: Enviar TEXTO al servidor → análisis lingüístico ─────────
    setStatus('analizando')
    try {
      const formData = new FormData()
      formData.append('text',       textoOcr)
      formData.append('title',      title || file.name)
      formData.append('bookName',   bookName)
      formData.append('pageNumber', pageNumber)

      const res = await fetch('/api/lingualab/lexiscan', { method: 'POST', body: formData })

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error desconocido' }))
        throw new Error(err.error ?? `HTTP ${res.status}`)
      }

      const data = await res.json() as Result
      setResult(data)
      setStatus('done')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al analizar el texto')
      setStatus('error')
    }
  }

  const reset = () => {
    setPreview(null); setFile(null); setTitle(''); setBookName('')
    setPageNumber(''); setStatus('idle'); setResult(null); setErrorMsg(''); setOcrPct(0)
    setTextoEditado(''); setVersionActual(0); setGuardado(false); setCopiado(false)
    setEstadoAjuste('idle'); setTextoAjustado(''); setCorrecciones(''); setEvalError('')
  }

  // ── Copiar texto ───────────────────────────────────────────────────────
  const handleCopiar = async () => {
    try {
      await navigator.clipboard.writeText(textoEditado)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      // Fallback: selección manual
    }
  }

  // ── Guardar texto (versión manual) ─────────────────────────────────────
  const handleGuardar = async () => {
    if (!result?.pageId || !textoEditado.trim()) return
    setGuardando(true)
    try {
      const res = await fetch('/api/lingualab/lexiscan/save-text', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ pageId: result.pageId, text: textoEditado, source: 'manual' }),
      })
      if (!res.ok) throw new Error('Error guardando')
      const data = await res.json() as { version: number }
      setVersionActual(data.version)
      setGuardado(true)
      setTimeout(() => setGuardado(false), 3000)
    } catch {
      // silencioso — el usuario puede reintentar
    } finally {
      setGuardando(false)
    }
  }

  // ── Ajustar con IA ─────────────────────────────────────────────────────
  const handleAjustar = async () => {
    if (!result?.pageId || !textoEditado.trim()) return
    setEstadoAjuste('ajustando')
    setTextoAjustado('')
    setCorrecciones('')
    try {
      const res = await fetch('/api/lingualab/lexiscan/adjust', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ pageId: result.pageId, text: textoEditado }),
      })
      if (!res.ok) throw new Error('Error en ajuste de IA')
      const data = await res.json() as { correctedText: string; corrections: string; version: number }
      setTextoAjustado(data.correctedText)
      setCorrecciones(data.corrections)
      setVersionActual(data.version)
      setEstadoAjuste('confirmacion')
    } catch {
      setEstadoAjuste('idle')
    }
  }

  const confirmarAjuste = () => {
    setTextoEditado(textoAjustado)
    setEstadoAjuste('idle')
    setTextoAjustado('')
    setGuardado(true)
    setTimeout(() => setGuardado(false), 3000)
  }

  const descartarAjuste = () => {
    setEstadoAjuste('idle')
    setTextoAjustado('')
    setCorrecciones('')
  }

  // ── Crear Evaluación ───────────────────────────────────────────────────
  const handleCrearEval = async () => {
    if (!result?.pageId) return
    setCreandoEval(true)
    setEvalError('')
    try {
      const res = await fetch('/api/lingualab/lexiscan/eval', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ pageId: result.pageId }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error desconocido' }))
        throw new Error(err.error ?? `HTTP ${res.status}`)
      }
      const data = await res.json() as { evaluationId: string }
      // Navegar a la evaluación creada
      router.push(`/lingualab/lexiscan/eval/${data.evaluationId}` as never)
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'No se pudo crear la evaluación')
      setCreandoEval(false)
    }
  }

  // ── Vista: resultado ────────────────────────────────────────────────────
  if (status === 'done' && result) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">

        {/* Encabezado — sin exponer tecnología */}
        <div className="flex items-center gap-3">
          <span className="text-2xl">✅</span>
          <div>
            <h1 className="text-xl font-bold text-white">Página procesada</h1>
            <p className="text-xs text-gray-500">
              {result.verbs.length} verbos · {result.sentences.length} frases
              {versionActual > 0 && <span className="ml-2 text-indigo-400">· v{versionActual} guardada</span>}
            </p>
          </div>
        </div>

        {/* ── Texto extraído ── */}
        <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">📄 Texto extraído</h2>
            {versionActual > 0 && (
              <span className="text-xs bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full">
                versión {versionActual}
              </span>
            )}
          </div>

          {/* Textarea editable */}
          <textarea
            value={textoEditado}
            onChange={(e) => setTextoEditado(e.target.value)}
            rows={8}
            className="w-full bg-black/20 border border-border/50 rounded-lg p-4 text-xs text-gray-300 leading-relaxed resize-y focus:outline-none focus:border-indigo-500/50 font-mono"
            placeholder="El texto extraído aparecerá aquí…"
          />

          {/* Barra de acciones del texto */}
          <div className="flex flex-wrap gap-2">
            {/* Copiar */}
            <button
              onClick={handleCopiar}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-all ${
                copiado
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-border'
              }`}
            >
              {copiado ? '✅ Copiado' : '📋 Copiar'}
            </button>

            {/* Guardar */}
            <button
              onClick={handleGuardar}
              disabled={guardando || estadoAjuste === 'ajustando'}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-all disabled:opacity-50 ${
                guardado
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-border'
              }`}
            >
              {guardando ? (
                <><span className="w-3 h-3 border border-gray-400 border-t-transparent rounded-full animate-spin inline-block" /> Guardando…</>
              ) : guardado ? '✅ Guardado' : '💾 Guardar'}
            </button>

            {/* Ajustar con IA */}
            <button
              onClick={handleAjustar}
              disabled={estadoAjuste !== 'idle' || guardando}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg transition-all disabled:opacity-50"
            >
              {estadoAjuste === 'ajustando' ? (
                <><span className="w-3 h-3 border border-indigo-400 border-t-transparent rounded-full animate-spin inline-block" /> Ajustando…</>
              ) : '✨ Ajustar con IA'}
            </button>
          </div>

          {/* Panel de confirmación del ajuste IA */}
          {estadoAjuste === 'confirmacion' && (
            <div className="mt-3 border border-indigo-500/30 rounded-xl overflow-hidden">
              <div className="bg-indigo-500/10 px-4 py-3 border-b border-indigo-500/20">
                <p className="text-xs font-semibold text-indigo-300">✨ Correcciones realizadas por IA</p>
                <p className="text-xs text-indigo-200/70 mt-1 leading-relaxed">{correcciones}</p>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-xs text-gray-500 font-medium">Vista previa del texto corregido:</p>
                <div className="bg-black/20 rounded-lg p-3 max-h-36 overflow-y-auto">
                  <p className="text-xs text-gray-300 whitespace-pre-wrap leading-relaxed font-mono">{textoAjustado}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={confirmarAjuste}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors"
                  >
                    ✅ Usar texto corregido
                  </button>
                  <button
                    onClick={descartarAjuste}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white/5 hover:bg-white/10 text-gray-400 border border-border rounded-lg transition-colors"
                  >
                    ❌ Descartar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Verbos ── */}
        {result.verbs.length > 0 && (
          <div className="bg-surface border border-border rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h2 className="text-sm font-semibold text-white">📚 Verbos extraídos ({result.verbs.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border">
                    {['Base','Past Simple','Past Participle','Present Participle','Español'].map(h => (
                      <th key={h} className="px-4 py-2 text-left text-gray-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.verbs.map((v, i) => (
                    <tr key={i} className="border-t border-border/40 hover:bg-white/2">
                      <td className="px-4 py-2 text-indigo-300 font-medium">{v.base}</td>
                      <td className="px-4 py-2 text-gray-300">{v.pastSimple          || '—'}</td>
                      <td className="px-4 py-2 text-gray-300">{v.pastParticiple       || '—'}</td>
                      <td className="px-4 py-2 text-gray-300">{v.presentParticiple    || '—'}</td>
                      <td className="px-4 py-2 text-gray-500 italic">{v.translationEs || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Frases ── */}
        {result.sentences.length > 0 && (
          <div className="bg-surface border border-border rounded-xl p-5">
            <h2 className="text-sm font-semibold text-white mb-3">💬 Frases clave ({result.sentences.length})</h2>
            <div className="space-y-3">
              {result.sentences.map((s, i) => (
                <div key={i} className="bg-black/15 rounded-lg px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-white">{s.en}</p>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full flex-shrink-0 font-medium ${
                      s.difficulty === 'beginner' ? 'bg-green-500/15 text-green-400' :
                      s.difficulty === 'advanced'  ? 'bg-red-500/15 text-red-400' :
                      'bg-yellow-500/15 text-yellow-400'
                    }`}>{s.difficulty}</span>
                  </div>
                  {s.es && <p className="text-xs text-gray-500 mt-1 italic">{s.es}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Acciones finales ── */}
        <div className="space-y-3">
          {/* Error de evaluación */}
          {evalError && (
            <div className="bg-red-500/10 border border-red-500/25 rounded-lg px-4 py-3">
              <p className="text-xs text-red-400"><strong>Error:</strong> {evalError}</p>
            </div>
          )}

          <div className="flex gap-3 flex-wrap">
            {/* Crear Evaluación */}
            <button
              onClick={handleCrearEval}
              disabled={creandoEval}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm rounded-lg transition-colors min-w-[160px] justify-center"
            >
              {creandoEval ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Generando evaluación…
                </>
              ) : '📝 Crear Evaluación'}
            </button>

            <button
              onClick={() => router.push('/lingualab/lexiscan' as never)}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition-colors"
            >
              📄 Ver todas mis páginas
            </button>

            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-gray-300 text-sm rounded-lg transition-colors"
            >
              🔄 Cargar otra página
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Vista: upload + progreso ────────────────────────────────────────────
  const procesando = status === 'ocr' || status === 'analizando'

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">📸 Cargar Página</h1>
        <p className="text-sm text-gray-400 mt-1">
          Fotografía una página de tu libro de inglés para analizar su contenido.
        </p>
      </div>

      {/* Zona de carga */}
      <div
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onClick={() => !preview && !procesando && fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-xl transition-colors ${
          preview
            ? 'border-indigo-500/50 cursor-default'
            : 'border-gray-700 hover:border-indigo-500/50 cursor-pointer'
        }`}
      >
        {preview ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Vista previa" className="w-full max-h-96 object-contain rounded-xl" />
            {status === 'idle' && (
              <button
                onClick={reset}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center text-sm"
              >✕</button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center px-6">
            <span className="text-5xl mb-4">📸</span>
            <p className="text-sm font-medium text-white mb-1">Arrastra tu imagen aquí</p>
            <p className="text-xs text-gray-500">o haz clic para seleccionar un archivo</p>
            <p className="text-xs text-gray-600 mt-2">JPG, PNG, WEBP — máx. 10MB</p>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
      />

      {/* Metadatos opcionales */}
      {preview && status === 'idle' && (
        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Información (opcional)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'Título',           val: title,    set: setTitle,    ph: 'Ej: Lección 5 — Present Perfect' },
              { label: 'Nombre del libro', val: bookName, set: setBookName, ph: 'Ej: English File Intermediate'   },
            ].map(({ label, val, set, ph }) => (
              <div key={label}>
                <label className="block text-xs text-gray-500 mb-1">{label}</label>
                <input type="text" value={val} onChange={(e) => set(e.target.value)} placeholder={ph}
                  className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500" />
              </div>
            ))}
            <div>
              <label className="block text-xs text-gray-500 mb-1">Número de página</label>
              <input type="number" value={pageNumber} onChange={(e) => setPageNumber(e.target.value)} placeholder="Ej: 47"
                className="w-full bg-white/5 border border-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-indigo-500" />
            </div>
          </div>
        </div>
      )}

      {/* Estados de progreso */}
      {status === 'ocr' && (
        <div className="bg-surface border border-indigo-500/30 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <p className="text-sm font-medium text-white">Leyendo texto de la imagen…</p>
          </div>
          <div className="w-full bg-white/10 rounded-full h-2">
            <div
              className="bg-indigo-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${ocrPct}%` }}
            />
          </div>
          <p className="text-xs text-gray-500">Extrayendo texto — {ocrPct}%</p>
        </div>
      )}

      {status === 'analizando' && (
        <div className="bg-surface border border-indigo-500/30 rounded-xl p-5 flex items-center gap-4">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-white">Analizando contenido…</p>
            <p className="text-xs text-gray-500 mt-0.5">Extrayendo verbos y frases clave. 3-8 segundos.</p>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="bg-red-500/8 border border-red-500/25 rounded-xl p-4">
          <p className="text-sm text-red-400"><strong>Error:</strong> {errorMsg}</p>
          <button onClick={reset} className="text-xs text-red-400 underline mt-2">Intentar de nuevo</button>
        </div>
      )}

      {/* Botón procesar */}
      {preview && status === 'idle' && (
        <button
          onClick={handleSubmit}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <span>🔍</span> Procesar página
        </button>
      )}
    </div>
  )
}
