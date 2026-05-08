import { useEffect, useMemo, useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { supabase } from '../../lib/supabase'
import { fetchProducts } from '../../lib/inventory'
import { updateEquipmentStatus } from '../../lib/inventory'
import { deleteEquipmentMovement } from '../../lib/inventory'
import type { EquipmentMovementReport, EquipmentStatus, Product } from '../../types'
import { EQUIPMENT_STATUS_LABELS, EQUIPMENT_STATUS_COLORS } from '../../types'
import { Pagination } from '../../components/ui/Pagination'
import { canAccessMovements } from '../../lib/permissions'
import { fetchOffices, type Office } from '../../lib/offices'

const ALL_STATUSES = Object.keys(EQUIPMENT_STATUS_LABELS) as EquipmentStatus[]

interface MovementRow extends EquipmentMovementReport {
  office_id?: string | null
  product_id?: string | null
  client_name?: string | null
}

type ManualMovementType =
  | 'entrada_proveedor'
  | 'entrada_recuperado'
  | 'asignado_usuario'
  | 'asignado_uso_interno'
  | 'asignado_tecnico'
  | 'salida_venta'
  | 'traspaso_salida'
  | 'traspaso_entrada'
  | 'salida_desecho'
  | 'ajuste_inventario'
  | 'entrada_recompra'
  | 'transito_garantia'
  | 'entrada_garantia'

const MOVEMENT_DEFINITIONS: Record<ManualMovementType, {
  label: string
  toStatus: EquipmentStatus
  notePrefix: string
  requiresDestinationOffice?: boolean
}> = {
  entrada_proveedor: { label: 'Entrada - Proveedor', toStatus: 'new', notePrefix: 'Entrada proveedor' },
  entrada_recuperado: { label: 'Entrada - Equipo recuperado', toStatus: 'returned', notePrefix: 'Entrada recuperado' },
  asignado_usuario: { label: 'Asignado - Usuario', toStatus: 'assigned-client', notePrefix: 'Asignado usuario' },
  asignado_uso_interno: { label: 'Asignado - Uso interno', toStatus: 'used-maintenance', notePrefix: 'Asignado uso interno' },
  asignado_tecnico: { label: 'Asignado - Técnico', toStatus: 'assigned-technician', notePrefix: 'Asignado técnico' },
  salida_venta: { label: 'Salida - Venta de equipo', toStatus: 'archived', notePrefix: 'Salida venta' },
  traspaso_salida: { label: 'Traspaso - Salida', toStatus: 'in-stock', notePrefix: 'Traspaso salida', requiresDestinationOffice: true },
  traspaso_entrada: { label: 'Traspaso - Entrada', toStatus: 'in-stock', notePrefix: 'Traspaso entrada' },
  salida_desecho: { label: 'Salida - Desecho', toStatus: 'archived', notePrefix: 'Salida desecho' },
  ajuste_inventario: { label: 'Ajuste de inventario', toStatus: 'in-stock', notePrefix: 'Ajuste inventario' },
  entrada_recompra: { label: 'Entrada - Recompra', toStatus: 'used', notePrefix: 'Entrada recompra' },
  transito_garantia: { label: 'Tránsito - Garantía', toStatus: 'maintenance', notePrefix: 'Tránsito garantía' },
  entrada_garantia: { label: 'Entrada - Equipo de garantía', toStatus: 'used', notePrefix: 'Entrada garantía' },
}

export const MovementsPage = () => {
  const { profile } = useCurrentUser()
  const [movements, setMovements] = useState<MovementRow[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 12

  // Filters
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [filterProductName, setFilterProductName] = useState('')
  const [filterSearchText, setFilterSearchText] = useState('')
  const [filterTransitionFrom, setFilterTransitionFrom] = useState<EquipmentStatus | ''>('')
  const [filterTransitionTo, setFilterTransitionTo] = useState<EquipmentStatus | ''>('')

  // Manual movement modal
  const [showModal, setShowModal] = useState(false)
  const [manualEquipmentId, setManualEquipmentId] = useState('')
  const [manualMovementType, setManualMovementType] = useState<ManualMovementType>('ajuste_inventario')
  const [manualNotes, setManualNotes] = useState('')
  const [manualCurrentStatus, setManualCurrentStatus] = useState<EquipmentStatus | null>(null)
  const [manualResolvedEquipmentId, setManualResolvedEquipmentId] = useState<string | null>(null)
  const [offices, setOffices] = useState<Office[]>([])
  const [manualTargetOfficeId, setManualTargetOfficeId] = useState('')
  const [manualSubmitting, setManualSubmitting] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)
  const [deletingMovementId, setDeletingMovementId] = useState<string | null>(null)
  const [movementToDelete, setMovementToDelete] = useState<MovementRow | null>(null)

  // Equipment timeline modal
  const [timelineEquipmentId, setTimelineEquipmentId] = useState<string | null>(null)
  const [timelineRows, setTimelineRows] = useState<MovementRow[]>([])
  const [timelineLoading, setTimelineLoading] = useState(false)

  const canManage = profile?.role ? canAccessMovements(profile.role) : false
  const canCorrectMovements = profile?.role === 'superuser'

  const getAllowedMovementTypes = (status: EquipmentStatus | null): ManualMovementType[] => {
    if (!status) return ['ajuste_inventario']
    if (status === 'assigned-client') return ['entrada_recuperado', 'ajuste_inventario']
    if (status === 'defective') return ['salida_desecho', 'ajuste_inventario']
    if (status === 'maintenance') return ['entrada_garantia', 'salida_desecho', 'ajuste_inventario']
    if (status === 'archived') return ['entrada_recompra', 'ajuste_inventario']
    return [
      'entrada_proveedor',
      'entrada_recuperado',
      'asignado_usuario',
      'asignado_uso_interno',
      'asignado_tecnico',
      'salida_venta',
      'traspaso_salida',
      'traspaso_entrada',
      'transito_garantia',
      'ajuste_inventario',
    ]
  }

  const load = async () => {
    setIsLoading(true)
    setError(null)
    try {
      let query = supabase
        .from('equipment_movement_report')
        .select('*')
        .order('moved_at', { ascending: false })
        .limit(500)

      if (dateFrom) query = query.gte('moved_at', dateFrom)
      if (dateTo) query = query.lte('moved_at', dateTo + 'T23:59:59')
      if (filterTransitionFrom) query = query.eq('from_status', filterTransitionFrom)
      if (filterTransitionTo) query = query.eq('to_status', filterTransitionTo)

      const { data, error: qErr } = await query
      if (qErr) throw qErr
      const movementRows = (data as MovementRow[]) ?? []

      const equipmentIds = Array.from(new Set(movementRows.map((row) => row.equipment_id)))
      let equipmentClientMap = new Map<string, string>()
      if (equipmentIds.length > 0) {
        const { data: equipmentWithClients } = await supabase
          .from('equipment')
          .select('id, client:client_id(full_name)')
          .in('id', equipmentIds)

        equipmentClientMap = new Map(
          ((equipmentWithClients ?? []) as Array<{ id: string; client?: { full_name?: string } | null }>)
            .map((row) => [row.id, row.client?.full_name ?? '']),
        )
      }

      setMovements(
        movementRows.map((row) => ({
          ...row,
          client_name: equipmentClientMap.get(row.equipment_id) ?? null,
        })),
      )

      const prods = await fetchProducts()
      setProducts(prods)
      if (canCorrectMovements) {
        const officeList = await fetchOffices()
        setOffices(officeList.filter((o) => o.is_active))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error loading movements')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { void load() }, [dateFrom, dateTo, filterTransitionFrom, filterTransitionTo])
  useEffect(() => { setPage(1) }, [dateFrom, dateTo, filterProductName, filterSearchText, filterTransitionFrom, filterTransitionTo])

  const openTimeline = async (equipmentId: string) => {
    setTimelineEquipmentId(equipmentId)
    setTimelineLoading(true)
    try {
      const { data, error: qErr } = await supabase
        .from('equipment_movement_report')
        .select('*')
        .eq('equipment_id', equipmentId)
        .order('moved_at', { ascending: true })
      if (qErr) throw qErr
      setTimelineRows((data as MovementRow[]) ?? [])
    } catch (e) {
      setTimelineRows([])
    } finally {
      setTimelineLoading(false)
    }
  }

  const resolveEquipmentIdentifier = async (identifier: string) => {
    const value = identifier.trim()
    if (!value) return null
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (uuidRegex.test(value)) {
      const { data } = await supabase
        .from('equipment')
        .select('id, status')
        .eq('id', value)
        .maybeSingle()
      if (data) return data
    }
    const { data } = await supabase
      .from('equipment')
      .select('id, status')
      .or(`barcode.eq.${value},serial_number.eq.${value}`)
      .maybeSingle()
    return data ?? null
  }

  const fetchCurrentStatus = async (identifier: string) => {
    const resolved = await resolveEquipmentIdentifier(identifier)
    setManualResolvedEquipmentId(resolved?.id ?? null)
    setManualCurrentStatus((resolved?.status as EquipmentStatus | undefined) ?? null)
  }

  const handleManualEquipmentBlur = async () => {
    if (manualEquipmentId.trim()) {
      await fetchCurrentStatus(manualEquipmentId.trim())
    }
  }

  const submitManualMovement = async () => {
    if (!manualEquipmentId.trim() || !manualCurrentStatus || !manualResolvedEquipmentId) {
      setManualError('Ingresa primero un identificador válido (UUID, MAC o serie).')
      return
    }
    const movementDef = MOVEMENT_DEFINITIONS[manualMovementType]
    const notesPrefix = movementDef.notePrefix
    const destinationOfficeNote = movementDef.requiresDestinationOffice && manualTargetOfficeId
      ? ` · Oficina destino: ${manualTargetOfficeId}`
      : ''
    if (movementDef.requiresDestinationOffice && !manualTargetOfficeId) {
      setManualError('Selecciona la oficina destino para el traspaso.')
      return
    }
    setManualSubmitting(true)
    setManualError(null)
    try {
      await updateEquipmentStatus(
        manualResolvedEquipmentId,
        manualCurrentStatus,
        movementDef.toStatus,
        {
          notes: `${notesPrefix}${destinationOfficeNote}${manualNotes ? ` · ${manualNotes}` : ''}`.trim(),
          office_id: movementDef.requiresDestinationOffice ? manualTargetOfficeId || undefined : undefined,
        },
      )
      setShowModal(false)
      setManualEquipmentId('')
      setManualNotes('')
      setManualCurrentStatus(null)
      setManualResolvedEquipmentId(null)
      setManualTargetOfficeId('')
      setManualMovementType('ajuste_inventario')
      void load()
    } catch (e) {
      setManualError(e instanceof Error ? e.message : 'Failed to apply movement')
    } finally {
      setManualSubmitting(false)
    }
  }

  const openCorrectionFromRow = async (movement: MovementRow) => {
    setShowModal(true)
    setManualError(null)
    setManualEquipmentId(movement.equipment_id)
    setManualMovementType('ajuste_inventario')
    setManualNotes(`Corrección de movimiento ${movement.id}: ajuste por captura errónea.`)
    await fetchCurrentStatus(movement.equipment_id)
  }

  const handleDeleteMovement = async (movement: MovementRow) => {
    setMovementToDelete(movement)
  }

  const confirmDeleteMovement = async () => {
    if (!movementToDelete) return

    setDeletingMovementId(movementToDelete.id)
    setError(null)
    try {
      await deleteEquipmentMovement(movementToDelete.id)
      setMovements((current) => current.filter((row) => row.id !== movementToDelete.id))
      setTimelineRows((current) => current.filter((row) => row.id !== movementToDelete.id))
      setMovementToDelete(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el movimiento')
    } finally {
      setDeletingMovementId(null)
    }
  }

  const exportCsv = () => {
    const visible = filterProductName
      ? movements.filter(m => m.product_name === filterProductName)
      : movements
    const header = ['Código de barras', 'Serie', 'Producto', 'SKU', 'De', 'A', 'Perfil origen', 'Perfil destino', 'Movido por', 'Oficina', 'Notas', 'Fecha movimiento']
    const rows = visible.map(m => [
      m.barcode ?? '',
      m.serial_number ?? '',
      m.product_name ?? '',
      m.sku ?? '',
      EQUIPMENT_STATUS_LABELS[m.from_status] ?? m.from_status,
      EQUIPMENT_STATUS_LABELS[m.to_status] ?? m.to_status,
      m.from_profile_name ?? '',
      m.to_profile_name ?? '',
      m.moved_by_name ?? '',
      m.office_name ?? '',
      m.notes ?? '',
      new Date(m.moved_at).toLocaleString('es-MX'),
    ])
    const csv = [header, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `movements_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const visible = useMemo(
    () => {
      const byProduct = filterProductName
        ? movements.filter((m) => m.product_name === filterProductName)
        : movements

      const search = filterSearchText.trim().toLowerCase()
      if (!search) return byProduct

      return byProduct.filter((m) => {
        const haystack = [
          m.client_name ?? '',
          m.product_name ?? '',
          m.barcode ?? '',
          m.serial_number ?? '',
          m.notes ?? '',
          m.to_profile_name ?? '',
          m.from_profile_name ?? '',
        ].join(' ').toLowerCase()
        return haystack.includes(search)
      })
    },
    [movements, filterProductName, filterSearchText],
  )
  const pagedVisible = useMemo(
    () => visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [visible, page],
  )

  if (!profile) return <p className="text-slate-300">Debes iniciar sesión.</p>
  if (!canManage) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Movements</h2>
        <p className="mt-2 text-slate-400">Solo admin, supervisor o superusuario pueden ver movimientos.</p>
      </section>
    )
  }

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="rounded border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold text-slate-100">Movements</h2>
            <p className="mt-1 text-sm text-slate-400">What changed, who changed it, and why.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              onClick={exportCsv}
              className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700"
            >
              Exportar CSV
            </button>
            {canCorrectMovements && (
              <button
                onClick={() => {
                  setShowModal(true)
                  setManualError(null)
                  setManualMovementType('ajuste_inventario')
                  setManualTargetOfficeId('')
                }}
                className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500"
                aria-label="Corrección manual"
                title="Corrección manual"
              >
                <span className="sm:hidden">+</span>
                <span className="hidden sm:inline">+ Corrección manual</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400">Fecha inicio</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400">Fecha fin</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400">Producto</label>
            <select value={filterProductName} onChange={e => setFilterProductName(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100">
              <option value="">Todos los productos</option>
              {products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex min-w-[230px] flex-col gap-1">
            <label className="text-xs text-slate-400">Buscar cliente/servicio/MAC</label>
            <input
              type="text"
              value={filterSearchText}
              onChange={(e) => setFilterSearchText(e.target.value)}
              placeholder="Ej. Pedro Ramírez o 1605_IDLS..."
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400">Estado origen</label>
            <select value={filterTransitionFrom} onChange={e => setFilterTransitionFrom(e.target.value as EquipmentStatus | '')}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100">
              <option value="">Cualquiera</option>
              {ALL_STATUSES.map(s => <option key={s} value={s}>{EQUIPMENT_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400">Estado destino</label>
            <select value={filterTransitionTo} onChange={e => setFilterTransitionTo(e.target.value as EquipmentStatus | '')}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100">
              <option value="">Cualquiera</option>
              {ALL_STATUSES.map(s => <option key={s} value={s}>{EQUIPMENT_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
          {(dateFrom || dateTo || filterProductName || filterSearchText || filterTransitionFrom || filterTransitionTo) && (
            <div className="flex flex-col justify-end">
              <button onClick={() => { setDateFrom(''); setDateTo(''); setFilterProductName(''); setFilterSearchText(''); setFilterTransitionFrom(''); setFilterTransitionTo('') }}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded border border-slate-800 bg-slate-900 p-4">
        <>
        <p className="mb-3 text-xs text-slate-500">{visible.length} registro{visible.length !== 1 ? 's' : ''}</p>
        {error ? (
          <p className="text-red-400">{error}</p>
        ) : isLoading ? (
          <div className="flex items-center gap-3 py-8 text-slate-400">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-500" />
            Cargando movimientos…
          </div>
        ) : visible.length === 0 ? (
          <p className="text-slate-400">No hay movimientos con los filtros actuales.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700 text-left text-xs text-slate-400">
                  <th className="px-3 py-2 font-semibold">Equipo</th>
                  <th className="px-3 py-2 font-semibold">Cliente / servicio</th>
                  <th className="px-3 py-2 font-semibold">Transición</th>
                  <th className="px-3 py-2 font-semibold">Perfil origen → destino</th>
                  <th className="px-3 py-2 font-semibold">Movido por</th>
                  <th className="px-3 py-2 font-semibold">Oficina</th>
                  <th className="px-3 py-2 font-semibold">Notas</th>
                  <th className="px-3 py-2 font-semibold">Fecha</th>
                  <th className="px-3 py-2 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {pagedVisible.map(m => (
                  <tr key={m.id} className="border-b border-slate-800 hover:bg-slate-900/60">
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-100">{m.product_name}</p>
                      <p className="font-mono text-xs text-slate-500">{m.barcode ?? m.serial_number ?? '—'}</p>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-300">{m.client_name ?? '—'}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${EQUIPMENT_STATUS_COLORS[m.from_status]}`}>
                          {EQUIPMENT_STATUS_LABELS[m.from_status]}
                        </span>
                        <span className="text-slate-500">→</span>
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${EQUIPMENT_STATUS_COLORS[m.to_status]}`}>
                          {EQUIPMENT_STATUS_LABELS[m.to_status]}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-400">
                      {m.from_profile_name ?? '—'} → {m.to_profile_name ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-300">{m.moved_by_name ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-slate-400">{m.office_name ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-slate-400 max-w-[160px] truncate" title={m.notes ?? ''}>{m.notes ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(m.moved_at).toLocaleString('es-MX')}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void openTimeline(m.equipment_id)}
                          className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-400 hover:text-slate-100"
                        >
                          Historial
                        </button>
                        {canCorrectMovements ? (
                          <button
                            onClick={() => void openCorrectionFromRow(m)}
                            className="rounded border border-indigo-700 px-2 py-1 text-xs text-indigo-300 hover:bg-indigo-900/30"
                            title="Crear movimiento de corrección"
                          >
                            Corregir
                          </button>
                        ) : null}
                        {canCorrectMovements ? (
                          <button
                            onClick={() => void handleDeleteMovement(m)}
                            disabled={deletingMovementId === m.id}
                            className="rounded border border-red-700 px-2 py-1 text-xs text-red-300 hover:bg-red-900/30 disabled:opacity-50"
                            title="Eliminar movimiento erróneo"
                          >
                            {deletingMovementId === m.id ? 'Eliminando…' : 'Eliminar'}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              page={page}
              totalItems={visible.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        )}
        </>
      </div>

      {/* Manual Movement Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="mb-4 text-lg font-semibold text-slate-100">Corrección manual de movimiento</h3>
            <p className="mb-3 text-xs text-slate-400">
              Nota: el historial no se edita; se agrega un nuevo movimiento correctivo para mantener trazabilidad.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">ID de equipo</label>
                <input
                  value={manualEquipmentId}
                  onChange={e => setManualEquipmentId(e.target.value)}
                  onBlur={() => void handleManualEquipmentBlur()}
                  placeholder="UUID, MAC o número de serie"
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
                {manualCurrentStatus && (
                  <p className="mt-1 text-xs text-slate-400">
                    Estado actual: <span className={`ml-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${EQUIPMENT_STATUS_COLORS[manualCurrentStatus]}`}>{EQUIPMENT_STATUS_LABELS[manualCurrentStatus]}</span>
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Tipo de movimiento</label>
                <select
                  value={manualMovementType}
                  onChange={e => setManualMovementType(e.target.value as ManualMovementType)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100">
                  {getAllowedMovementTypes(manualCurrentStatus).map((type) => (
                    <option key={type} value={type}>
                      {MOVEMENT_DEFINITIONS[type].label}
                    </option>
                  ))}
                </select>
              </div>
              {MOVEMENT_DEFINITIONS[manualMovementType].requiresDestinationOffice ? (
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Oficina destino</label>
                  <select
                    value={manualTargetOfficeId}
                    onChange={(e) => setManualTargetOfficeId(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Selecciona una oficina destino</option>
                    {offices.map((office) => (
                      <option key={office.id} value={office.id}>
                        {office.code} - {office.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs text-slate-400">Motivo / notas</label>
                <textarea value={manualNotes} onChange={e => setManualNotes(e.target.value)} rows={3}
                  placeholder="Obligatorio para transiciones sensibles…"
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100" />
              </div>
              {manualError && <p className="text-xs text-red-400">{manualError}</p>}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowModal(false)}
                className="rounded border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
                Cancelar
              </button>
              <button onClick={() => void submitManualMovement()} disabled={manualSubmitting}
                className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
                {manualSubmitting ? 'Guardando…' : 'Aplicar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Timeline Modal */}
      {timelineEquipmentId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">Historial del equipo</h3>
              <button onClick={() => setTimelineEquipmentId(null)} className="text-slate-400 hover:text-slate-100">✕</button>
            </div>
            {timelineLoading ? (
              <div className="flex items-center gap-3 py-6 text-slate-400">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-500" />
                Cargando historial…
              </div>
            ) : timelineRows.length === 0 ? (
              <p className="text-slate-400">No se encontraron movimientos.</p>
            ) : (
              <ol className="relative ml-3 space-y-4 border-l border-slate-700">
                {timelineRows.map((m) => (
                  <li key={m.id} className="ml-4">
                    <div className="absolute -left-1.5 mt-1 h-3 w-3 rounded-full border-2 border-indigo-500 bg-slate-900" />
                    <p className="text-xs text-slate-500">{new Date(m.moved_at).toLocaleString('es-MX')}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${EQUIPMENT_STATUS_COLORS[m.from_status]}`}>
                        {EQUIPMENT_STATUS_LABELS[m.from_status]}
                      </span>
                      <span className="text-slate-500">→</span>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${EQUIPMENT_STATUS_COLORS[m.to_status]}`}>
                        {EQUIPMENT_STATUS_LABELS[m.to_status]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Por <span className="text-slate-300">{m.moved_by_name ?? '—'}</span>
                      {m.notes ? <span className="ml-2 text-slate-500">— {m.notes}</span> : null}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
      {movementToDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Eliminar movimiento</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Eliminar este movimiento del historial?
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Esta acción no revierte automáticamente el estado actual del equipo.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovementToDelete(null)}
                disabled={deletingMovementId === movementToDelete.id}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteMovement()}
                disabled={deletingMovementId === movementToDelete.id}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deletingMovementId === movementToDelete.id ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
