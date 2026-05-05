import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { supabase } from '../../lib/supabase'
import { canAccessDashboard } from '../../lib/permissions'
import { EQUIPMENT_STATUS_LABELS, EQUIPMENT_STATUS_COLORS } from '../../types'
import type { EquipmentStatus } from '../../types'
import { fetchOffices, type Office } from '../../lib/offices'

interface StockByStatus {
  status: EquipmentStatus
  quantity: number
}

interface TechnicianLoad {
  technician_id: string
  technician_name: string
  active_assignments: number
  pending_justifications: number
}

interface DashboardData {
  stockByStatus: StockByStatus[]
  stockByOffice: Array<{ officeId: string; officeName: string; quantity: number }>
  totalEquipment: number
  pendingJustifications: number
  pendingJustificationsByTechnician: Array<{ technician_id: string; technician_name: string; pending_count: number }>
  todayAppointments: number
  pendingServiceOrders: number
  technicianLoads: TechnicianLoad[]
}

const KpiCard = ({
  label,
  value,
  sub,
  color = 'text-slate-100',
  alert = false,
}: {
  label: string
  value: string | number
  sub?: string
  color?: string
  alert?: boolean
}) => (
  <div className={`rounded border p-5 ${alert ? 'border-red-800 bg-red-900/20' : 'border-slate-800 bg-slate-900'}`}>
    <p className={`text-xs font-medium uppercase tracking-wide ${alert ? 'text-red-400' : 'text-slate-400'}`}>
      {label}
    </p>
    <p className={`mt-1 text-3xl font-bold ${alert ? 'text-red-300' : color}`}>{value}</p>
    {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
  </div>
)

export const DashboardPage = () => {
  const { profile } = useCurrentUser()
  const [data, setData] = useState<DashboardData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offices, setOffices] = useState<Office[]>([])
  const [selectedOfficeId, setSelectedOfficeId] = useState<string>('all')
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string>('all')

  const canChooseOffice = profile?.role ? ['superuser', 'admin', 'supervisor'].includes(profile.role) : false
  const effectiveOfficeId = useMemo(() => {
    if (!profile) return null
    if (canChooseOffice) {
      return selectedOfficeId === 'all' ? null : selectedOfficeId
    }
    return profile.office_id
  }, [profile, selectedOfficeId, canChooseOffice])

  const loadOffices = useCallback(async () => {
    if (!profile || !canChooseOffice) {
      return
    }
    try {
      const officeList = await fetchOffices()
      setOffices(officeList.filter((office) => office.is_active))
    } catch (officeError) {
      console.error(officeError)
    }
  }, [profile, canChooseOffice])

  const loadDashboard = useCallback(async () => {
    if (!profile) return
    setIsLoading(true)
    setError(null)

    try {
      const now = new Date()
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString()

      // Run all KPI queries in parallel
      const [
        stockResult,
        pendingJustResult,
        pendingJustByTechResult,
        todayApptResult,
        pendingOsResult,
        techLoadResult,
      ] = await Promise.all([
        // Stock breakdown by status
        (() => {
          let q = supabase
            .from('equipment')
            .select('status, office_id')
            .eq('is_active', true)
          if (effectiveOfficeId) q = q.eq('office_id', effectiveOfficeId)
          return q
        })(),

        // Pending justification requests
        (() => {
          let q = supabase
            .from('justification_requests')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pending')
          return q
        })(),
        (() => {
          let q = supabase
            .from('justification_requests')
            .select('requested_by_profile_id, requester:requested_by_profile_id(full_name), status')
            .eq('status', 'pending')
          return q
        })(),

        // Today's appointments
        (() => {
          let q = supabase
            .from('appointments')
            .select('id', { count: 'exact', head: true })
            .gte('scheduled_at', todayStart)
            .lt('scheduled_at', todayEnd)
          if (effectiveOfficeId) q = q.eq('office_id', effectiveOfficeId)
          return q
        })(),

        // Pending/draft service orders
        (() => {
          let q = supabase
            .from('service_orders')
            .select('id', { count: 'exact', head: true })
            .in('status', ['draft', 'in-progress'])
          return q
        })(),

        // Technician assignment loads (only for admin/supervisor/superuser)
        (() => {
          if (!['superuser', 'admin', 'supervisor'].includes(profile.role)) {
            return Promise.resolve({ data: [], error: null })
          }
          let q = supabase
            .from('technician_assignments')
            .select('technician_profile_id, profile:technician_profile_id(full_name)')
            .eq('is_active', true)
          return q
        })(),
      ])

      // Aggregate stock by status
      const statusCounts: Record<string, number> = {}
      for (const row of (stockResult.data ?? [])) {
        const s = row.status as string
        statusCounts[s] = (statusCounts[s] ?? 0) + 1
      }
      const stockByStatus: StockByStatus[] = Object.entries(statusCounts)
        .map(([status, quantity]) => ({ status: status as EquipmentStatus, quantity }))
        .sort((a, b) => b.quantity - a.quantity)

      const officeMap = new Map<string, number>()
      for (const row of (stockResult.data ?? []) as Array<{ office_id: string | null }>) {
        const officeId = row.office_id ?? 'sin-oficina'
        officeMap.set(officeId, (officeMap.get(officeId) ?? 0) + 1)
      }
      const officeNameMap = new Map(offices.map((office) => [office.id, office.name]))
      const stockByOffice = Array.from(officeMap.entries())
        .map(([officeId, quantity]) => ({
          officeId,
          officeName: officeNameMap.get(officeId) ?? (officeId === 'sin-oficina' ? 'Sin oficina' : officeId),
          quantity,
        }))
        .sort((a, b) => b.quantity - a.quantity)

      // Aggregate tech loads
      const techMap: Record<string, { name: string; count: number }> = {}
      for (const row of (techLoadResult.data ?? []) as Array<{ technician_profile_id: string; profile?: { full_name?: string } }>) {
        const id = row.technician_profile_id
        if (!techMap[id]) techMap[id] = { name: row.profile?.full_name ?? id, count: 0 }
        techMap[id].count += 1
      }
      const technicianLoads: TechnicianLoad[] = Object.entries(techMap)
        .map(([id, v]) => ({
          technician_id: id,
          technician_name: v.name,
          active_assignments: v.count,
          pending_justifications: 0,
        }))
        .sort((a, b) => b.active_assignments - a.active_assignments)
        .slice(0, 6)

      const justMap: Record<string, { name: string; count: number }> = {}
      for (const row of (pendingJustByTechResult.data ?? []) as Array<{ requested_by_profile_id: string; requester?: { full_name?: string } }>) {
        const id = row.requested_by_profile_id
        if (!id) continue
        if (!justMap[id]) justMap[id] = { name: row.requester?.full_name ?? id, count: 0 }
        justMap[id].count += 1
      }
      const pendingJustificationsByTechnician = Object.entries(justMap)
        .map(([id, v]) => ({
          technician_id: id,
          technician_name: v.name,
          pending_count: v.count,
        }))
        .sort((a, b) => b.pending_count - a.pending_count)

      setData({
        stockByStatus,
        stockByOffice,
        totalEquipment: stockResult.data?.length ?? 0,
        pendingJustifications: pendingJustResult.count ?? 0,
        pendingJustificationsByTechnician,
        todayAppointments: todayApptResult.count ?? 0,
        pendingServiceOrders: pendingOsResult.count ?? 0,
        technicianLoads,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar el dashboard')
    } finally {
      setIsLoading(false)
    }
  }, [profile, effectiveOfficeId, offices])

  useEffect(() => { void loadOffices() }, [loadOffices])
  useEffect(() => { void loadDashboard() }, [loadDashboard])

  if (!profile) return null
  if (!canAccessDashboard(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Panel</h2>
        <p className="mt-2 text-slate-300">No tienes acceso al panel.</p>
      </section>
    )
  }

  const inStockCount = data?.stockByStatus.find(s => s.status === 'in-stock')?.quantity ?? 0
  const newCount = data?.stockByStatus.find(s => s.status === 'new')?.quantity ?? 0
  const reusableUsedCount = (data?.stockByStatus.find(s => s.status === 'used')?.quantity ?? 0)
    + (data?.stockByStatus.find(s => s.status === 'returned')?.quantity ?? 0)
  const assignedClientCount = data?.stockByStatus.find(s => s.status === 'assigned-client')?.quantity ?? 0
  const defectiveCount = data?.stockByStatus.find(s => s.status === 'defective')?.quantity ?? 0
  const warrantyCount = data?.stockByStatus.find(s => s.status === 'maintenance')?.quantity ?? 0
  const obsoleteCount = data?.stockByStatus.find(s => s.status === 'archived')?.quantity ?? 0
  const filteredPendingByTechnician = (data?.pendingJustificationsByTechnician ?? []).filter((tech) =>
    selectedTechnicianId === 'all' ? true : tech.technician_id === selectedTechnicianId,
  )

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-semibold text-slate-100">Panel</h2>
            <p className="mt-1 text-sm text-slate-400">
              {profile.role === 'superuser' && selectedOfficeId === 'all'
                ? 'Vista global — todas las oficinas'
                : canChooseOffice
                  ? 'Elige oficina para acotar métricas, o deja «Todas» para vista global.'
                  : profile.office_id
                    ? 'Tu oficina asignada — métricas acotadas automáticamente.'
                    : 'Vista general de métricas.'}
              {' · '}
              <button
                type="button"
                onClick={() => void loadDashboard()}
                className="text-indigo-400 hover:text-indigo-300 underline"
              >
                Actualizar
              </button>
            </p>
          </div>
          {canChooseOffice ? (
            <label className="flex flex-col gap-1 text-xs text-slate-400 sm:items-end">
              <span>Oficina</span>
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
          ) : null}
        </div>
      </div>

      {error && (
        <div className="rounded border border-red-800 bg-red-900/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded border border-slate-800 bg-slate-900" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* ── KPI cards ── */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total equipos"
              value={data.totalEquipment}
              sub="activos en el sistema"
              color="text-indigo-300"
            />
            <KpiCard
              label="En bodega"
              value={inStockCount}
              sub="disponibles para asignar"
              color="text-emerald-300"
            />
            <KpiCard
              label="Comodato activo"
              value={assignedClientCount}
              sub="instalados en clientes"
              color="text-purple-300"
            />
            <KpiCard
              label="Equipos inservibles"
              value={defectiveCount}
              sub="pendientes de baja"
              color="text-red-300"
              alert={defectiveCount > 0}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Nuevos disponibles"
              value={newCount}
              sub="equipos nuevos listos"
              color="text-blue-300"
            />
            <KpiCard
              label="Usados reutilizables"
              value={reusableUsedCount}
              sub="usados + devueltos funcionales"
              color="text-cyan-300"
            />
            <KpiCard
              label="En garantía"
              value={warrantyCount}
              sub="en mantenimiento/garantía"
              color="text-amber-300"
            />
            <KpiCard
              label="Obsoletos"
              value={obsoleteCount}
              sub="funcionales descontinuados"
              color="text-slate-300"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard
              label="Justificaciones pendientes"
              value={data.pendingJustifications}
              sub="requieren aprobación"
              color="text-orange-300"
              alert={data.pendingJustifications > 0}
            />
            <KpiCard
              label="Citas hoy"
              value={data.todayAppointments}
              sub={new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}
              color="text-blue-300"
            />
            <KpiCard
              label="Órdenes abiertas"
              value={data.pendingServiceOrders}
              sub="en borrador o en progreso"
              color="text-yellow-300"
              alert={data.pendingServiceOrders > 5}
            />
          </div>

          {/* ── Equipment status breakdown ── */}
          {data.stockByStatus.length > 0 && (
            <div className="rounded border border-slate-800 bg-slate-900 p-6">
              <h3 className="text-lg font-semibold text-slate-100">Estado del inventario</h3>
              <div className="mt-4 space-y-2">
                {data.stockByStatus.map(({ status, quantity }) => {
                  const pct = data.totalEquipment > 0 ? Math.round((quantity / data.totalEquipment) * 100) : 0
                  const label = EQUIPMENT_STATUS_LABELS[status] ?? status
                  const colorCls = EQUIPMENT_STATUS_COLORS[status] ?? 'bg-slate-600'
                  return (
                    <div key={status} className="flex items-center gap-2 sm:gap-3">
                      <span className="w-28 shrink-0 text-xs text-slate-400 sm:w-40 sm:text-sm">{label}</span>
                      <div className="flex-1 rounded-full bg-slate-800 h-3 overflow-hidden">
                        <div
                          className={`h-3 rounded-full ${colorCls} transition-all duration-500`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-9 shrink-0 text-right text-xs font-medium text-slate-300 sm:w-10 sm:text-sm">
                        {quantity}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {data.stockByOffice.length > 0 && (
            <div className="rounded border border-slate-800 bg-slate-900 p-6">
              <h3 className="text-lg font-semibold text-slate-100">Equipos por oficina</h3>
              <p className="mt-1 text-xs text-slate-500">Cantidad de equipos activos por sucursal.</p>
              <div className="mt-4 space-y-2">
                {data.stockByOffice.map(({ officeId, officeName, quantity }) => {
                  const pct = data.totalEquipment > 0 ? Math.round((quantity / data.totalEquipment) * 100) : 0
                  return (
                    <div key={officeId} className="flex items-center gap-2 sm:gap-3">
                      <span className="w-36 shrink-0 text-xs text-slate-400 sm:w-48 sm:text-sm">{officeName}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-3 rounded-full bg-indigo-600 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-9 shrink-0 text-right text-xs font-medium text-slate-300 sm:w-10 sm:text-sm">
                        {quantity}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Technician load (admin+ only) ── */}
          {['superuser', 'admin', 'supervisor'].includes(profile.role) && data.technicianLoads.length > 0 && (
            <div className="rounded border border-slate-800 bg-slate-900 p-6">
              <h3 className="text-lg font-semibold text-slate-100">Carga de técnicos</h3>
              <p className="mt-1 text-xs text-slate-500">Equipos activamente asignados por técnico</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.technicianLoads.map(tech => (
                  <div
                    key={tech.technician_id}
                    className={`rounded border p-3 ${
                      tech.active_assignments >= 5
                        ? 'border-red-800 bg-red-900/20'
                        : 'border-slate-700 bg-slate-950'
                    }`}
                  >
                    <p className="text-sm font-medium text-slate-200 truncate">{tech.technician_name}</p>
                    <p className={`text-2xl font-bold mt-1 ${tech.active_assignments >= 5 ? 'text-red-300' : 'text-slate-100'}`}>
                      {tech.active_assignments}
                      <span className="text-xs font-normal text-slate-500 ml-1">equipos</span>
                    </p>
                    {tech.active_assignments >= 5 && (
                      <p className="mt-1 text-xs text-red-400">⚠ Límite de asignación</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {['superuser', 'admin', 'supervisor'].includes(profile.role) && data.pendingJustificationsByTechnician.length > 0 && (
            <div className="rounded border border-slate-800 bg-slate-900 p-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-lg font-semibold text-slate-100">Pendientes por justificar por técnico</h3>
                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <span>Técnico</span>
                  <select
                    value={selectedTechnicianId}
                    onChange={(event) => setSelectedTechnicianId(event.target.value)}
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="all">Todos</option>
                    {data.pendingJustificationsByTechnician.map((tech) => (
                      <option key={tech.technician_id} value={tech.technician_id}>
                        {tech.technician_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="mt-1 text-xs text-slate-500">Consulta rápida de equipos/movimientos con justificación pendiente.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredPendingByTechnician.map((tech) => (
                  <div key={tech.technician_id} className="rounded border border-slate-700 bg-slate-950 p-3">
                    <p className="truncate text-sm font-medium text-slate-200">{tech.technician_name}</p>
                    <p className="mt-1 text-2xl font-bold text-orange-300">
                      {tech.pending_count}
                      <span className="ml-1 text-xs font-normal text-slate-500">pendientes</span>
                    </p>
                  </div>
                ))}
              </div>
              {filteredPendingByTechnician.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No hay pendientes para el técnico seleccionado.</p>
              ) : null}
      </div>
          )}

        </>
      ) : null}
    </section>
  )
}
