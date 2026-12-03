'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

// ── Types ────────────────────────────────────────────────────────────────────
type PageStatus = 'processing' | 'ready' | 'error'

interface AdminPage {
  id:           string
  title:        string | null
  bookName:     string | null
  pageNumber:   number | null
  status:       PageStatus
  errorMessage: string | null
  createdAt:    string
  updatedAt:    string | null
  verbCount:    number
  sentenceCount: number
  hasEvaluation: boolean
}

interface EditState {
  title:      string
  bookName:   string
  pageNumber: string
  status:     PageStatus
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const STATUS_LABELS: Record<PageStatus, { label: string; cls: string }> = {
  ready:      { label: '✅ Listo',      cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  processing: { label: '⏳ Procesando', cls: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300' },
  error:      { label: '❌ Error',       cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
}

function StatusBadge({ status }: { status: PageStatus }) {
  const { label, cls } = STATUS_LABELS[status] ?? STATUS_LABELS.error
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {label}
    </span>
  )
}

function shortId(id: string) {
  return id.slice(0, 8) + '…'
}

function fmt(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

// ── Component ────────────────────────────────────────────────────────────────
export default function LexiScanAdminPage() {
  const [pages, setPages]           = useState<AdminPage[]>([])
  const [loading, setLoading]       = useState(true)
  const [error, setError]           = useState<string | null>(null)
  const [filterStatus, setFilter]   = useState<PageStatus | 'all'>('all')
  const [selected, setSelected]     = useState<Set<string>>(new Set())
  const [editingId, setEditingId]   = useState<string | null>(null)
  const [editForm, setEditForm]     = useState<EditState | null>(null)
  const [saving, setSaving]         = useState(false)
  const [deleting, setDeleting]     = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDel]  = useState(false)
  const [toast, setToast]           = useState<{ msg: string; ok: boolean } | null>(null)
  const toastRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── toast ────────────────────────────────────────────────────────────────
  function showToast(msg: string, ok = true) {
    if (toastRef.current) clearTimeout(toastRef.current)
    setToast({ msg, ok })
    toastRef.current = setTimeout(() => setToast(null), 3500)
  }

  // ── fetch ────────────────────────────────────────────────────────────────
  const fetchPages = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res  = await fetch('/api/lingualab/lexiscan/admin/pages')
      const data = await res.json() as { pages?: AdminPage[]; error?: string }
      if (!res.ok) { setError(`HTTP ${res.status}: ${data.error ?? 'Error desconocido'}`); return }
      setPages(data.pages ?? [])
    } catch (e) {
      setError(`Error de red: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void fetchPages() }, [fetchPages])

  // ── filter ───────────────────────────────────────────────────────────────
  const visible = filterStatus === 'all' ? pages : pages.filter(p => p.status === filterStatus)

  // ── selection ────────────────────────────────────────────────────────────
  const allSelected = visible.length > 0 && visible.every(p => selected.has(p.id))
  function toggleAll() {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(visible.map(p => p.id)))
  }
  function toggleOne(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  // ── inline edit ──────────────────────────────────────────────────────────
  function startEdit(p: AdminPage) {
    setEditingId(p.id)
    setEditForm({
      title:      p.title      ?? '',
      bookName:   p.bookName   ?? '',
      pageNumber: p.pageNumber != null ? String(p.pageNumber) : '',
      status:     p.status,
    })
  }

  function cancelEdit() { setEditingId(null); setEditForm(null) }

  async function saveEdit(id: string) {
    if (!editForm) return
    setSaving(true)
    try {
      const body: Record<string, unknown> = {
        title:      editForm.title.trim()      || null,
        bookName:   editForm.bookName.trim()   || null,
        pageNumber: editForm.pageNumber !== '' ? Number(editForm.pageNumber) : null,
        status:     editForm.status,
      }
      const res  = await fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      })
      const data = await res.json() as { page?: AdminPage; error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Error al guardar')
      setPages(prev => prev.map(p => p.id === id ? { ...p, ...data.page } : p))
      cancelEdit()
      showToast('✅ Cambios guardados')
    } catch (e) {
      showToast(`❌ ${e instanceof Error ? e.message : 'Error'}`, false)
    } finally {
      setSaving(false)
    }
  }

  // ── delete one ───────────────────────────────────────────────────────────
  async function deletePage(id: string) {
    if (!confirm('¿Eliminar esta página y todos sus datos asociados?')) return
    setDeleting(prev => new Set(prev).add(id))
    try {
      const res  = await fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, { method: 'DELETE' })
      const data = await res.json() as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Error al eliminar')
      setPages(prev => prev.filter(p => p.id !== id))
      setSelected(prev => { const n = new Set(prev); n.delete(id); return n })
      showToast('🗑️ Página eliminada')
    } catch (e) {
      showToast(`❌ ${e instanceof Error ? e.message : 'Error'}`, false)
    } finally {
      setDeleting(prev => { const n = new Set(prev); n.delete(id); return n })
    }
  }

  // ── bulk delete ──────────────────────────────────────────────────────────
  async function bulkDelete() {
    const ids = [...selected]
    if (ids.length === 0) return
    if (!confirm(`¿Eliminar ${ids.length} página(s) seleccionada(s) y todos sus datos?`)) return
    setBulkDel(true)
    try {
      await Promise.all(ids.map(id =>
        fetch(`/api/lingualab/lexiscan/admin/pages/${id}`, { method: 'DELETE' })
      ))
      setPages(prev => prev.filter(p => !selected.has(p.id)))
      setSelected(new Set())
      showToast(`🗑️ ${ids.length} página(s) eliminada(s)`)
    } catch (e) {
      showToast(`❌ ${e instanceof Error ? e.message : 'Error en eliminación masiva'}`, false)
    } finally {
      setBulkDel(false)
    }
  }

  // ── counts for filter tabs ───────────────────────────────────────────────
  const countsByStatus = pages.reduce<Record<string, number>>((acc, p) => {
    acc[p.status] = (acc[p.status] ?? 0) + 1
    return acc
  }, {})

  // ── render ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 md:p-8">

      {/* ── Toast ── */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg transition-all
          ${toast.ok
            ? 'bg-green-600 text-white'
            : 'bg-red-600 text-white'}`}>
          {toast.msg}
        </div>
      )}

      {/* ── Header ── */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            🗃️ Admin CRUD — LexiScan
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Todos los registros de <code className="font-mono text-xs">lexiscan_pages</code> —
            {' '}{pages.length} en total
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => void fetchPages()}
            className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
          >
            🔄 Recargar
          </button>
          <Link
            href="/lingualab/lexiscan/upload"
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 transition"
          >
            ➕ Nueva Página
          </Link>
        </div>
      </div>

      {/* ── Error ── */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3">
          <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          <button onClick={() => void fetchPages()} className="mt-1 text-xs underline text-red-600">
            Reintentar
          </button>
        </div>
      )}

