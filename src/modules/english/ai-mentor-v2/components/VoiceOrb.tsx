'use client'

import { useEffect, useRef } from 'react'

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'

interface VoiceOrbProps {
  state: OrbState
  volume?: number   // 0-1 RMS del micrófono
}

const STATE_COLORS: Record<OrbState, string> = {
  idle:      'rgba(99, 102, 241, 0.6)',   // indigo
  listening: 'rgba(34, 197, 94, 0.8)',    // verde — escuchando
  thinking:  'rgba(234, 179, 8, 0.8)',    // amarillo — procesando
  speaking:  'rgba(59, 130, 246, 0.9)',   // azul — hablando
  error:     'rgba(239, 68, 68, 0.7)',    // rojo
}

const STATE_LABELS: Record<OrbState, string> = {
  idle:      'Toca para hablar',
  listening: 'Escuchando...',
  thinking:  'Pensando...',
  speaking:  'Respondiendo...',
  error:     'Error de voz',
}

export function VoiceOrb({ state, volume = 0 }: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)
  const phaseRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const size = canvas.width
    const cx = size / 2
    const cy = size / 2

    const draw = () => {
      ctx.clearRect(0, 0, size, size)
      phaseRef.current += 0.03

      const baseRadius = size * 0.28
      const color = STATE_COLORS[state]

      // Pulso exterior (glow)
      const pulseScale = state === 'listening'
        ? 1 + volume * 0.5
        : state === 'speaking'
        ? 1 + Math.sin(phaseRef.current * 2) * 0.08
        : state === 'thinking'
        ? 1 + Math.sin(phaseRef.current * 3) * 0.05
        : 1

      // Gradiente radial
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * pulseScale)
      grad.addColorStop(0, color.replace(')', ', 1)').replace('rgba', 'rgba'))
      grad.addColorStop(0.6, color)
      grad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))

      ctx.beginPath()
      ctx.arc(cx, cy, baseRadius * pulseScale, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()

      // Ondas orgánicas cuando escucha
      if (state === 'listening' && volume > 0.005) {
        const rings = 3
        for (let r = 0; r < rings; r++) {
          const ringRadius = baseRadius * (1.2 + r * 0.25) * pulseScale
          ctx.beginPath()
          ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2)
          ctx.strokeStyle = color.replace(/[\d.]+\)$/, `${0.3 - r * 0.08})`)
          ctx.lineWidth = 2 - r * 0.5
          ctx.stroke()
        }
      }

      // Spinner cuando piensa
      if (state === 'thinking') {
        const spinRadius = baseRadius * 1.4
        ctx.beginPath()
        ctx.arc(cx, cy, spinRadius, phaseRef.current, phaseRef.current + Math.PI * 1.2)
        ctx.strokeStyle = STATE_COLORS.thinking
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        ctx.stroke()
      }

      animRef.current = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(animRef.current)
  }, [state, volume])

  return (
    <div className="flex flex-col items-center gap-4">
      <canvas
        ref={canvasRef}
        width={200}
        height={200}
        className="cursor-pointer"
      />
      <span className="text-sm font-medium tracking-wide" style={{ color: STATE_COLORS[state] }}>
        {STATE_LABELS[state]}
      </span>
    </div>
  )
}
