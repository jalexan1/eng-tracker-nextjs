'use client'

import { useState, useRef, useCallback } from 'react'
import { Send, Loader2, Bot, Copy, Check, AlertTriangle, Mic, MicOff, Volume2, Square } from 'lucide-react'

type Meta = {
  provider:  'groq' | 'gemini'
  model:     string
  tokens:    number | null
  latencyMs: number
}

/** Estado del ciclo de voz */
type VoiceState =
  | 'idle'          // sin actividad
  | 'recording'     // grabando micrófono
  | 'transcribing'  // enviando audio a STT
  | 'thinking'      // LLM procesando
  | 'speaking'      // TTS reproduciendo audio
  | 'error'         // error en cualquier etapa

const SUGGESTIONS = [
  'Genera 5 oraciones en inglés usando el verbo "go" en pasado simple.',
  'Explica la diferencia entre "make" y "do" en inglés con ejemplos.',
  'Dame 3 oraciones con el verbo "take" en base, pasado y participio.',
  '¿Cuál es la regla del grupo sonoro i→a→u? Dame ejemplos.',
  'Genera una oración de contexto para el verbo "break" en cada una de sus 3 formas.',
]

/** Convierte un VoiceState a etiqueta legible */
function voiceLabel(state: VoiceState): string {
  switch (state) {
    case 'recording':     return 'Grabando… (toca para parar)'
    case 'transcribing':  return 'Transcribiendo voz…'
    case 'thinking':      return 'IA procesando…'
    case 'speaking':      return 'IA hablando…'
    default:              return ''
  }
}