      {/* ── Filter tabs ── */}
      <div className="mb-4 flex flex-wrap gap-2">
        {(['all', 'ready', 'processing', 'error'] as const).map(s => (
          <button
            key={s}
            onClick={() => { setFilter(s); setSelected(new Set()) }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition
              ${filterStatus === s
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-indigo-400'}`}
          >
            {s === 'all' ? `Todos (${pages.length})` : `${STATUS_LABELS[s].label} (${countsByStatus[s] ?? 0})`}
          </button>
        ))}
      </div>

      {/* ── Bulk actions bar ── */}
      {selected.size > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 px-4 py-2">
          <span className="text-sm text-indigo-700 dark:text-indigo-300 font-medium">
            {selected.size} seleccionada(s)
          </span>
          <button
            onClick={() => void bulkDelete()}
            disabled={bulkDeleting}
            className="rounded px-3 py-1 text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition"
          >
            {bulkDeleting ? 'Eliminando…' : '🗑️ Eliminar seleccionadas'}
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* ── Table ── */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-gray-400">
          <svg className="mr-2 h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
          Cargando…
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 py-16 text-center text-gray-400">
          No hay registros con este filtro.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800 bg-white dark:bg-gray-900 text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                {/* checkbox all */}
                <th className="w-10 px-3 py-3 text-left">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">ID</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Título</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Libro</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Pág.</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Estado</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Verbos</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Oraciones</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Eval.</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Creado</th>
                <th className="px-3 py-3 text-left font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider text-xs">Acciones</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {visible.map((p) => {
                const isEditing = editingId === p.id
                const isDel     = deleting.has(p.id)

                return (
                  <tr
                    key={p.id}
                    className={`transition
                      ${selected.has(p.id) ? 'bg-indigo-50 dark:bg-indigo-950/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}
                      ${isDel ? 'opacity-50' : ''}`}
                  >
                    {/* checkbox */}
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.has(p.id)}
                        onChange={() => toggleOne(p.id)}
                        className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>

                    {/* ID */}
                    <td className="px-3 py-2">
                      <span
                        title={p.id}
                        className="font-mono text-xs text-gray-400 dark:text-gray-500 cursor-help"
                      >
                        {shortId(p.id)}
                      </span>
                    </td>

                    {/* Title — editable */}
                    <td className="px-3 py-2 min-w-[180px]">
                      {isEditing && editForm ? (
                        <input
                          className="w-full rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={editForm.title}
                          onChange={e => setEditForm(f => f && ({ ...f, title: e.target.value }))}
                          placeholder="Sin título"
                        />
                      ) : (
                        <span className="text-gray-900 dark:text-gray-100 font-medium">
                          {p.title ?? <span className="italic text-gray-400">sin título</span>}
                        </span>
                      )}
                    </td>

                    {/* Book name — editable */}
                    <td className="px-3 py-2 min-w-[140px]">
                      {isEditing && editForm ? (
                        <input
                          className="w-full rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={editForm.bookName}
                          onChange={e => setEditForm(f => f && ({ ...f, bookName: e.target.value }))}
                          placeholder="Libro"
                        />
                      ) : (
                        <span className="text-gray-600 dark:text-gray-400">{p.bookName ?? '—'}</span>
                      )}
                    </td>

                    {/* Page number — editable */}
                    <td className="px-3 py-2 w-16">
                      {isEditing && editForm ? (
                        <input
                          type="number"
                          className="w-16 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={editForm.pageNumber}
                          onChange={e => setEditForm(f => f && ({ ...f, pageNumber: e.target.value }))}
                          placeholder="—"
                        />
                      ) : (
                        <span className="text-gray-600 dark:text-gray-400">{p.pageNumber ?? '—'}</span>
                      )}
                    </td>

                    {/* Status — editable */}
                    <td className="px-3 py-2">
                      {isEditing && editForm ? (
                        <select
                          className="rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-2 py-1 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={editForm.status}
                          onChange={e => setEditForm(f => f && ({ ...f, status: e.target.value as PageStatus }))}
                        >
                          <option value="ready">Listo</option>
                          <option value="processing">Procesando</option>
                          <option value="error">Error</option>
                        </select>
                      ) : (
                        <div>
                          <StatusBadge status={p.status} />
                          {p.status === 'error' && p.errorMessage && (
                            <p className="mt-1 text-xs text-red-500 max-w-[200px] truncate" title={p.errorMessage}>
                              {p.errorMessage}
                            </p>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Counts */}
                    <td className="px-3 py-2 text-center text-gray-600 dark:text-gray-400">
                      {p.verbCount}
                    </td>
                    <td className="px-3 py-2 text-center text-gray-600 dark:text-gray-400">
                      {p.sentenceCount}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {p.hasEvaluation
                        ? <span className="text-green-600 dark:text-green-400">✓</span>
                        : <span className="text-gray-300 dark:text-gray-600">—</span>}
                    </td>

                    {/* Created */}
                    <td className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap">
                      {fmt(p.createdAt)}
                    </td>

                    {/* Actions */}
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <div className="flex gap-1">
                          <button
                            onClick={() => void saveEdit(p.id)}
                            disabled={saving}
                            className="rounded px-2 py-1 text-xs font-medium bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 transition"
                          >
                            {saving ? '…' : '💾 Guardar'}
                          </button>
                          <button
                            onClick={cancelEdit}
                            disabled={saving}
                            className="rounded px-2 py-1 text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 transition"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-1">
                          <button
                            onClick={() => startEdit(p)}
                            className="rounded px-2 py-1 text-xs font-medium border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition"
                          >
                            ✏️ Editar
                          </button>
                          <button
                            onClick={() => void deletePage(p.id)}
                            disabled={isDel}
                            className="rounded px-2 py-1 text-xs font-medium border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40 transition"
                          >
                            {isDel ? '…' : '🗑️'}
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

      {/* ── Footer summary ── */}
      {!loading && (
        <p className="mt-4 text-xs text-gray-400 dark:text-gray-600">
          Mostrando {visible.length} de {pages.length} registros
          {filterStatus !== 'all' ? ` (filtro: ${STATUS_LABELS[filterStatus].label})` : ''}
        </p>
      )}
    </div>
  )
}
