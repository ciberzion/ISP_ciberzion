import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { fetchOffices, type Office } from '../../lib/offices'
import {
  deleteStockThreshold,
  fetchLowStockAlerts,
  fetchProducts,
  upsertStockThreshold,
} from '../../lib/inventory'
import { canManageStockThresholds } from '../../lib/permissions'
import {
  STOCK_CATEGORY_LABELS,
  STOCK_CATEGORY_ORDER,
  URGENCY_META,
  categorizeStockAlert,
  compareStockAlerts,
  getStockAlertUrgency,
  isPriorityStockAlert,
  type StockCategoryId,
} from '../../lib/stockAlertsDisplay'
import { Trash2 } from 'lucide-react'
import type { LowStockAlert, Product } from '../../types'

export const StockThresholdsPage = () => {
  const { profile } = useCurrentUser()
  const [offices, setOffices] = useState<Office[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [thresholdOfficeId, setThresholdOfficeId] = useState<string>('')
  const [thresholdProductId, setThresholdProductId] = useState<string>('')
  const [thresholdQuantity, setThresholdQuantity] = useState<number>(0)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlert[]>([])
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertsError, setAlertsError] = useState<string | null>(null)
  const [selectedOfficeId, setSelectedOfficeId] = useState<string>('all')
  const [alertCategoryId, setAlertCategoryId] = useState<'all' | StockCategoryId>('all')
  const [alertToDelete, setAlertToDelete] = useState<LowStockAlert | null>(null)
  const [deletingAlertKey, setDeletingAlertKey] = useState<string | null>(null)

  /** Only superuser may load alerts for all offices; supervisors are scoped to their office (RLS + UX). */
  const canFilterAlertsByAllOffices = profile?.role === 'superuser'

  const effectiveOfficeId = useMemo(() => {
    if (!profile) return null
    if (canFilterAlertsByAllOffices) {
      return selectedOfficeId === 'all' ? null : selectedOfficeId
    }
    return profile.office_id ?? null
  }, [profile, selectedOfficeId, canFilterAlertsByAllOffices])

  const loadCatalog = useCallback(async () => {
    if (!profile || !canManageStockThresholds(profile.role)) return
    setCatalogLoading(true)
    setLoadError(null)
    try {
      const [officeList, productList] = await Promise.all([fetchOffices(), fetchProducts()])
      setOffices(officeList.filter((o) => o.is_active))
      setProducts(productList)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar oficinas o productos.')
    } finally {
      setCatalogLoading(false)
    }
  }, [profile])

  const loadAlerts = useCallback(async () => {
    if (!profile || !canManageStockThresholds(profile.role)) return
    setAlertsLoading(true)
    setAlertsError(null)
    try {
      const alerts = await fetchLowStockAlerts(effectiveOfficeId ?? undefined)
      setLowStockAlerts(alerts)
    } catch (err) {
      setAlertsError(
        err instanceof Error ? err.message : 'No se pudieron cargar las alertas de inventario.',
      )
    } finally {
      setAlertsLoading(false)
    }
  }, [profile, effectiveOfficeId])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    void loadAlerts()
  }, [loadAlerts])

  useEffect(() => {
    if (profile?.role === 'supervisor' && profile.office_id) {
      setSelectedOfficeId((prev) => (prev === 'all' ? profile.office_id! : prev))
    }
  }, [profile?.role, profile?.office_id])

  useEffect(() => {
    if (!profile || offices.length === 0) return
    if (thresholdOfficeId) return
    const preferred = profile.office_id && offices.some((o) => o.id === profile.office_id)
      ? profile.office_id
      : offices[0].id
    setThresholdOfficeId(preferred)
  }, [profile, offices, thresholdOfficeId])

  useEffect(() => {
    if (thresholdProductId || products.length === 0) return
    setThresholdProductId(products[0].id)
  }, [products, thresholdProductId])

  if (!profile) return null

  if (!canManageStockThresholds(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Mínimos y alertas</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para configurar umbrales de stock.</p>
        <Link to="/dashboard" className="mt-4 inline-block text-sm text-indigo-400 hover:text-indigo-300">
          Volver al panel
        </Link>
      </section>
    )
  }

  const allLowStockAlerts = lowStockAlerts
  const criticalLowStockAlerts = allLowStockAlerts.filter(isPriorityStockAlert)
  const filteredAlertsForDisplay = allLowStockAlerts
    .filter((a) => alertCategoryId === 'all' || categorizeStockAlert(a) === alertCategoryId)
    .sort(compareStockAlerts)
  const alertsByCategory = new Map<StockCategoryId, LowStockAlert[]>()
  for (const id of STOCK_CATEGORY_ORDER) alertsByCategory.set(id, [])
  for (const a of filteredAlertsForDisplay) {
    const cat = categorizeStockAlert(a)
    alertsByCategory.get(cat)?.push(a)
  }

  const alertRowKey = (a: LowStockAlert) => `${a.office_id}-${a.product_id}`

  const canDeleteAlertRow = (a: LowStockAlert) =>
    profile.role === 'superuser' || (profile.office_id != null && a.office_id === profile.office_id)

  const closeDeleteAlertModal = () => {
    if (deletingAlertKey) return
    setAlertToDelete(null)
  }

  const confirmDeleteAlertThreshold = async () => {
    const target = alertToDelete
    if (!target) return
    setDeletingAlertKey(alertRowKey(target))
    setMessage(null)
    try {
      await deleteStockThreshold({
        office_id: target.office_id,
        product_id: target.product_id,
      })
      setAlertToDelete(null)
      await loadAlerts()
      setMessage('Umbral eliminado. La alerta desaparecerá hasta que definas un nuevo mínimo.')
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'No se pudo eliminar el umbral.'
      const hint =
        /permission denied|42501/i.test(raw)
          ? ' Revisa en Supabase que existan los permisos GRANT en stock_thresholds (migraciones 017/018) y que solo elimines umbrales de tu oficina si eres supervisor.'
          : ''
      setMessage(`${raw}${hint}`)
    } finally {
      setDeletingAlertKey(null)
    }
  }

  const save = async () => {
    if (!thresholdOfficeId || !thresholdProductId || thresholdQuantity < 0) {
      setMessage('Selecciona oficina, producto y una cantidad mínima válida.')
      return
    }
    setIsSaving(true)
    setMessage(null)
    try {
      await upsertStockThreshold({
        office_id: thresholdOfficeId,
        product_id: thresholdProductId,
        min_quantity: thresholdQuantity,
      })
      setMessage('Mínimo guardado correctamente.')
      await loadAlerts()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'No se pudo guardar el mínimo.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-100">Mínimos y alertas</h2>
            <p className="mt-1 text-sm text-slate-400">
              Umbrales por oficina y producto, y vista de lo que está bajo mínimo hoy.
            </p>
          </div>
          <Link to="/dashboard" className="shrink-0 text-sm text-indigo-400 hover:text-indigo-300">
            Ir al panel
          </Link>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-800 pt-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
          {canFilterAlertsByAllOffices ? (
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              <span>Oficina (vista de alertas)</span>
              <select
                value={selectedOfficeId}
                onChange={(event) => setSelectedOfficeId(event.target.value)}
                className="min-w-[10rem] rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="all">Todas</option>
                {offices.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.name}
                  </option>
                ))}
              </select>
            </label>
          ) : profile.role === 'supervisor' && profile.office_id ? (
            <p className="text-xs text-slate-500">
              Alertas de tu oficina asignada (
              {offices.find((o) => o.id === profile.office_id)?.name ?? profile.office_id}).
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-xs text-slate-400">
            <span>Categoría</span>
            <select
              value={alertCategoryId}
              onChange={(event) =>
                setAlertCategoryId(event.target.value as 'all' | StockCategoryId)
              }
              className="min-w-[12rem] max-w-[20rem] rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="all">Todas las categorías</option>
              {STOCK_CATEGORY_ORDER.map((id) => (
                <option key={id} value={id}>
                  {STOCK_CATEGORY_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {loadError ? (
        <div className="rounded border border-red-800 bg-red-900/30 px-4 py-3 text-sm text-red-300">
          {loadError}
        </div>
      ) : null}
      {alertsError ? (
        <div className="rounded border border-red-800 bg-red-900/30 px-4 py-3 text-sm text-red-300">
          {alertsError}
        </div>
      ) : null}

      {/* Inventario bajo mínimo */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h3 className="text-lg font-semibold text-slate-100">Configurar umbral</h3>
        <p className="mt-1 text-xs text-slate-500">
          Al guardar, se actualizan las alertas de la sección superior para esa oficina y producto.
        </p>
        {catalogLoading ? (
          <p className="mt-6 text-sm text-slate-400">Cargando oficinas y productos…</p>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <select
                value={thresholdOfficeId}
                onChange={(event) => setThresholdOfficeId(event.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="">Oficina</option>
                {offices.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.code} - {office.name}
                  </option>
                ))}
              </select>
              <select
                value={thresholdProductId}
                onChange={(event) => setThresholdProductId(event.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 sm:col-span-2"
              >
                <option value="">Producto</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({product.sku})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                value={thresholdQuantity}
                onChange={(event) =>
                  setThresholdQuantity(Math.max(0, Number(event.target.value || 0)))
                }
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                placeholder="Mínimo"
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void save()}
                disabled={isSaving}
                className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isSaving ? 'Guardando…' : 'Guardar mínimo'}
              </button>
              {message ? (
                <p
                  className={`text-xs ${
                    message.includes('correctamente') ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {message}
                </p>
              ) : null}
            </div>
          </>
        )}
      </div>

      <div className="relative overflow-hidden rounded-2xl border-2 border-red-900/55 bg-gradient-to-b from-red-950/50 via-slate-950 to-slate-950 p-6 shadow-xl shadow-red-950/20">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-red-600/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Atención</p>
            <h3 className="mt-1 text-2xl font-bold tracking-tight text-red-50 md:text-3xl">
              Inventario bajo mínimo
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              Prioritarios (antenas, SAI, cable, etc.) y situación más grave primero. Agrupado por categoría como en
              depósito.{' '}
              {canFilterAlertsByAllOffices
                ? 'Arriba, la oficina acota las alertas; la categoría solo filtra esta lista.'
                : 'Como supervisor solo ves tu oficina; la categoría solo filtra esta lista.'}
            </p>
          </div>
          <div className="shrink-0 rounded-xl border border-red-800/60 bg-red-950/40 px-5 py-4 text-center md:text-right">
            <p className="text-xs font-medium uppercase text-red-300">Alertas activas</p>
            {alertsLoading ? (
              <p className="mt-2 text-sm text-slate-500">Cargando…</p>
            ) : (
              <>
                <p className="mt-1 text-4xl font-bold tabular-nums text-red-100">
                  {filteredAlertsForDisplay.length}
                </p>
                {criticalLowStockAlerts.length > 0 ? (
                  <p className="mt-1 text-xs text-orange-300">
                    {criticalLowStockAlerts.length} línea
                    {criticalLowStockAlerts.length === 1 ? '' : 's'} prioritarias (antenas, SAI, cable…)
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">Sin líneas en lista prioritaria</p>
                )}
              </>
            )}
          </div>
        </div>

        {alertsLoading ? (
          <div className="relative mt-8 h-40 animate-pulse rounded-lg border border-slate-800 bg-slate-900/60" />
        ) : filteredAlertsForDisplay.length === 0 ? (
          <p className="relative mt-8 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-6 text-center text-sm text-slate-400">
            No hay productos bajo el mínimo con los filtros actuales.
          </p>
        ) : (
          <div className="relative mt-8 space-y-10">
            {STOCK_CATEGORY_ORDER.map((cat) => {
              const items = (alertsByCategory.get(cat) ?? []).slice().sort(compareStockAlerts)
              if (items.length === 0) return null
              const priorityCount = items.filter(isPriorityStockAlert).length
              return (
                <section key={cat} aria-labelledby={`cat-${cat}`}>
                  <h4
                    id={`cat-${cat}`}
                    className="flex flex-wrap items-baseline gap-2 border-b border-slate-800/80 pb-2 text-base font-semibold text-slate-100"
                  >
                    {STOCK_CATEGORY_LABELS[cat]}
                    <span className="text-sm font-normal text-slate-500">
                      ({items.length} {items.length === 1 ? 'alerta' : 'alertas'}
                      {priorityCount > 0 ? ` · ${priorityCount} prioritarias` : ''})
                    </span>
                  </h4>
                  <ul className="mt-4 space-y-3">
                    {items.map((a) => {
                      const u = getStockAlertUrgency(a)
                      const meta = URGENCY_META[u]
                      return (
                        <li
                          key={`${a.office_id}-${a.product_id}`}
                          className="flex items-start gap-2 sm:gap-3"
                        >
                          <div
                            className={`min-w-0 flex-1 rounded-xl border p-4 transition-colors ${meta.bar} ${meta.ring}`}
                          >
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${meta.text} border-current/40`}
                                >
                                  {meta.label}
                                </span>
                                {isPriorityStockAlert(a) ? (
                                  <span className="rounded-md bg-orange-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-200">
                                    Prioritario
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-2 font-medium leading-snug text-slate-100">
                                {a.product_name}{' '}
                                <span className="font-normal text-slate-500">({a.sku})</span>
                              </p>
                              <p className="mt-0.5 text-sm text-slate-500">{a.office_name}</p>
                              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                                Stock disponible{' '}
                                <span className={`font-semibold ${meta.text}`}>{a.available_quantity}</span>
                                {' · '}
                                Mínimo configurado{' '}
                                <span className="font-medium text-slate-300">{a.min_quantity}</span>
                                {' · '}
                                Faltan <span className="font-semibold text-slate-200">{a.shortage}</span> para cubrir el
                                mínimo.
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
                              <Link
                                to="/movements"
                                className="rounded-lg bg-emerald-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-emerald-500"
                              >
                                Reabastecer
                              </Link>
                              <Link
                                to="/service-orders"
                                className="rounded-lg bg-indigo-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-indigo-500"
                              >
                                Orden de servicio
                              </Link>
                              <Link
                                to="/reports"
                                className="rounded-lg border border-slate-600 bg-slate-800/80 px-3 py-2 text-center text-xs font-semibold text-slate-200 hover:bg-slate-700"
                              >
                                Ver historial
                              </Link>
                            </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (canDeleteAlertRow(a)) setAlertToDelete(a)
                            }}
                            disabled={!canDeleteAlertRow(a) || deletingAlertKey === alertRowKey(a)}
                            aria-label={`Quitar umbral de ${a.product_name} en ${a.office_name}`}
                            title={
                              canDeleteAlertRow(a)
                                ? 'Eliminar umbral (quita esta alerta)'
                                : 'Solo puedes eliminar umbrales de tu oficina, o necesitas rol superusuario.'
                            }
                            className={`shrink-0 rounded-lg border p-2 disabled:opacity-50 ${
                              canDeleteAlertRow(a)
                                ? 'border-slate-700 bg-slate-900/90 text-red-400 hover:border-red-800/60 hover:bg-red-950/40 hover:text-red-300'
                                : 'cursor-not-allowed border-slate-800 bg-slate-950/50 text-slate-600'
                            }`}
                          >
                            {deletingAlertKey === alertRowKey(a) ? (
                              <span className="block min-w-[1rem] text-center text-xs text-slate-400">…</span>
                            ) : (
                              <Trash2 className="h-4 w-4" aria-hidden />
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </div>

      {alertToDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Eliminar umbral</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Quitar el mínimo configurado para{' '}
              <span className="font-semibold text-slate-100">{alertToDelete.product_name}</span> en{' '}
              <span className="font-semibold text-slate-100">{alertToDelete.office_name}</span>?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Se elimina el registro de umbral en esa oficina. La alerta dejará de mostrarse hasta que definas un nuevo
              mínimo.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDeleteAlertModal}
                disabled={Boolean(deletingAlertKey)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteAlertThreshold()}
                disabled={Boolean(deletingAlertKey)}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deletingAlertKey ? 'Eliminando…' : 'Eliminar umbral'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
