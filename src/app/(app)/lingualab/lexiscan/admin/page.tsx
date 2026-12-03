'use client'

/**
 * /lingualab/lexiscan/admin
 *
 * Módulo ADMIN exclusivo — vista de tabla completa para gestión de registros.
 * NO reutiliza componentes ni lógica de la vista del alumno (/lingualab/lexiscan).
 *
 * CRUD:
 *   C — botón "Nueva Página" → /lingualab/lexiscan/upload
 *   R — tabla con todos los campos y datos relacionados
 *   U — edición inline por fila (title, bookName, pageNumber, status)
 *   D — delete individual + bulk con confirmación
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

// ── Types ────────────────────────────────────────────────────────────────────

type PageStatus = 'processing' | 'ready' | 'error'

interface AdminRecord {
  // Identificadores
  id:              string
  userId:          string
  // Metadatos editables
  title:           string | null
  bookName:        string | null
  pageNumber:      number | null
  // Estado
  status:          PageStatus
  errorMessage:    string | null
  // Auditoría
  createdAt:       string
  updatedAt:       string
  // Contenido
  imageUrl:        string | null
  rawTextPreview:  string | null
  // Versiones de texto
  versionCount:    number
  latestVersion:   number
  latestSource:    string | null
  latestVersionAt: string | null
  // Conteos
  verbCount:       number
  sentenceCount:   number
  // Evaluación
  evalCount:       number
  evalScore:       number | null
  evalStatus:      string | null
}

interface EditState {
  title:      string
  bookName:   string
  pageNumber: string
  status:     PageStatus
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CFG: Record<PageStatus, { label: string; bg: string; dot: string }> = {
  ready:      { label: 'Listo',      bg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300', dot: 'bg-emerald-500' },
  processing: { label: 'Procesando', bg: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',       dot: 'bg-amber-500'   },
  error:      { label: 'Error',      bg: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',               dot: 'bg-red-500'     },
}

function StatusBadge({ status }: { status: PageStatus }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.error
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.bg}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

function shortId(id: string | null | undefined) {
  if (!id || typeof id !== 'string') return '—'
  return id.slice(0, 8)
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

function fmtSource(s: string | null) {
  if (!s) return '—'
  return s === 'manual' ? '👤 Manual' : '🤖 IA'
}

// ── Component ────────────────────────────────────────────────────────────────

export default function AdminPage() {
  const [records, setRecords]       = useState<AdminRecord[]>([])
  const [loading, setLoading]       = useState(true)
  const [apiError, setApiError]     = useState<string | null>(null)
  const [filterStatus, setFilter]   = useState<PageStatus | 'all'>('all')
  const [selected, setSelected]     = useState<Set<string>>(new Set())
  const [editingId, setEditingId]   = useState<string | null>(null)
  const [editForm, setEditForm]     = useState<EditState | null>(null)
  const [saving, setSaving]         = useState(false)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [bulkWorking, setBulkWorking] = useState(false)
  const [toast, setToast]           = useState<{ msg: string; ok: boolean } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── toast ────────────────────────────────────────────────────────────────
  function notify(msg: string, ok = true) {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ msg, ok })
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }

  // ── fetch ────────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true)
    setApiError(null)
    try {
      const res  = await fetch('/api/lingualab/lexiscan/admin/pages')
      const data = await res.json() as { pages?: AdminRecord[]; error?: string }
      if (!res.ok) { setApiError(`HTTP ${res.status}: ${data.error ?? 'Error desconocido'}`); return }
      setRecords(data.pages ?? [])
    } catch (e) {
      setApiError(`Error de red: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // ── derived ──────────────────────────────────────────────────────────────
  const visible = filterStatus === 'all' ? records : records.filter(r => r.status === filterStatus)
  const counts  = records.reduce<Record<string, number>>((a, r) => { a[r.status] = (a[r.status] ?? 0) + 1; return a }, {})
  const allSel  = visible.length > 0 && visible.every(r => selected.has(r.id))

  // ── selection ────────────────────────────────────────────────────────────
  function toggleAll()      { allSel ? setSelected(new Set()) : setSelected(new Set(visible.map(r => r.id))) }
  function toggleOne(id: string) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  // ── edit ─────────────────────────────────────────────────────────────────
  function startEdit(r: AdminRecord) {
    setEditingId(r.id)
    setEditForm({ title: r.title ?? '', bookName: r.bookName ?? '', pageNumber: r.pageNumber != null ? String(r.pageNumber) : '', status: r.status })
  }
  function cancelEdit() { setEditingId(null); setEditForm(null) }

  async function saveEdit(id: string) {
    if (!editForm) return
    setSaving(true)
    try {
      const body = {
        title:      editForm.title.trim()      || null,
        bookName:   editForm.bookName.trim()   || null,
        pageNumber: editForm.pageNumber !== '' ? Number(editForm.pageNumber) : null,
        status:     editForm.status,
      }
      const res  = await fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const data = await res.json() as { page?: AdminRecord; error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Error al guardar')
      setRecords(prev => prev.map(r => r.id === id ? { ...r, ...data.page } : r))
      cancelEdit()
      notify('Cambios guardados')
    } catch (e) { notify(e instanceof Error ? e.message : 'Error', false) }
    finally { setSaving(false) }
  }

  // ── delete one ───────────────────────────────────────────────────────────
  async function deleteOne(id: string) {
    if (!confirm('¿Eliminar esta página y todos sus datos?\nEsta acción no se puede deshacer.')) return
    setDeletingIds(prev => new Set(prev).add(id))
    try {
      const res  = await fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, { method: 'DELETE' })
      const data = await res.json() as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Error al eliminar')
      setRecords(prev => prev.filter(r => r.id !== id))
      setSelected(prev => { const n = new Set(prev); n.delete(id); return n })
      notify('Página eliminada')
    } catch (e) { notify(e instanceof Error ? e.message : 'Error', false) }
    finally { setDeletingIds(prev => { const n = new Set(prev); n.delete(id); return n }) }
  }

  // ── bulk delete ──────────────────────────────────────────────────────────
  async function bulkDelete() {
    const ids = [...selected]
    if (!ids.length) return
    if (!confirm(`¿Eliminar ${ids.length} página(s) y todos sus datos?\nEsta acción no se puede deshacer.`)) return
    setBulkWorking(true)
    try {
      await Promise.all(ids.map(id => fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, { method: 'DELETE' })))
      setRecords(prev => prev.filter(r => !selected.has(r.id)))
      setSelected(new Set())
      notify(`${ids.length} página(s) eliminada(s)`)
    } catch (e) { notify(e instanceof Error ? e.message : 'Error en eliminación masiva', false) }
    finally { setBulkWorking(false) }
  }

  // ── render ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 md:p-6">

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-xl
          ${toast.ok ? 'bg-gray-900 text-white' : 'bg-red-600 text-white'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Admin · LexiScan</h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {records.length} registro(s) en total — vista exclusiva de administrador
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void load()}
            className="rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
          >
            ↻ Recargar
          </button>
          <Link
            href="/lingualab/lexiscan/upload"
            className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white transition"
          >
            + Nueva Página
          </Link>
        </div>
      </div>

      {/* Error */}
      {apiError && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {apiError}
          <button onClick={() => void load()} className="ml-3 underline text-xs">Reintentar</button>
        </div>
      )}

      {/* Filtros */}
      <div className="mb-3 flex flex-wrap gap-2">
        {(['all', 'ready', 'processing', 'error'] as const).map(s => (
          <button key={s} onClick={() => { setFilter(s); setSelected(new Set()) }}
            className={`rounded-full px-3 py-1 text-xs font-medium border transition
              ${filterStatus === s
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-indigo-400'}`}>
            {s === 'all' ? `Todos (${records.length})` : `${STATUS_CFG[s].label} (${counts[s] ?? 0})`}
          </button>
        ))}
      </div>

      {/* Barra bulk */}
      {selected.size > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 px-4 py-2">
          <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">{selected.size} seleccionado(s)</span>
          <button onClick={() => void bulkDelete()} disabled={bulkWorking}
            className="rounded px-3 py-1 text-xs font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 transition">
            {bulkWorking ? 'Eliminando…' : 'Eliminar seleccionados'}
          </button>
          <button onClick={() => setSelected(new Set())} className="text-xs text-gray-500 hover:text-gray-700">
            Cancelar
          </button>
        </div>
      )}

      {/* Tabla */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-gray-400 text-sm">
          <svg className="mr-2 h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
          Cargando…
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 py-16 text-center text-gray-400 text-sm">
          No hay registros con este filtro.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-gray-900 text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <tr>
                <th className="w-10 px-3 py-3 text-left">
                  <input type="checkbox" checked={allSel} onChange={toggleAll}
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                </th>
                <th className="px-3 py-3 text-left">ID</th>
                <th className="px-3 py-3 text-left">Título</th>
                <th className="px-3 py-3 text-left">Libro</th>
                <th className="px-3 py-3 text-left">Pág.</th>
                <th className="px-3 py-3 text-left">Estado</th>
                <th className="px-3 py-3 text-left">Versiones</th>
                <th className="px-3 py-3 text-center">Verbos</th>
                <th className="px-3 py-3 text-center">Oraciones</th>
                <th className="px-3 py-3 text-left">Evaluación</th>
                <th className="px-3 py-3 text-left">Creado</th>
                <th className="px-3 py-3 text-left">Actualizado</th>
                <th className="px-3 py-3 text-left">Acciones</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {visible.map((r) => {
                const isEditing = editingId === r.id
                const isDeleting = deletingIds.has(r.id)

                return (
                  <tr key={r.id}
                    className={`transition-colors
                      ${selected.has(r.id) ? 'bg-indigo-50 dark:bg-indigo-950/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'}
                      ${isDeleting ? 'opacity-40 pointer-events-none' : ''}`}>

                    {/* Checkbox */}
                    <td className="px-3 py-2.5">
                      <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)}
                        className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                    </td>

                    {/* ID + userId */}
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-xs text-gray-500" title={r.id}>{shortId(r.id)}…</div>
                      <div className="font-mono text-xs text-gray-300 dark:text-gray-600" title={r.userId}>
                        u:{shortId(r.userId)}
                      </div>
                    </td>

                    {/* Título */}
                    <td className="px-3 py-2.5 max-w-[180px]">
                      {isEditing && editForm ? (
                        <input value={editForm.title} placeholder="Sin título"
                          onChange={e => setEditForm(f => f && ({ ...f, title: e.target.value }))}
                          className="w-full rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
                      ) : (
                        <div>
                          <div className="font-medium text-gray-900 dark:text-gray-100 truncate max-w-[160px]" title={r.title ?? ''}>
                            {r.title ?? <span className="italic text-gray-400">sin título</span>}
                          </div>
                          {r.rawTextPreview && (
                            <div className="text-xs text-gray-400 truncate max-w-[160px] mt-0.5" title={r.rawTextPreview}>
                              {r.rawTextPreview}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Libro */}
                    <td className="px-3 py-2.5 min-w-[120px]">
                      {isEditing && editForm ? (
                        <input value={editForm.bookName} placeholder="Libro"
                          onChange={e => setEditForm(f => f && ({ ...f, bookName: e.target.value }))}
                          className="w-full rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
                      ) : (
                        <span className="text-gray-600 dark:text-gray-400 text-xs">{r.bookName ?? '—'}</span>
                      )}
                    </td>

                    {/* Página # */}
                    <td className="px-3 py-2.5 w-14">
                      {isEditing && editForm ? (
                        <input type="number" value={editForm.pageNumber} placeholder="—"
                          onChange={e => setEditForm(f => f && ({ ...f, pageNumber: e.target.value }))}
                          className="w-14 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
                      ) : (
                        <span className="text-gray-600 dark:text-gray-400 text-xs">{r.pageNumber ?? '—'}</span>
                      )}
                    </td>

                    {/* Estado */}
                    <td className="px-3 py-2.5">
                      {isEditing && editForm ? (
                        <select value={editForm.status}
                          onChange={e => setEditForm(f => f && ({ ...f, status: e.target.value as PageStatus }))}
                          className="rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500">
                          <option value="ready">Listo</option>
                          <option value="processing">Procesando</option>
                          <option value="error">Error</option>
                        </select>
                      ) : (
                        <div>
                          <StatusBadge status={r.status} />
                          {r.status === 'error' && r.errorMessage && (
                            <div className="mt-1 text-xs text-red-500 max-w-[150px] truncate" title={r.errorMessage}>
                              {r.errorMessage}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Versiones de texto */}
                    <td className="px-3 py-2.5 text-xs">
                      <div className="text-gray-700 dark:text-gray-300 font-medium">
                        {r.versionCount === 0 ? '—' : `v${r.latestVersion} / ${r.versionCount} vers.`}
                      </div>
                      {r.latestSource && (
                        <div className="text-gray-400">{fmtSource(r.latestSource)}</div>
                      )}
                      {r.latestVersionAt && (
                        <div className="text-gray-400">{fmtDate(r.latestVersionAt)}</div>
                      )}
                    </td>

                    {/* Verbos */}
                    <td className="px-3 py-2.5 text-center">
                      <span className={`text-xs font-medium ${r.verbCount > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-300 dark:text-gray-600'}`}>
                        {r.verbCount}
                      </span>
                    </td>

                    {/* Oraciones */}
                    <td className="px-3 py-2.5 text-center">
                      <span className={`text-xs font-medium ${r.sentenceCount > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-300 dark:text-gray-600'}`}>
                        {r.sentenceCount}
                      </span>
                    </td>

                    {/* Evaluación */}
                    <td className="px-3 py-2.5 text-xs">
                      {r.evalCount === 0 ? (
                        <span className="text-gray-300 dark:text-gray-600">Sin eval.</span>
                      ) : (
                        <div>
                          <div className="text-gray-700 dark:text-gray-300">{r.evalCount} eval.</div>
                          {r.evalScore != null && (
                            <div className="font-medium text-indigo-600 dark:text-indigo-400">
                              {r.evalScore.toFixed(0)}%
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Creado */}
                    <td className="px-3 py-2.5 text-xs text-gray-400 whitespace-nowrap">
                      {fmtDate(r.createdAt)}
                    </td>

                    {/* Actualizado */}
                    <td className="px-3 py-2.5 text-xs text-gray-400 whitespace-nowrap">
                      {fmtDate(r.updatedAt)}
                    </td>

                    {/* Acciones */}
                    <td className="px-3 py-2.5">
                      {isEditing ? (
                        <div className="flex gap-1">
                          <button onClick={() => void saveEdit(r.id)} disabled={saving}
                            className="rounded px-2.5 py-1 text-xs font-medium bg-green-600 hover:bg-green-700 text-white disabled:opacity-50 transition">
                            {saving ? '…' : '💾 Guardar'}
                          </button>
                          <button onClick={cancelEdit} disabled={saving}
                            className="rounded px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition">
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-1">
                          <button onClick={() => startEdit(r)}
                            className="rounded px-2.5 py-1 text-xs font-medium border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition">
                            Editar
                          </button>
                          <button onClick={() => void deleteOne(r.id)} disabled={isDeleting}
                            className="rounded px-2.5 py-1 text-xs font-medium border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40 transition">
                            {isDeleting ? '…' : 'Eliminar'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && (
        <p className="mt-3 text-xs text-gray-400 dark:text-gray-600">
          Mostrando {visible.length} de {records.length} registros
          {filterStatus !== 'all' ? ` · filtro: ${STATUS_CFG[filterStatus].label}` : ''}
        </p>
      )}
    </div>
  )
}
