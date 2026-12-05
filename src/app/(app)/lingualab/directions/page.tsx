'use client'

import { useState } from 'react'

export default function DirectionsPage() {
  const [isFullscreen, setIsFullscreen] = useState(false)

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
      setIsFullscreen(true)
    } else {
      document.exitFullscreen().catch(() => {})
      setIsFullscreen(false)
    }
  }

  return (
    <div className="flex flex-col h-screen bg-[#0e1422] overflow-hidden">
      {/* Header mínimo */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#26314a] flex-shrink-0 min-h-0">
        <span className="text-xs font-bold text-[#9aa3b8] tracking-widest uppercase select-none">
          Giving Directions
        </span>
        <div className="flex items-center gap-1">
          <a
            href="/games/neonrun/?tab=mapa"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-[#9aa3b8] hover:text-white transition-colors px-2 py-1 rounded hover:bg-[#26314a]"
            title="Abrir en nueva pestaña"
          >
            ↗ Nueva pestaña
          </a>
          <button
            onClick={handleFullscreen}
            className="text-[11px] text-[#9aa3b8] hover:text-white transition-colors px-2 py-1 rounded hover:bg-[#26314a]"
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          >
            {isFullscreen ? '✕' : '⛶'}
          </button>
        </div>
      </div>

      {/* iframe ocupa todo el espacio restante */}
      <div className="flex-1 relative min-h-0">
        <iframe
          src="/games/neonrun/?tab=mapa"
          className="absolute inset-0 w-full h-full border-0"
          title="Giving Directions — práctica interactiva"
          allow="autoplay; clipboard-write; fullscreen"
        />
      </div>
    </div>
  )
}
