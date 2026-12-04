'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { logoutAction } from '@/modules/auth'
import { useSidebar } from './SidebarContext'

// ─── Tipos ─────────────────────────────────────────────────────────────────
interface NavLeaf {
  kind?:     'leaf'
  href:      string
  label:     string
  icon:      string
  disabled?: boolean
  badge?:    string
}

interface NavGroup {
  kind:     'group'
  key:      string
  label:    string
  icon:     string
  children: NavLeaf[]
  defaultOpen?: boolean
}

type NavItem = NavLeaf | NavGroup

// ─── Modo APRENDER — ruta visual tipo mapa de juego ───────────────────────
const LEARN_PATH: Array<{ href: string; label: string; icon: string; disabled?: boolean; badge?: string }> = [
  { href: '/dashboard',                    label: 'Base Camp',         icon: '🏕️' },
  { href: '/lingualab/lexiscan',           label: 'LexiScan',          icon: '🔍' },
  { href: '/lingualab/neonrun',            label: 'Neon Run English',  icon: '🌆' },
  { href: '/lingualab/directions',         label: 'Directions',        icon: '🗺' },
  { href: '/english/decks',               label: 'Flashcards',        icon: '🃏' },
  { href: '/english/bbc',                 label: 'BBC Lessons',       icon: '📺' },
  { href: '/english/irregular-verbs',     label: 'Verb Quest',        icon: '⚡' },
  { href: '/english/videos',              label: 'Video Arena',       icon: '🎬' },
  { href: '/english/ai',                  label: 'AI Mentor',         icon: '🤖' },
  { href: '/english/ai-v2',              label: 'AI Mentor v2',      icon: '🎙️' },
  { href: '/spanish',                     label: 'Español Zone',      icon: '🇪🇸', disabled: true, badge: 'Soon' },
]

// ─── Modo CREAR — secciones admin colapsables ─────────────────────────────
interface AdminSection {
  title:        string
  icon:         string
  key:          string
  defaultOpen?: boolean
  items:        NavItem[]
}

const ADMIN_SECTIONS: AdminSection[] = [
  {
    title: 'LinguaLab',
    icon:  '🧪',
    key:   'linguaLab',
    defaultOpen: true,
    items: [
      {
        kind:        'group',
        key:         'lexiscan-admin',
        label:       'LexiScan',
        icon:        '📖',
        defaultOpen: true,
        children: [
          { href: '/lingualab/lexiscan',        label: 'Mis Páginas',  icon: '📄' },
          { href: '/lingualab/lexiscan/upload',  label: 'Nueva Página', icon: '📸' },
          { href: '/lingualab/lexiscan/admin',   label: 'Admin CRUD',   icon: '🗃️' },
        ],
      },
    ],
  },
  {
    title: 'Inglés',
    icon:  '🇬🇧',
    key:   'english',
    items: [
      { href: '/english/bbc',          label: 'BBC Learning',  icon: '📺' },
      { href: '/english/decks',        label: 'Flashcards',    icon: '🃏' },
      { href: '/english/ai',           label: 'Asistente IA',  icon: '🤖' },
      { href: '/english/ai-v2',        label: 'AI Mentor v2',  icon: '🎙️' },
      {
        kind: 'group',
        key:  'verbs-admin',
        label: 'Verbos Irregulares',
        icon:  '📚',
        children: [
          { href: '/english/irregular-verbs',       label: 'Hub principal', icon: '🏠' },
          { href: '/english/irregular-verbs/video', label: 'Ver Video Rap', icon: '🎬' },
          { href: '/english/verbs/bulk-upload',     label: 'Cargar Verbos', icon: '📥' },
        ],
      },
      {
        kind: 'group',
        key:  'videos-admin',
        label: 'Videos',
        icon:  '🎬',
        children: [
          { href: '/english/videos/import', label: 'Importar Video', icon: '⬆️' },
          { href: '/english/videos',        label: 'Mis Videos',     icon: '📹' },
          { href: '/english/repaso',        label: 'Repaso',         icon: '🔄' },
        ],
      },
    ],
  },
  {
    title: 'Sistema',
    icon:  '⚙️',
    key:   'sistema',
    items: [
      { href: '/sistema/usuarios',   label: 'Usuarios',   icon: '👤' },
      { href: '/sistema/roles',      label: 'Roles',      icon: '🔐' },
      { href: '/sistema/permisos',   label: 'Permisos',   icon: '🛡️' },
      { href: '/settings',           label: 'Parámetros', icon: '⚙️' },
      { href: '/sistema/pendientes', label: 'Pendientes', icon: '📋' },
    ],
  },
]

