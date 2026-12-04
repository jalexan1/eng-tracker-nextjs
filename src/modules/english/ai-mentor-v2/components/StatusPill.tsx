'use client'

import type { OrbState } from './VoiceOrb'

interface StatusPillProps {
  state: OrbState
}

const PILL_CONFIG: Record<OrbState, { label: string; dot: string; bg: string; text: string }> = {
  idle:      { label: 'Listo',         dot: 'bg-indigo-400', bg: 'bg-indigo-950/60',  text: 'text-indigo-300' },
  listening: { label: 'Escuchando',    dot: 'bg-green-400 animate-pulse', bg: 'bg-green-950/60',   text: 'text-green-300' },
  thinking:  { label: 'Procesando',   dot: 'bg-yellow-400 animate-pulse', bg: 'bg-yellow-950/60',  text: 'text-yellow-300' },
  speaking:  { label: 'Respondiendo', dot: 'bg-blue-400 animate-pulse',   bg: 'bg-blue-950/60',    text: 'text-blue-300' },
  error:     { label: 'Error',         dot: 'bg-red-400',    bg: 'bg-red-950/60',     text: 'text-red-300' },
}

export function StatusPill({ state }: StatusPillProps) {
  const cfg = PILL_CONFIG[state]
  return (
    <div
      className={`
        flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium
        transition-all duration-300 backdrop-blur-sm border border-white/5
        ${cfg.bg} ${cfg.text}
      `}
    >
      <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </div>
  )
}
