'use client'

/**
 * MainShell — wrapper del área de contenido principal.
 * Rutas de juego (neonrun, directions): sin padding, overflow hidden (iframe ocupa todo).
 * El resto: p-6 overflow-y-auto (comportamiento anterior).
 */
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

// Rutas que necesitan espacio completo sin padding (juegos con iframe)
const FULLBLEED_ROUTES = [
  '/lingualab/neonrun',
  '/lingualab/directions',
]

export function MainShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const isFullBleed = FULLBLEED_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(r + '/')
  )

  return (
    <main
      className={
        isFullBleed
          ? 'flex-1 overflow-hidden flex flex-col'
          : 'flex-1 overflow-y-auto p-6'
      }
    >
      {children}
    </main>
  )
}