// ─── Sub-componentes comunes ───────────────────────────────────────────────
function LeafItem({ item, active, indent = false }: { item: NavLeaf; active: boolean; indent?: boolean }) {
  const base = `flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all duration-150 text-sm`
  if (item.disabled) {
    return (
      <div className={`${base} ${indent ? 'ml-5' : ''} text-gray-600 cursor-not-allowed select-none`}>
        <span className="text-sm">{item.icon}</span>
        <span className="flex-1">{item.label}</span>
        {item.badge && (
          <span className="text-[9px] px-1.5 py-0.5 bg-gray-700 text-gray-500 rounded-full font-semibold">{item.badge}</span>
        )}
      </div>
    )
  }
  return (
    <Link
      href={item.href as never}
      className={`${base} ${indent ? 'ml-5' : ''} ${
        active
          ? 'bg-indigo-500/20 text-indigo-300 font-semibold'
          : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
      }`}
    >
      <span>{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge && (
        <span className="text-[9px] px-1.5 py-0.5 bg-indigo-500/20 text-indigo-400 rounded-full font-semibold">{item.badge}</span>
      )}
    </Link>
  )
}

function GroupItem({ group, pathname, open, onToggle }: { group: NavGroup; pathname: string; open: boolean; onToggle: () => void }) {
  const childActive = group.children.some((c) => pathname === c.href || pathname.startsWith(c.href + '/'))
  return (
    <div>
      <button
        onClick={onToggle}
        className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all duration-150 text-sm ${
          childActive ? 'text-indigo-300 bg-indigo-500/10' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
        }`}
      >
        <span>{group.icon}</span>
        <span className="flex-1 text-left">{group.label}</span>
        <span className={`text-gray-500 text-xs transition-transform duration-200 ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && (
        <div className="ml-3 pl-3 border-l border-white/8 mt-0.5 space-y-0.5">
          {group.children.map((child) => (
            <LeafItem
              key={child.href}
              item={child}
              active={pathname === child.href || pathname.startsWith(child.href + '/')}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Modo APRENDER — mapa de progreso ────────────────────────────────────
function LearnSidebar({ pathname }: { pathname: string }) {
  const currentIdx = LEARN_PATH.findIndex((n) => pathname === n.href || pathname.startsWith(n.href + '/'))

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      <p className="text-[9px] font-bold uppercase tracking-widest text-gray-600 px-2 mb-4">Tu camino</p>

      <div className="relative">
        {/* Línea vertical del camino */}
        <div className="absolute left-[22px] top-6 bottom-6 w-0.5 bg-gradient-to-b from-indigo-500/40 via-purple-500/20 to-gray-700/30 rounded-full" />

        <div className="space-y-1">
          {LEARN_PATH.map((node, idx) => {
            const isActive   = pathname === node.href || pathname.startsWith(node.href + '/')
            const isPast     = currentIdx > idx
            const isCurrent  = currentIdx === idx
            const isFuture   = currentIdx < idx
            const isDisabled = node.disabled

            if (isDisabled) {
              return (
                <div key={node.href} className="flex items-center gap-3 px-2 py-1.5 cursor-not-allowed opacity-40">
                  <div className="w-9 h-9 rounded-full border-2 border-dashed border-gray-700 flex items-center justify-center bg-surface z-10 flex-shrink-0">
                    <span className="text-sm grayscale">{node.icon}</span>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600">{node.label}</p>
                    {node.badge && <span className="text-[9px] text-gray-700 font-semibold">{node.badge}</span>}
                  </div>
                </div>
              )
            }

            return (
              <Link key={node.href} href={node.href as never}>
                <div className={`flex items-center gap-3 px-2 py-1.5 rounded-xl transition-all duration-200 group ${
                  isActive ? 'bg-indigo-600/15' : 'hover:bg-white/4'
                }`}>
                  {/* Nodo del mapa */}
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center z-10 flex-shrink-0 transition-all duration-200 ${
                    isCurrent
                      ? 'bg-indigo-600 ring-2 ring-indigo-400/50 ring-offset-1 ring-offset-surface shadow-lg shadow-indigo-500/30'
                      : isPast
                      ? 'bg-indigo-900/60 border border-indigo-500/30'
                      : 'bg-surface border border-white/10 group-hover:border-indigo-500/40'
                  }`}>
                    <span className={`text-sm ${isFuture && !isActive ? 'grayscale opacity-50' : ''}`}>{node.icon}</span>
                  </div>

                  {/* Label */}
                  <div className="min-w-0">
                    <p className={`text-xs font-medium leading-tight ${
                      isCurrent ? 'text-indigo-300' : isPast ? 'text-gray-400' : 'text-gray-500 group-hover:text-gray-300'
                    }`}>
                      {node.label}
                    </p>
                    {isCurrent && (
                      <span className="text-[9px] text-indigo-400 font-semibold">← Estás aquí</span>
                    )}
                    {isPast && (
                      <span className="text-[9px] text-green-500/70">✓ Visitado</span>
                    )}
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </nav>
  )
}

// ─── Modo CREAR — panel admin ─────────────────────────────────────────────
function CreateSidebar({ pathname }: { pathname: string }) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    ADMIN_SECTIONS.forEach((sec) => { if (sec.defaultOpen) init[sec.key] = true })
    return init
  })
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    ADMIN_SECTIONS.forEach((sec) =>
      sec.items.forEach((item) => {
        if (item.kind === 'group') {
          const active = item.children.some((c) => pathname.startsWith(c.href))
          if (active || item.defaultOpen) init[item.key] = true
        }
      }),
    )
    return init
  })

  const toggleSection = (key: string) => setOpenSections((p) => ({ ...p, [key]: !p[key] }))
  const toggleGroup   = (key: string) => setOpenGroups((p) => ({ ...p, [key]: !p[key] }))

  return (
    <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-1">
      {ADMIN_SECTIONS.map((section) => {
        const isOpen = !!openSections[section.key]
        return (
          <div key={section.key}>
            {/* Encabezado de sección colapsable */}
            <button
              onClick={() => toggleSection(section.key)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-gray-500 hover:bg-white/5 hover:text-gray-300 transition-colors text-xs font-semibold uppercase tracking-widest"
            >
              <span>{section.icon}</span>
              <span className="flex-1 text-left">{section.title}</span>
              <span className={`text-gray-600 text-[10px] transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}>›</span>
            </button>

            {isOpen && (
              <div className="mt-0.5 space-y-0.5 mb-2">
                {section.items.map((item) => {
                  if (item.kind === 'group') {
                    return (
                      <GroupItem
                        key={item.key}
                        group={item}
                        pathname={pathname}
                        open={!!openGroups[item.key]}
                        onToggle={() => toggleGroup(item.key)}
                      />
                    )
                  }
                  const leaf = item as NavLeaf
                  return (
                    <LeafItem
                      key={leaf.href}
                      item={leaf}
                      active={pathname === leaf.href || pathname.startsWith(leaf.href + '/')}
                    />
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}

// ─── Sidebar principal ────────────────────────────────────────────────────
export function Sidebar() {
  const pathname = usePathname()
  const [mode, setMode] = useState<'learn' | 'create'>('learn')
  const { collapsed, toggle } = useSidebar()

  return (
    <aside
      className={`${collapsed ? 'w-14' : 'w-56'} bg-surface border-r border-border flex flex-col h-full flex-shrink-0 transition-all duration-300 overflow-hidden`}
    >
      {/* Logo + botón colapso */}
      <div className="px-3 py-4 border-b border-border flex items-center justify-between gap-2 flex-shrink-0">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-bold text-white">L</span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white leading-none truncate">LangTracker</p>
              <p className="text-[9px] text-gray-500 truncate">Plataforma de idiomas</p>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center mx-auto">
            <span className="text-xs font-bold text-white">L</span>
          </div>
        )}
        <button
          onClick={toggle}
          title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
          className={`flex-shrink-0 p-1.5 rounded-lg text-gray-500 hover:bg-white/8 hover:text-gray-200 transition-colors ${collapsed ? 'mx-auto' : ''}`}
        >
          <svg
            className={`w-4 h-4 transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`}
            fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7M18 19l-7-7 7-7" />
          </svg>
        </button>
      </div>

      {/* Toggle Aprender / Crear — solo visible expandido */}
      {!collapsed && (
        <div className="px-3 py-2.5 border-b border-border flex-shrink-0">
          <div className="flex gap-1 p-0.5 bg-black/30 rounded-lg">
            <button
              onClick={() => setMode('learn')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-all duration-200 ${
                mode === 'learn'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/50'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              <span>🎮</span> Aprender
            </button>
            <button
              onClick={() => setMode('create')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-all duration-200 ${
                mode === 'create'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-900/50'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              <span>🛠</span> Crear
            </button>
          </div>
        </div>
      )}

      {/* Íconos modo colapsado */}
      {collapsed && (
        <nav className="flex-1 overflow-y-auto py-3 flex flex-col items-center gap-1">
          {LEARN_PATH.map((node) => {
            const isActive = pathname === node.href || pathname.startsWith(node.href + '/')
            if (node.disabled) return null
            return (
              <Link
                key={node.href}
                href={node.href as never}
                title={node.label}
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-150 text-base ${
                  isActive
                    ? 'bg-indigo-600/20 ring-1 ring-indigo-500/40'
                    : 'hover:bg-white/6'
                }`}
              >
                {node.icon}
              </Link>
            )
          })}
        </nav>
      )}

      {/* Contenido expandido según modo */}
      {!collapsed && (
        mode === 'learn' ? (
          <LearnSidebar pathname={pathname} />
        ) : (
          <CreateSidebar pathname={pathname} />
        )
      )}

      {/* Cerrar sesión */}
      <div className={`${collapsed ? 'px-1' : 'px-2'} py-3 border-t border-border flex-shrink-0`}>
        <form action={logoutAction}>
          <button
            type="submit"
            title="Cerrar sesión"
            className={`${collapsed ? 'w-9 h-9 mx-auto' : 'w-full px-3'} flex items-center justify-center gap-2 py-2 rounded-lg text-gray-500 hover:bg-white/5 hover:text-red-400 transition-colors text-xs`}
          >
            <span>🚪</span>
            {!collapsed && 'Cerrar sesión'}
          </button>
        </form>
      </div>
    </aside>
  )
}