export function AiChatScreen() {
  // ── Estado texto ──────────────────────────────────────────────────────────
  const [prompt, setPrompt]     = useState('')
  const [response, setResponse] = useState<string | null>(null)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState<string | null>(null)
  const [meta, setMeta]         = useState<Meta | null>(null)
  const [copied, setCopied]     = useState(false)

  // ── Estado voz ────────────────────────────────────────────────────────────
  const [voiceState, setVoiceState]     = useState<VoiceState>('idle')
  const [voiceError, setVoiceError]     = useState<string | null>(null)
  const [transcript, setTranscript]     = useState<string | null>(null)

  // Refs de MediaRecorder y chunks
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef   = useRef<Blob[]>([])
  const audioRef         = useRef<HTMLAudioElement | null>(null)
  const streamRef        = useRef<MediaStream | null>(null)
  const textareaRef      = useRef<HTMLTextAreaElement>(null)

  // ── Submit texto ──────────────────────────────────────────────────────────
  const handleSubmit = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault()
    const finalPrompt = (overridePrompt ?? prompt).trim()
    if (!finalPrompt || loading) return

    setLoading(true)
    setError(null)
    setResponse(null)
    setMeta(null)

    try {
      const res = await fetch('/api/english/ai', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ prompt: finalPrompt }),
      })

      const data = await res.json()

      if (!res.ok) throw new Error(data.error ?? 'Error desconocido')

      setResponse(data.response)
      setMeta({
        provider:  data.provider,
        model:     data.model,
        tokens:    data.usage?.total_tokens ?? null,
        latencyMs: data.latencyMs,
      })
      return data.response as string
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar la IA')
      return null
    } finally {
      setLoading(false)
    }
  }

  const handleSuggestion = (s: string) => {
    setPrompt(s)
    textareaRef.current?.focus()
  }

  const handleCopy = () => {
    if (!response) return
    navigator.clipboard.writeText(response)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      handleSubmit()
    }
  }

  // ── Limpiar recursos de audio ─────────────────────────────────────────────
  const cleanupAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    audioChunksRef.current = []
  }, [])

  // ── Reproducir TTS ────────────────────────────────────────────────────────
  const playTTS = useCallback(async (text: string) => {
    setVoiceState('speaking')
    try {
      const res = await fetch('/api/english/ai/tts', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ text }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? `Error TTS (${res.status})`)
      }

      const audioBuffer = await res.arrayBuffer()
      const blob  = new Blob([audioBuffer], { type: 'audio/wav' })
      const url   = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current = audio

      await new Promise<void>((resolve, reject) => {
        audio.onended  = () => { URL.revokeObjectURL(url); resolve() }
        audio.onerror  = () => { URL.revokeObjectURL(url); reject(new Error('Error al reproducir audio')) }
        audio.play().catch(reject)
      })

      setVoiceState('idle')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al reproducir la voz'
      setVoiceError(msg)
      setVoiceState('error')
    }
  }, [])

  // ── Pipeline completo: STT → LLM → TTS ───────────────────────────────────
  const runVoicePipeline = useCallback(async (audioBlob: Blob) => {
    setVoiceError(null)

    // 1. STT
    setVoiceState('transcribing')
    let transcribedText = ''
    try {
      const form = new FormData()
      form.append('audio', audioBlob, 'audio.webm')

      const sttRes = await fetch('/api/english/ai/stt', {
        method: 'POST',
        body:   form,
      })
      const sttData = await sttRes.json()

      if (!sttRes.ok) throw new Error(sttData.error ?? `Error STT (${sttRes.status})`)

      transcribedText = sttData.transcript
      setTranscript(transcribedText)
      setPrompt(transcribedText)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al transcribir el audio'
      setVoiceError(msg)
      setVoiceState('error')
      return
    }

    // 2. LLM
    setVoiceState('thinking')
    const aiResponse = await handleSubmit(undefined, transcribedText)
    if (!aiResponse) {
      // handleSubmit ya puso el error en `error` state
      setVoiceState('error')
      setVoiceError('Error al obtener respuesta de la IA')
      return
    }

    // 3. TTS — solo reproducir hasta los primeros 1500 chars para evitar latencia
    const textToSpeak = aiResponse.length > 1500
      ? aiResponse.slice(0, 1500) + '…'
      : aiResponse
    await playTTS(textToSpeak)
  }, [playTTS]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Iniciar grabación ─────────────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    setVoiceError(null)
    setTranscript(null)

    // Verificar soporte del navegador
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Tu navegador no soporta acceso al micrófono. Usa Chrome, Firefox o Edge.')
      setVoiceState('error')
      return
    }

    if (typeof MediaRecorder === 'undefined') {
      setVoiceError('Tu navegador no soporta grabación de audio (MediaRecorder).')
      setVoiceState('error')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      streamRef.current = stream

      // Elegir el formato más compatible
      const mimeType = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ].find(t => MediaRecorder.isTypeSupported(t)) ?? ''

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      mediaRecorderRef.current = recorder
      audioChunksRef.current   = []

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType || 'audio/webm' })
        // Limpiar stream inmediatamente
        stream.getTracks().forEach(t => t.stop())
        streamRef.current = null
        runVoicePipeline(blob)
      }

      recorder.start(100) // chunk cada 100ms
      setVoiceState('recording')
    } catch (err) {
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setVoiceError('Permiso de micrófono denegado. Habilita el micrófono en tu navegador.')
        } else if (err.name === 'NotFoundError') {
          setVoiceError('No se encontró ningún micrófono. Conecta uno e intenta de nuevo.')
        } else {
          setVoiceError(`Error de acceso al micrófono: ${err.message}`)
        }
      } else {
        setVoiceError('Error inesperado al acceder al micrófono.')
      }
      setVoiceState('error')
    }
  }, [runVoicePipeline])

  // ── Parar grabación ───────────────────────────────────────────────────────
  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
  }, [])

  // ── Parar TTS ─────────────────────────────────────────────────────────────
  const stopSpeaking = useCallback(() => {
    cleanupAudio()
    setVoiceState('idle')
  }, [cleanupAudio])

  // ── Manejador del botón de voz ────────────────────────────────────────────
  const handleVoiceButton = () => {
    if (voiceState === 'idle' || voiceState === 'error') {
      startRecording()
    } else if (voiceState === 'recording') {
      stopRecording()
    } else if (voiceState === 'speaking') {
      stopSpeaking()
    }
    // En transcribing/thinking no hacemos nada (esperamos)
  }

  const isVoiceBusy = voiceState === 'transcribing' || voiceState === 'thinking'
  const isRecording = voiceState === 'recording'
  const isSpeaking  = voiceState === 'speaking'

  const providerBadge = meta?.provider === 'groq'
    ? { label: '⚡ Groq — LLaMA 3.1 70B', color: 'bg-purple-500/20 text-purple-300 border-purple-500/30' }
    : { label: '✨ Gemini 1.5 Flash',      color: 'bg-blue-500/20 text-blue-300 border-blue-500/30' }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">

      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <span className="text-3xl">🤖</span>
          <h1 className="text-2xl font-bold text-white">Asistente IA</h1>
        </div>
        <p className="text-gray-400 text-sm">
          IA con <strong className="text-purple-400">Groq (LLaMA 3.1 70B)</strong> como proveedor
          principal y <strong className="text-blue-400">Gemini 1.5 Flash</strong> como respaldo.
          Escribe o <strong className="text-green-400">habla</strong> para generar oraciones, explicar gramática y más.
        </p>
      </div>

      {/* Provider badges */}
      <div className="flex flex-wrap gap-2">
        <span className="px-3 py-1 bg-purple-500/20 text-purple-300 rounded-full text-xs font-medium border border-purple-500/30">
          ⚡ Groq — 14 400 req/día gratis
        </span>
        <span className="px-3 py-1 bg-blue-500/20 text-blue-300 rounded-full text-xs font-medium border border-blue-500/30">
          ✨ Gemini — 60 req/min gratis
        </span>
        <span className="px-3 py-1 bg-green-500/20 text-green-300 rounded-full text-xs font-medium border border-green-500/30">
          🎙️ Voz — Whisper + Orpheus TTS
        </span>
        <span className="px-3 py-1 bg-teal-500/20 text-teal-300 rounded-full text-xs font-medium border border-teal-500/30">
          ✅ 100% Gratuito
        </span>
      </div>

      {/* Sugerencias rápidas */}
      <div>
        <p className="text-xs text-gray-500 mb-2">Sugerencias rápidas:</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => handleSuggestion(s)}
              className="text-xs px-3 py-1.5 bg-surface hover:bg-white/5 border border-border hover:border-indigo-500/50 text-gray-300 rounded-lg transition-colors text-left"
            >
              {s.length > 55 ? s.slice(0, 55) + '…' : s}
            </button>
          ))}
        </div>
      </div>

      {/* Input + botón voz */}
      <form onSubmit={handleSubmit}>
        <div className="bg-surface rounded-xl border border-border p-4 focus-within:border-indigo-500/60 transition-colors">
          <label className="block text-xs text-gray-500 mb-2 uppercase tracking-wider">
            Tu pregunta o prompt
          </label>

          {/* Transcript badge — se muestra cuando la voz transcribió */}
          {transcript && voiceState !== 'idle' && (
            <div className="mb-2 flex items-center gap-2 text-xs text-green-400 bg-green-500/10 border border-green-500/20 rounded-lg px-3 py-1.5">
              <Mic className="w-3 h-3 shrink-0" />
              <span className="truncate">Transcrito: «{transcript}»</span>
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ej: Genera 3 oraciones con el verbo 'go' en pasado simple… o presiona 🎙️ para hablar."
            className="w-full bg-transparent text-white placeholder-gray-600 resize-none focus:outline-none min-h-[120px] text-sm leading-relaxed"
            disabled={loading || isVoiceBusy}
          />

          <div className="flex justify-between items-center mt-3 pt-3 border-t border-border gap-2">
            <span className="text-xs text-gray-600">
              {prompt.length} chars · <kbd className="text-gray-500">Ctrl+Enter</kbd>
            </span>

            <div className="flex items-center gap-2">

              {/* Botón de voz */}
              <button
                type="button"
                onClick={handleVoiceButton}
                disabled={isVoiceBusy || loading}
                title={
                  isRecording ? 'Parar grabación'
                  : isSpeaking ? 'Parar reproducción'
                  : isVoiceBusy ? 'Procesando…'
                  : 'Hablar con la IA'
                }
                className={[
                  'relative flex items-center gap-2 px-4 py-2 rounded-lg transition-all font-medium text-sm',
                  isRecording
                    ? 'bg-red-600 hover:bg-red-500 text-white animate-pulse'
                    : isSpeaking
                      ? 'bg-green-600 hover:bg-green-500 text-white'
                      : isVoiceBusy
                        ? 'bg-yellow-600/60 text-yellow-200 cursor-wait'
                        : 'bg-gray-700 hover:bg-gray-600 text-gray-200',
                ].join(' ')}
              >
                {isRecording ? (
                  <><Square className="w-4 h-4" /> Parar</>
                ) : isSpeaking ? (
                  <><Volume2 className="w-4 h-4" /> Parar</>
                ) : isVoiceBusy ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> {voiceState === 'transcribing' ? 'Transcribiendo…' : 'Pensando…'}</>
                ) : (
                  <><Mic className="w-4 h-4" /> Hablar</>
                )}
              </button>

              {/* Botón enviar texto */}
              <button
                type="submit"
                disabled={!prompt.trim() || loading || isVoiceBusy}
                className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-800 disabled:text-gray-600 text-white rounded-lg transition-colors font-medium text-sm"
              >
                {loading
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Consultando…</>
                  : <><Send className="w-4 h-4" /> Enviar</>}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Estado de voz */}
      {(isVoiceBusy || isRecording || isSpeaking) && (
        <div className="flex items-center gap-3 bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3 text-indigo-300 text-sm">
          <Loader2 className={`w-4 h-4 shrink-0 ${isRecording || isSpeaking ? '' : 'animate-spin'}`} />
          {isRecording && <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> {voiceLabel('recording')}</span>}
          {isSpeaking  && <span className="flex items-center gap-2"><Volume2 className="w-4 h-4 text-green-400" /> {voiceLabel('speaking')}</span>}
          {isVoiceBusy && <span>{voiceLabel(voiceState)}</span>}
        </div>
      )}

      {/* Error de voz */}
      {voiceState === 'error' && voiceError && (
        <div className="flex items-start gap-3 bg-orange-500/10 border border-orange-500/30 rounded-xl p-4 text-orange-400 text-sm">
          <MicOff className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium mb-1">Error de voz</p>
            <p className="text-orange-300/80">{voiceError}</p>
          </div>
        </div>
      )}

      {/* Error de texto */}
      {error && (
        <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium mb-1">Error al consultar la IA</p>
            <p className="text-red-300/80">{error}</p>
            <p className="text-xs mt-2 text-red-400/60">
              Verifica que <code>GROQ_API_KEY</code> o <code>GEMINI_API_KEY</code> estén configuradas
              en las variables de entorno de Vercel.
            </p>
          </div>
        </div>
      )}

      {/* Respuesta */}
      {response && (
        <div className="bg-surface rounded-xl border border-indigo-500/30 overflow-hidden">
          {/* Meta bar */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-white/[0.02]">
            <Bot className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-sm text-indigo-400 font-medium">Respuesta</span>
            {meta && (
              <>
                <span className={`ml-1 px-2 py-0.5 rounded-full text-xs border ${providerBadge.color}`}>
                  {providerBadge.label}
                </span>
                <div className="ml-auto flex items-center gap-3 text-xs text-gray-500">
                  {meta.tokens && <span>🔢 {meta.tokens} tokens</span>}
                  <span>⏱️ {(meta.latencyMs / 1000).toFixed(1)}s</span>
                </div>
              </>
            )}
            <button
              onClick={handleCopy}
              className="ml-2 p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              title="Copiar respuesta"
            >
              {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          {/* Body */}
          <div className="p-5 text-gray-200 whitespace-pre-wrap leading-relaxed text-sm">
            {response}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!response && !error && !loading && voiceState === 'idle' && (
        <div className="text-center py-16 text-gray-600">
          <Bot className="w-14 h-14 mx-auto mb-4 opacity-20" />
          <p className="text-sm">Escribe tu pregunta y presiona Enviar</p>
          <p className="text-xs mt-1 text-gray-700">
            O toca <span className="text-gray-500">🎙️ Hablar</span> para usar tu voz
          </p>
        </div>
      )}
    </div>
  )
}
