'use client'

import { useState, useCallback, useRef } from 'react'
import { VoiceOrb, type OrbState } from './VoiceOrb'
import { TranscriptPanel, type Message } from './TranscriptPanel'
import { useAudioCapture } from '../hooks/useAudioCapture'
import { float32ToWav } from '../lib/audioUtils'
import { MicOff, RotateCcw } from 'lucide-react'

type MentorState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'

const STATE_TO_ORB: Record<MentorState, OrbState> = {
  idle: 'idle',
  listening: 'listening',
  thinking: 'thinking',
  speaking: 'speaking',
  error: 'error',
}

export function AiMentorScreen() {
  const [mentorState, setMentorState] = useState<MentorState>('idle')
  const [volume, setVolume] = useState(0)
  const [messages, setMessages] = useState<Message[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [showAdminError, setShowAdminError] = useState(false)

  const audioCtxRef = useRef<AudioContext | null>(null)
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null)

  // Interrumpir reproducción actual
  const stopSpeaking = useCallback(() => {
    currentSourceRef.current?.stop()
    currentSourceRef.current = null
  }, [])

  // Cuando el VAD detecta fin de voz → enviar a STT → LLM → TTS
  const handleSpeechEnd = useCallback(async (audioFloat32: Float32Array) => {
    setMentorState('thinking')
    stopSpeaking()

    try {
      // 1. STT
      const wavBlob = float32ToWav(audioFloat32, 16000)
      const sttForm = new FormData()
      sttForm.append('audio', wavBlob, 'speech.wav')

      const sttRes = await fetch('/api/english/ai-v2/stt', {
        method: 'POST',
        body: sttForm,
      })

      if (!sttRes.ok) throw new Error(`STT error ${sttRes.status}`)
      const { text: userText } = await sttRes.json()

      if (!userText?.trim()) {
        setMentorState('listening')
        return
      }

      // Agregar mensaje del usuario al transcript
      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        text: userText,
        timestamp: Date.now(),
      }
      setMessages(prev => [...prev, userMsg])

      // 2. LLM — streaming
      const history = [...messages, userMsg].map(m => ({
        role: m.role,
        content: m.text,
      }))

      const chatRes = await fetch('/api/english/ai-v2/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      })

      if (!chatRes.ok) throw new Error(`LLM error ${chatRes.status}`)

      // Leer stream de texto
      const reader = chatRes.body!.getReader()
      const decoder = new TextDecoder()
      let assistantText = ''

      const assistantMsgId = crypto.randomUUID()
      setMessages(prev => [...prev, {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        timestamp: Date.now(),
      }])

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value)
        // Parse SSE lines
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') break
            try {
              const parsed = JSON.parse(data)
              const delta = parsed.choices?.[0]?.delta?.content ?? ''
              assistantText += delta
              setMessages(prev => prev.map(m =>
                m.id === assistantMsgId ? { ...m, text: assistantText } : m
              ))
            } catch { /* skip non-JSON lines */ }
          }
        }
      }

      // 3. TTS
      setMentorState('speaking')
      const ttsRes = await fetch('/api/english/ai-v2/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: assistantText }),
      })

      if (!ttsRes.ok) throw new Error(`TTS error ${ttsRes.status}`)

      const audioBuffer = await ttsRes.arrayBuffer()

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContext()
      }
      const decoded = await audioCtxRef.current.decodeAudioData(audioBuffer)
      const source = audioCtxRef.current.createBufferSource()
      source.buffer = decoded
      source.connect(audioCtxRef.current.destination)
      currentSourceRef.current = source
      source.onended = () => {
        currentSourceRef.current = null
        setMentorState('listening')
      }
      source.start()

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      setErrorMsg(msg)
      setMentorState('error')
    }
  }, [messages, stopSpeaking])

  const { state: captureState, start, stop } = useAudioCapture({
    onSpeechStart: () => {
      if (mentorState === 'speaking') stopSpeaking()
      setMentorState('listening')
    },
    onSpeechEnd: handleSpeechEnd,
    onVolume: (rms) => setVolume(rms),
    onError: (err) => {
      setErrorMsg(err)
      setMentorState('error')
    },
  })

  const handleOrbClick = useCallback(() => {
    if (mentorState === 'idle' || mentorState === 'error') {
      setErrorMsg(null)
      setMentorState('listening')
      start()
    } else if (mentorState === 'listening') {
      stop()
      setMentorState('idle')
    }
  }, [mentorState, start, stop])

  const handleReset = useCallback(() => {
    stop()
    stopSpeaking()
    setMessages([])
    setMentorState('idle')
    setErrorMsg(null)
  }, [stop, stopSpeaking])

  return (
    <div className="h-full min-h-[600px] bg-gray-950 flex flex-col rounded-2xl overflow-hidden -m-6">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800/50">
        <div>
          <h1 className="text-white font-semibold text-lg">AI Mentor</h1>
          <p className="text-gray-500 text-xs">v2.1.1 · Full-duplex</p>
        </div>
        <button
          onClick={handleReset}
          className="p-2 text-gray-500 hover:text-gray-300 transition-colors rounded-lg hover:bg-gray-800/50"
          title="Nueva conversación"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Transcript */}
      <TranscriptPanel
        messages={messages}
        isThinking={mentorState === 'thinking'}
      />

      {/* Orbe central */}
      <div className="flex flex-col items-center py-8 gap-4">
        <div onClick={handleOrbClick} className="cursor-pointer select-none">
          <VoiceOrb
            state={STATE_TO_ORB[mentorState]}
            volume={volume}
          />
        </div>

        {/* Instrucción cuando está escuchando */}
        {mentorState === 'listening' && (
          <p className="text-gray-500 text-xs text-center">
            Habla cuando quieras · Para al silenciar
          </p>
        )}
      </div>

      {/* Panel admin de error */}
      {mentorState === 'error' && errorMsg && (
        <div className="mx-6 mb-6 border border-gray-700 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdminError(v => !v)}
            className="w-full flex items-center justify-between px-4 py-2 bg-gray-800/60 text-gray-500 hover:text-gray-300 text-xs transition-colors"
          >
            <span>🔧 Info técnica (admin)</span>
            <span>{showAdminError ? '▲' : '▼'}</span>
          </button>
          {showAdminError && (
            <div className="flex items-start gap-3 bg-red-500/10 p-4 text-red-400 text-sm">
              <MicOff className="w-5 h-5 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium mb-1">Error de voz</p>
                <p className="text-red-300/80 text-xs break-all">{errorMsg}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
