'use client'

import { useCallback, useRef, useState } from 'react'
import { VoiceOrb, type OrbState } from './VoiceOrb'
import { TranscriptPanel, type Message } from './TranscriptPanel'
import { StatusPill } from './StatusPill'
import { useAudioCapture } from '../hooks/useAudioCapture'
import { float32ToWav } from '../lib/audioUtils'

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildSystemPrompt() {
  return `You are an AI English mentor.
Your job is to help users practice English through natural conversation.
Respond in 2-4 short sentences max. Use clear, simple language.
Never use markdown. Be friendly and encouraging.
Gently correct any grammar mistakes the user makes in a natural way.`
}

// ── Component ─────────────────────────────────────────────────────────────────

export function AiMentorScreen() {
  const [orbState, setOrbState]       = useState<OrbState>('idle')
  const [messages, setMessages]       = useState<Message[]>([])
  const [volume, setVolume]           = useState(0)
  const [isStreaming, setIsStreaming]  = useState(false)
  const [errorMsg, setErrorMsg]       = useState<string | null>(null)

  // Audio refs
  const audioCtxRef        = useRef<AudioContext | null>(null)
  const currentSourceRef   = useRef<AudioBufferSourceNode | null>(null)

  // AbortController — cancela fetches en vuelo al interrumpir
  const abortCtrlRef       = useRef<AbortController | null>(null)

  // Para construir respuesta streaming en tiempo real
  const streamingTextRef   = useRef('')

  // ── Interrumpir audio + cancelar fetch en vuelo ───────────────────────────
  const stopSpeaking = useCallback(() => {
    // Parar audio
    try { currentSourceRef.current?.stop() } catch { /* ya parado */ }
    currentSourceRef.current = null

    // Cancelar fetch(es) en curso
    abortCtrlRef.current?.abort()
    abortCtrlRef.current = null

    // Si se estaba haciendo streaming, fijar el texto hasta donde llegó
    if (isStreaming) {
      setMessages(prev => {
        if (prev.length === 0) return prev
        const last = prev[prev.length - 1]
        if (!last) return prev
        if (last.role === 'assistant') {
          return [...prev.slice(0, -1), { role: 'assistant' as const, content: streamingTextRef.current || last.content }]
        }
        return prev
      })
      setIsStreaming(false)
    }
  }, [isStreaming])

  // ── Fin de utterance del usuario → pipeline STT → LLM → TTS ─────────────
  const handleSpeechEnd = useCallback(async (audio: Float32Array) => {
    // Interrumpir cualquier respuesta en curso
    stopSpeaking()

    setOrbState('thinking')
    setErrorMsg(null)

    // Nuevo AbortController para este turno
    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl

    try {
      // ── 1. STT ──────────────────────────────────────────────────────────
      const wavBlob = float32ToWav(audio)
      const formData = new FormData()
      formData.append('audio', wavBlob, 'speech.wav')

      const sttRes = await fetch('/api/english/ai-v2/stt', {
        method: 'POST',
        body: formData,
        signal: ctrl.signal,
      })
      if (!sttRes.ok) throw new Error(`STT ${sttRes.status}`)
      const { text: userText } = await sttRes.json() as { text: string }

      if (!userText?.trim()) {
        setOrbState('listening')
        return
      }

      // Agregar mensaje usuario
      const updatedMessages: Message[] = [
        ...messages,
        { role: 'user', content: userText.trim() },
      ]
      setMessages(updatedMessages)

      // ── 2. LLM streaming ─────────────────────────────────────────────────
      const chatRes = await fetch('/api/english/ai-v2/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updatedMessages,
          systemPrompt: buildSystemPrompt(),
        }),
        signal: ctrl.signal,
      })
      if (!chatRes.ok) throw new Error(`Chat ${chatRes.status}`)
      if (!chatRes.body) throw new Error('No response body')

      // Preparar burbuja de respuesta vacía para ir llenando
      streamingTextRef.current = ''
      setMessages(prev => [...prev, { role: 'assistant' as const, content: '' }])
      setIsStreaming(true)
      setOrbState('speaking')

      const reader = chatRes.body.getReader()
      const decoder = new TextDecoder()
      let fullText = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        // Parsear SSE: "data: {...}\n\n"
        const lines = chunk.split('\n')
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6).trim()
          if (data === '[DONE]') break
          try {
            const parsed = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: string } }>
            }
            const delta = parsed.choices?.[0]?.delta?.content ?? ''
            if (delta) {
              fullText += delta
              streamingTextRef.current = fullText
              // Actualizar último mensaje en tiempo real
              setMessages(prev => {
                if (prev.length === 0) return prev
                return [
                  ...prev.slice(0, -1),
                  { role: 'assistant' as const, content: fullText },
                ]
              })
            }
          } catch { /* chunk parcial */ }
        }
      }

      setIsStreaming(false)

      // ── 3. TTS ───────────────────────────────────────────────────────────
      if (!fullText.trim()) {
        setOrbState('listening')
        return
      }

      const ttsRes = await fetch('/api/english/ai-v2/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: fullText }),
        signal: ctrl.signal,
      })
      if (!ttsRes.ok) {
        const errBody = await ttsRes.text()
        throw new Error(`TTS ${ttsRes.status}: ${errBody}`)
      }

      const arrayBuffer = await ttsRes.arrayBuffer()

      // AudioContext lazy init
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext()
      }
      const ctx = audioCtxRef.current
      if (ctx.state === 'suspended') await ctx.resume()

      const decoded = await ctx.decodeAudioData(arrayBuffer)
      const source = ctx.createBufferSource()
      source.buffer = decoded
      source.connect(ctx.destination)
      currentSourceRef.current = source

      source.onended = () => {
        currentSourceRef.current = null
        // Solo volver a listening si no fue interrumpido
        if (abortCtrlRef.current === ctrl) {
          setOrbState('listening')
        }
      }

      source.start()

    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        // Interrupción intencional — no es error
        return
      }
      console.error('[AiMentor] pipeline error:', err)
      const msg = err instanceof Error ? err.message : String(err)
      setErrorMsg(msg)
      setOrbState('error')
      setIsStreaming(false)
    }
  }, [messages, stopSpeaking])

  // ── useAudioCapture ───────────────────────────────────────────────────────
  const { state: captureState, start, stop } = useAudioCapture({
    onSpeechStart: () => {
      // Interrupción real: usuario habla mientras AI responde
      if (orbState === 'speaking' || orbState === 'thinking') {
        stopSpeaking()
      }
      setOrbState('listening')
    },
    onSpeechEnd: (audioData) => {
      handleSpeechEnd(audioData)
    },
    onVolume: (rms) => setVolume(rms),
    onError: (err) => {
      console.error('[AudioCapture]', err)
      setErrorMsg(err)
      setOrbState('error')
    },
  })

  // ── Toggle micrófono ──────────────────────────────────────────────────────
  const handleOrbClick = useCallback(async () => {
    if (captureState === 'active') {
      stop()
      stopSpeaking()
      setOrbState('idle')
    } else {
      setErrorMsg(null)
      await start()
      setOrbState('listening')
    }
  }, [captureState, start, stop, stopSpeaking])

  // ── Render ────────────────────────────────────────────────────────────────
  const isActive = captureState === 'active'

  return (
    <div className="h-full min-h-[600px] bg-gray-950 flex flex-col rounded-2xl overflow-hidden -m-6">

      {/* ── Header ───────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-5 py-3 border-b border-gray-800/60 flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-white tracking-tight">AI Mentor</span>
          <span className="text-[10px] font-mono bg-indigo-900/60 text-indigo-300 px-1.5 py-0.5 rounded-full border border-indigo-800/50">
            v2.1.1
          </span>
        </div>
        <StatusPill state={orbState} />
      </header>

      {/* ── Transcript ───────────────────────────────────────────────── */}
      <TranscriptPanel
        messages={messages}
        isThinking={orbState === 'thinking'}
        isStreaming={isStreaming}
      />

      {/* ── Error banner ─────────────────────────────────────────────── */}
      {errorMsg && (
        <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-800/50 text-red-300 text-xs flex items-start gap-2">
          <span className="mt-0.5">⚠</span>
          <span className="line-clamp-2">{errorMsg}</span>
        </div>
      )}

      {/* ── Orb area ─────────────────────────────────────────────────── */}
      <div
        className="flex flex-col items-center justify-center py-6 flex-shrink-0 cursor-pointer select-none"
        onClick={handleOrbClick}
        role="button"
        aria-label={isActive ? 'Detener sesión' : 'Iniciar sesión de voz'}
      >
        <VoiceOrb state={orbState} volume={volume} />

        {/* Botón start/stop */}
        <button
          className={`
            mt-4 px-5 py-2 rounded-full text-sm font-semibold transition-all duration-200
            ${isActive
              ? 'bg-red-700 hover:bg-red-600 text-white'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white'}
          `}
          onClick={(e) => { e.stopPropagation(); handleOrbClick() }}
        >
          {isActive ? '■ Detener' : '● Iniciar sesión'}
        </button>
      </div>
    </div>
  )
}
