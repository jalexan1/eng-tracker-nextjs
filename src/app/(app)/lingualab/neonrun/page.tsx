'use client'

/**
 * Neon Run English
 * Misiones de vocabulario en escenas de ciudad nocturna con parallax de profundidad real.
 * Carga vía iframe → el ONNX runtime (28 MB) y los modelos (19 MB + 5 MB)
 * solo se descargan cuando el usuario abre esta página.
 */

import { useState } from 'react'

export default function NeonRunPage() {
  const [fullscreen, setFullscreen] = useState(false)
  const iframeSrc = '/games/neonrun/?tab=neon'

  return (
    <div className={`flex flex-col ${fullscreen ? 'fixed inset-0 z-50 bg-[#0e1422]' : 'h-full min-h-[calc(100vh-64px)]'}`}>

      {/* ── Header ── */}
      <div className={`flex items-center justify-between gap-3 px-5 py-3 border-b border-border flex-shrink-0 ${fullscreen ? 'bg-[#0e1422]' : 'bg-surface'}`}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-yellow-500/20 flex items-center justify-center flex-shrink-0">
            <span className="text-base">🌆</span>
          </div>
          <div>
            <h1 className="text-sm font-bold text-white leading-tight">Neon Run English</h1>
            <p className="text-[10px] text-gray-500">4 misiones · vocabulario visual · parallax con IA</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Fallback: abrir en nueva pestaña */}
          <a
            href={iframeSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-border text-gray-500 hover:border-indigo-500/40 hover:text-indigo-300 transition-colors"
            title="Abrir en pestaña nueva (si el juego va lento aquí)"
          >
            <span>↗</span> Nueva pestaña
          </a>

          {/* Fullscreen toggle */}
          <button
            onClick={() => setFullscreen((f) => !f)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-border text-gray-500 hover:border-yellow-500/40 hover:text-yellow-300 transition-colors"
          >
            <span>{fullscreen ? '⊡' : '⛶'}</span>
            {fullscreen ? 'Reducir' : 'Pantalla completa'}
          </button>

          {fullscreen && (
            <button
              onClick={() => setFullscreen(false)}
              className="p-1.5 rounded-lg text-gray-500 hover:bg-white/8 hover:text-white transition-colors"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ── Info strip — solo carga inicial ── */}
      <div className="flex items-center gap-2 px-5 py-2 bg-yellow-500/5 border-b border-yellow-500/15 text-[10px] text-yellow-600 flex-shrink-0">
        <span>⚡</span>
        <span>Primera vez: descarga ~52 MB de modelos IA (solo una vez). Después de eso, carga instantáneo.</span>
        <span className="text-gray-600 ml-auto">Requiere Chrome o Edge para el efecto parallax · Firefox muestra imágenes planas</span>
      </div>

      {/* ── Iframe ── */}
      <div className="flex-1 relative">
        <iframe
          src={iframeSrc}
          className="absolute inset-0 w-full h-full border-0"
          allow="camera; microphone; accelerometer; gyroscope; screen-wake-lock"
          title="Neon Run English — Misiones de vocabulario"
          loading="lazy"
        />
      </div>
    </div>
  )
}
