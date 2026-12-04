'use client'

import { useRef, useCallback, useState } from 'react'

export type CaptureState = 'idle' | 'requesting' | 'active' | 'error'

interface UseAudioCaptureOptions {
  onSpeechStart?: () => void
  onSpeechEnd?: (audioFloat32: Float32Array) => void
  onVolume?: (rms: number) => void
  onError?: (err: string) => void
}

/**
 * useAudioCapture
 * Captura audio con AudioWorklet + VAD processor
 * Detecta automáticamente inicio y fin de voz
 */
export function useAudioCapture({
  onSpeechStart,
  onSpeechEnd,
  onVolume,
  onError,
}: UseAudioCaptureOptions) {
  const [state, setState] = useState<CaptureState>('idle')
  const contextRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const workletNodeRef = useRef<AudioWorkletNode | null>(null)

  const start = useCallback(async () => {
    if (state === 'active') return
    setState('requesting')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000,
        },
      })
      streamRef.current = stream

      const ctx = new AudioContext({ sampleRate: 16000 })
      contextRef.current = ctx

      // Cargar el VAD worklet desde /public/worklets/
      await ctx.audioWorklet.addModule('/worklets/vad-processor.js')

      const source = ctx.createMediaStreamSource(stream)
      const workletNode = new AudioWorkletNode(ctx, 'vad-processor')
      workletNodeRef.current = workletNode

      workletNode.port.onmessage = (e) => {
        const { type, audio, rms } = e.data
        if (type === 'speech_start') onSpeechStart?.()
        if (type === 'speech_end' && audio) onSpeechEnd?.(audio)
        if (type === 'volume') onVolume?.(rms)
      }

      source.connect(workletNode)
      // No conectar a destination — solo procesamos, no reproducimos el mic
      setState('active')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de micrófono'
      onError?.(msg)
      setState('error')
    }
  }, [state, onSpeechStart, onSpeechEnd, onVolume, onError])

  const stop = useCallback(() => {
    workletNodeRef.current?.disconnect()
    workletNodeRef.current = null
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    contextRef.current?.close()
    contextRef.current = null
    setState('idle')
  }, [])

  return { state, start, stop }
}
