'use client'

import { useEffect, useRef } from 'react'

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'

interface VoiceOrbProps {
  state: OrbState
  volume?: number   // 0-1 RMS del micrófono
}

const STATE_COLORS: Record<OrbState, string> = {
  idle:      'rgba(99, 102, 241, 0.6)',
  listening: 'rgba(34, 197, 94, 0.8)',
  thinking:  'rgba(234, 179, 8, 0.8)',
  speaking:  'rgba(59, 130, 246, 0.9)',
  error:     'rgba(239, 68, 68, 0.7)',
}

const STATE_LABELS: Record<OrbState, string> = {
  idle:      'Toca para hablar',
  listening: 'Escuchando...',
  thinking:  'Procesando...',
  speaking:  'Respondiendo...',
  error:     'Error · Toca para reintentar',
}

export function VoiceOrb({ state, volume = 0 }: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef   = useRef<number>(0)
  const phaseRef  = useRef(0)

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

      // ── Pulso según estado ──────────────────────────────────────
      const pulseScale = state === 'listening'
        ? 1 + volume * 0.6
        : state === 'speaking'
        ? 1 + Math.sin(phaseRef.current * 2.5) * 0.1
        : state === 'thinking'
        ? 1 + Math.sin(phaseRef.current * 3) * 0.04
        : 1

      // ── Gradiente radial del orbe ───────────────────────────────
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * pulseScale)
      grad.addColorStop(0,   color.replace(/[\d.]+\)$/, '1)'))
      grad.addColorStop(0.6, color)
      grad.addColorStop(1,   color.replace(/[\d.]+\)$/, '0)'))

      ctx.beginPath()
      ctx.arc(cx, cy, baseRadius * pulseScale, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()

      // ── Halo exterior suave ─────────────────────────────────────
      const haloGrad = ctx.createRadialGradient(cx, cy, baseRadius * pulseScale * 0.9, cx, cy, baseRadius * pulseScale * 1.6)
      haloGrad.addColorStop(0, color.replace(/[\d.]+\)$/, '0.15)'))
      haloGrad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))
      ctx.beginPath()
      ctx.arc(cx, cy, baseRadius * pulseScale * 1.6, 0, Math.PI * 2)
      ctx.fillStyle = haloGrad
      ctx.fill()

      // ── LISTENING: anillos de volumen ───────────────────────────
      if (state === 'listening' && volume > 0.008) {
        const rings = 3
        for (let r = 0; r < rings; r++) {
          const ringRadius = baseRadius * (1.3 + r * 0.3) * pulseScale
          const alpha = Math.max(0, 0.35 - r * 0.1)
          ctx.beginPath()
          ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2)
          ctx.strokeStyle = color.replace(/[\d.]+\)$/, `${alpha})`)
          ctx.lineWidth = 1.5
          ctx.stroke()
        }
      }

      // ── THINKING: spinner de arco ───────────────────────────────
      if (state === 'thinking') {
        const spinRadius = baseRadius * 1.5
        ctx.beginPath()
        ctx.arc(cx, cy, spinRadius, phaseRef.current, phaseRef.current + Math.PI * 1.3)
        ctx.strokeStyle = STATE_COLORS.thinking.replace(/[\d.]+\)$/, '0.9)')
        ctx.lineWidth = 2.5
        ctx.lineCap = 'round'
        ctx.stroke()
      }

      // ── SPEAKING: onda senoidal sobre el orbe ──────────────────
      if (state === 'speaking') {
        const waveY  = cy
        const waveW  = baseRadius * 1.6
        const startX = cx - waveW
        const endX   = cx + waveW
        const amp    = baseRadius * 0.18

        ctx.save()
        // Clip al círculo para que la onda quede dentro del orbe
        ctx.beginPath()
        ctx.arc(cx, cy, baseRadius * pulseScale * 0.95, 0, Math.PI * 2)
        ctx.clip()

        ctx.beginPath()
        ctx.moveTo(startX, waveY)
        const steps = 60
        for (let i = 0; i <= steps; i++) {
          const x = startX + (endX - startX) * (i / steps)
          const t = (x - startX) / (endX - startX)
          // Dos ondas superpuestas para aspecto orgánico
          const y = waveY
            + Math.sin(t * Math.PI * 4 + phaseRef.current * 2.5) * amp
            + Math.sin(t * Math.PI * 6 + phaseRef.current * 1.8) * amp * 0.4
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.stroke()
        ctx.restore()
      }

      animRef.current = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(animRef.current)
  }, [state, volume])

  return (
    <div className="flex flex-col items-center gap-3">
      <canvas
        ref={canvasRef}
        width={200}
        height={200}
        className="cursor-pointer drop-shadow-lg"
      />
      <span
        className="text-xs font-medium tracking-wide transition-colors duration-300"
        style={{ color: STATE_COLORS[state].replace(/[\d.]+\)$/, '1)') }}
      >
        {STATE_LABELS[state]}
      </span>
    </div>
  )
}
