import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { adjustNonSerializedStockQuantity, fetchEquipment, fetchProducts } from '../../lib/inventory'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import type { Equipment, EquipmentStatus, Product } from '../../types'
import { EQUIPMENT_STATUS_LABELS, EQUIPMENT_STATUS_COLORS } from '../../types'
import { Pagination } from '../../components/ui/Pagination'
import { canAccessEquipment } from '../../lib/permissions'

export const EquipmentPage = () => {
  const { profile } = useCurrentUser()
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 15
  const [quantityTarget, setQuantityTarget] = useState<Equipment | null>(null)
  const [targetQuantityInput, setTargetQuantityInput] = useState('')
  const [isAdjustingQuantity, setIsAdjustingQuantity] = useState(false)
  const [filters, setFilters] = useState<{
    status?: EquipmentStatus
  }>({})

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      try {
        const [equipmentData, productsData] = await Promise.all([
          fetchEquipment({
            office_id: profile?.office_id ?? undefined,
            status: filters.status,
          }),
          fetchProducts(),
        ])
        const list = equipmentData as Equipment[]
        setEquipment(
          profile?.role === 'technician'
            ? list.filter((item) => item.assigned_to_profile_id === profile.id)
            : list,
        )
        setProducts(productsData)
      } catch (err) {
        console.error(err)
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los equipos')
      } finally {
        setIsLoading(false)
      }
    }

    void load()
  }, [profile?.office_id, filters])

  const canViewEquipment = profile?.role ? canAccessEquipment(profile.role) : false

  if (!canViewEquipment) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Equipos</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para ver equipos.</p>
      </section>
    )
  }

  const ALL_STATUSES = Object.keys(EQUIPMENT_STATUS_LABELS) as EquipmentStatus[]
  const isSuperuser = profile?.role === 'superuser'
  const availableStatuses: EquipmentStatus[] = ['new', 'in-stock', 'used', 'returned']
  const availableCountByProduct = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of equipment) {
      if (!availableStatuses.includes(item.status)) continue
      map.set(item.product_id, (map.get(item.product_id) ?? 0) + 1)
    }
    return map
  }, [equipment])
  type DisplayRow =
    | { kind: 'serialized'; item: Equipment; quantity: number }
    | { kind: 'nonSerialized'; item: Equipment; quantity: number }
  const displayRows = useMemo<DisplayRow[]>(() => {
    const serializedRows: DisplayRow[] = []
    const nonSerializedByProduct = new Map<string, { item: Equipment; quantity: number }>()

    for (const item of equipment) {
      const isSerialized = Boolean(item.barcode || item.serial_number)
      if (isSerialized) {
        serializedRows.push({ kind: 'serialized', item, quantity: 1 })
        continue
      }
      const current = nonSerializedByProduct.get(item.product_id)
      if (!current) {
        nonSerializedByProduct.set(item.product_id, { item, quantity: availableCountByProduct.get(item.product_id) ?? 0 })
      }
    }

    const nonSerializedRows: DisplayRow[] = Array.from(nonSerializedByProduct.values()).map((group) => ({
      kind: 'nonSerialized',
      item: group.item,
      quantity: group.quantity,
    }))

    return [...serializedRows, ...nonSerializedRows]
  }, [equipment, availableCountByProduct])
  const pagedRows = useMemo(
    () => displayRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [displayRows, page],
  )

  const openQuantityModal = (item: Equipment) => {
    setError(null)
    setQuantityTarget(item)
    const current = item.barcode || item.serial_number
      ? 1
      : (availableCountByProduct.get(item.product_id) ?? 0)
    setTargetQuantityInput(String(current))
  }

  const closeQuantityModal = () => {
    if (isAdjustingQuantity) return
    setQuantityTarget(null)
  }

  const confirmAdjustQuantity = async () => {
    if (!quantityTarget) return
    const parsed = Number(targetQuantityInput)
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Ingresa una cantidad válida (0 o mayor).')
      return
    }
    setIsAdjustingQuantity(true)
    setError(null)
    try {
      await adjustNonSerializedStockQuantity({
        product_id: quantityTarget.product_id,
        office_id: quantityTarget.office_id,
        target_quantity: parsed,
      })
      const [equipmentData, productsData] = await Promise.all([
        fetchEquipment({
          office_id: profile?.office_id ?? undefined,
          status: filters.status,
        }),
        fetchProducts(),
      ])
      const list = equipmentData as Equipment[]
      setEquipment(
        profile?.role === 'technician'
          ? list.filter((item) => item.assigned_to_profile_id === profile.id)
          : list,
      )
      setProducts(productsData)
      setQuantityTarget(null)
    } catch (adjustError) {
      setError(adjustError instanceof Error ? adjustError.message : 'No se pudo ajustar la cantidad.')
    } finally {
      setIsAdjustingQuantity(false)
    }
  }

  const exportEquipmentToExcel = () => {
    if (displayRows.length === 0) {
      setError('No hay equipos para exportar con el filtro actual.')
      return
    }
    setError(null)
    const rows = displayRows.map((row) => {
      const item = row.item
      const product = products.find((p) => p.id === item.product_id)
      const isSerialized = row.kind === 'serialized'
      const statusLabel = EQUIPMENT_STATUS_LABELS[item.status] ?? item.status
      const fecha = item.assigned_at
        ? new Date(item.assigned_at).toLocaleString('es-MX')
        : new Date(item.created_at).toLocaleString('es-MX')
      return {
        'ID equipo': item.id,
        SKU: product?.sku ?? '',
        Producto: product?.name ?? '',
        'Código de barras': isSerialized ? item.barcode ?? '' : 'No serializado',
        Serie: isSerialized ? item.serial_number ?? '' : 'No serializado',
        Estado: statusLabel,
        'Cantidad disponible': row.quantity,
        'Asignado a técnico': item.assigned_to_profile_id ? 'Sí' : 'No',
        'ID cliente (comodato)': item.client_id ?? '',
        Fecha: fecha,
        Tipo: isSerialized ? 'Serializado' : 'No serializado (agrupado)',
      }
    })
    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Equipos')
    const dateTag = new Date().toISOString().slice(0, 10)
    const statusSlug = filters.status ?? 'todos'
    XLSX.writeFile(workbook, `inventario_equipos_${dateTag}_${statusSlug}.xlsx`)
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Inventario de Equipos</h2>
        <p className="mt-2 text-sm text-slate-400">
          Seguimiento del ciclo de vida completo: bodega → técnico → cliente → devolución.
        </p>
      </div>

      {/* Status quick-filter chips */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => {
            setPage(1)
            setFilters({})
          }}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            !filters.status ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Todos
        </button>
        {ALL_STATUSES.map(s => (
          <button
            key={s}
            onClick={() => {
              setPage(1)
              setFilters(cur => ({ ...cur, status: cur.status === s ? undefined : s }))
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              filters.status === s
                ? `${EQUIPMENT_STATUS_COLORS[s]} text-white`
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {EQUIPMENT_STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-semibold text-slate-100">
            Equipos{filters.status ? ` — ${EQUIPMENT_STATUS_LABELS[filters.status]}` : ''}
            <span className="ml-2 text-sm font-normal text-slate-400">({equipment.length})</span>
          </h3>
          <button
            type="button"
            onClick={exportEquipmentToExcel}
            disabled={isLoading || displayRows.length === 0}
            className="shrink-0 rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Exportar a Excel
          </button>
        </div>

        {error ? (
          <p className="mt-4 text-red-400">{error}</p>
        ) : isLoading ? (
          <p className="mt-4 text-slate-400">Cargando equipos…</p>
        ) : displayRows.length === 0 ? (
          <p className="mt-4 text-slate-400">No se encontraron equipos con este filtro.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700 text-left">
                  <th className="px-3 py-2 font-semibold text-slate-300">Producto</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Código de barras</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Serie</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Estado</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Cantidad disponible</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Asignado a</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Fecha</th>
                  {isSuperuser ? <th className="px-3 py-2 font-semibold text-slate-300">Ajuste</th> : null}
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((row) => {
                  const item = row.item
                  const product = products.find((p) => p.id === item.product_id)
                  const statusLabel = EQUIPMENT_STATUS_LABELS[item.status] ?? item.status
                  const statusColor = EQUIPMENT_STATUS_COLORS[item.status] ?? 'bg-slate-600'
                  const isSerialized = row.kind === 'serialized'
                  const availableQuantity = row.quantity
                  return (
                    <tr key={`${row.kind}-${item.id}-${item.product_id}`} className="border-b border-slate-800 hover:bg-slate-900/60">
                      <td className="px-3 py-2 text-slate-200 font-medium">{product?.name ?? '—'}</td>
                      <td className="px-3 py-2 font-mono text-slate-400 text-xs">{isSerialized ? item.barcode ?? '—' : 'No serializado'}</td>
                      <td className="px-3 py-2 font-mono text-slate-400 text-xs">{isSerialized ? item.serial_number ?? '—' : 'No serializado'}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold text-white ${statusColor}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-300 text-xs">
                        {availableQuantity}
                      </td>
                      <td className="px-3 py-2 text-slate-400 text-xs">
                        {item.assigned_to_profile_id ? 'Ver técnico' : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-500 text-xs">
                        {item.assigned_at
                          ? new Date(item.assigned_at).toLocaleDateString('es-MX')
                          : new Date(item.created_at).toLocaleDateString('es-MX')}
                      </td>
                      {isSuperuser ? (
                        <td className="px-3 py-2">
                          {row.kind === 'nonSerialized' ? (
                            <button
                              type="button"
                              onClick={() => openQuantityModal(item)}
                              className="rounded border border-slate-700 px-2 py-1 text-xs text-sky-300 hover:bg-slate-800"
                            >
                              Editar
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">Serializado</span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pagination
              page={page}
              totalItems={displayRows.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>
      {quantityTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Ajustar cantidad disponible</h3>
            <p className="mt-2 text-sm text-slate-300">
              Corrige existencias por captura en el producto seleccionado.
            </p>
            <div className="mt-4">
              <label className="block space-y-1 text-sm">
                <span>Cantidad disponible</span>
                <input
                  type="number"
                  min={0}
                  value={targetQuantityInput}
                  onChange={(e) => setTargetQuantityInput(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                />
              </label>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Solo aplica a productos no serializados (sin barcode/serie).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeQuantityModal}
                disabled={isAdjustingQuantity}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmAdjustQuantity()}
                disabled={isAdjustingQuantity}
                className="rounded bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {isAdjustingQuantity ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
