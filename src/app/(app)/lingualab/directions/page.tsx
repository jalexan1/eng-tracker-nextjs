'use client'

/**
 * Giving Directions
 * Juego de navegación en mapa de ciudad: el usuario guía al personaje
 * por calles usando flechas o botones, escucha frases de dirección y
 * responde preguntas de comprensión.
 * Carga vía iframe → misma instancia de /games/neonrun/ con ?tab=mapa
 */

import { useState } from 'react'

export default function DirectionsPage() {
  const [fullscreen, setFullscreen] = useState(false)
  const iframeSrc = '/games/neonrun/?tab=mapa'

  return (
    <div className={`flex flex-col ${fullscreen ? 'fixed inset-0 z-50 bg-[#0e1422]' : 'h-full min-h-[calc(100vh-64px)]'}`}>

      {/* ── Header ── */}
      <div className={`flex items-center justify-between gap-3 px-5 py-3 border-b border-border flex-shrink-0 ${fullscreen ? 'bg-[#0e1422]' : 'bg-surface'}`}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
            <span className="text-base">🗺</span>
          </div>
          <div>
            <h1 className="text-sm font-bold text-white leading-tight">Giving Directions</h1>
            <p className="text-[10px] text-gray-500">Navega la ciudad · pide y da instrucciones en inglés</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={iframeSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-border text-gray-500 hover:border-blue-500/40 hover:text-blue-300 transition-colors"
            title="Abrir en pestaña nueva"
          >
            <span>↗</span> Nueva pestaña
          </a>

          <button
            onClick={() => setFullscreen((f) => !f)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-border text-gray-500 hover:border-blue-500/40 hover:text-blue-300 transition-colors"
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

      {/* ── Iframe ── */}
      <div className="flex-1 relative">
        <iframe
          src={iframeSrc}
          className="absolute inset-0 w-full h-full border-0"
          allow="camera; microphone; accelerometer; gyroscope; screen-wake-lock"
          title="Giving Directions — Navega la ciudad en inglés"
          loading="lazy"
        />
      </div>
    </div>
  )
}
