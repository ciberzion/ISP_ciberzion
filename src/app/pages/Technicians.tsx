import { useEffect, useMemo, useState } from 'react'
import {
  fetchTechnicianAssignments,
  createTechnicianAssignment,
  updateTechnicianAssignment,
  fetchEquipmentBlocks,
  createEquipmentBlock,
  updateEquipmentBlock,
  fetchJustificationRequests,
  updateJustificationRequest,
  fetchEquipment,
  fetchProducts,
} from '../../lib/inventory'
import { fetchProfiles } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import type {
  TechnicianAssignment,
  EquipmentBlock,
  JustificationRequest,
  Equipment,
  Product,
  Profile,
} from '../../types'
import { Pagination } from '../../components/ui/Pagination'
import { canAccessTechnicianControl, canManageTechnicianControl } from '../../lib/permissions'

/** MAC/serie suelen guardarse sin ":"; la búsqueda debe coincidir con o sin separadores. */
function normalizeHardwareToken(value: string): string {
  return value.replace(/[^a-fA-F0-9]/g, '').toLowerCase()
}

function equipmentMatchesInventorySearch(
  item: Equipment,
  product: Product | undefined,
  searchRaw: string,
): boolean {
  const q = searchRaw.trim()
  if (!q) return true
  const lower = q.toLowerCase()
  const textHaystack = `${item.barcode ?? ''} ${item.serial_number ?? ''} ${product?.name ?? ''} ${product?.sku ?? ''}`.toLowerCase()
  if (textHaystack.includes(lower)) return true
  const normQ = normalizeHardwareToken(q)
  if (normQ.length < 4) return false
  const normB = normalizeHardwareToken(item.barcode ?? '')
  const normS = normalizeHardwareToken(item.serial_number ?? '')
  const idMatches = (id: string) =>
    id.length > 0 && (id === normQ || id.includes(normQ) || normQ.includes(id))
  return idMatches(normB) || idMatches(normS)
}

export const TechniciansPage = () => {
  const { profile } = useCurrentUser()
  const isSuperuser = profile?.role === 'superuser'
  const isAdmin = profile?.role === 'admin'
  const hasGlobalScope = isSuperuser || isAdmin
  const requiresOfficeAssignment = !hasGlobalScope && !profile?.office_id
  const [assignments, setAssignments] = useState<TechnicianAssignment[]>([])
  const [blocks, setBlocks] = useState<EquipmentBlock[]>([])
  const [requests, setRequests] = useState<JustificationRequest[]>([])
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [technicians, setTechnicians] = useState<Profile[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'assignments' | 'blocks' | 'requests' | 'timeline'>('assignments')
  const [technicianFilter, setTechnicianFilter] = useState<string>('')

  useEffect(() => {
    const load = async () => {
      if (!profile) return
      if (!isSuperuser && !profile.office_id) {
        setAssignments([])
        setBlocks([])
        setRequests([])
        setEquipment([])
        setProducts([])
        setTechnicians([])
        setError('Tu perfil no tiene oficina asignada. Solicita asignación de oficina para gestionar inventario y asignaciones.')
        setIsLoading(false)
        return
      }
      setIsLoading(true)
      try {
        const isTechnicianView = profile?.role === 'technician'
        const [
          assignmentsData,
          blocksData,
          requestsData,
          equipmentData,
          productsData,
          techniciansData,
        ] = await Promise.all([
          fetchTechnicianAssignments(
            isTechnicianView
              ? { is_active: true, technician_profile_id: profile?.id }
              : { is_active: true },
          ),
          fetchEquipmentBlocks({ is_active: true }),
          fetchJustificationRequests(
            isTechnicianView
              ? { requested_by_profile_id: profile?.id, status: 'pending' }
              : undefined,
          ),
          fetchEquipment({
            office_id: hasGlobalScope ? undefined : profile?.office_id ?? undefined,
          }),
          fetchProducts(),
          fetchProfiles({ role: 'technician', office_id: hasGlobalScope ? undefined : profile?.office_id ?? undefined }),
        ])

        setAssignments(assignmentsData)
        setBlocks(isTechnicianView ? [] : blocksData)
        setRequests(requestsData)
        if (isTechnicianView) {
          const assignedEquipmentIds = new Set(assignmentsData.map((assignment) => assignment.equipment_id))
          setEquipment(equipmentData.filter((item) => assignedEquipmentIds.has(item.id)))
        } else {
          setEquipment(equipmentData)
        }
        setProducts(productsData)
        setTechnicians(techniciansData)
      } catch (err) {
        console.error(err)
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los datos de técnicos')
      } finally {
        setIsLoading(false)
      }
    }

    void load()
  }, [profile, hasGlobalScope, isSuperuser])

  const canAccessTechnicians = profile?.role ? canAccessTechnicianControl(profile.role) : false
  const canManageTechnicians = profile?.role ? canManageTechnicianControl(profile.role) : false

  if (!canAccessTechnicians) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Control de técnicos</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para acceder a este módulo.</p>
      </section>
    )
  }

  const tabs = [
    { id: 'assignments' as const, label: 'Asignaciones', count: assignments.length },
    ...(profile?.role === 'technician' ? [] : [{ id: 'blocks' as const, label: 'Bloqueos', count: blocks.length }]),
    { id: 'requests' as const, label: 'Solicitudes', count: requests.filter(r => r.status === 'pending').length },
    { id: 'timeline' as const, label: 'Historial' },
  ]

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Control de técnicos</h2>
        <p className="mt-2 text-sm text-slate-300">
          Gestiona asignaciones, controles de acceso y solicitudes de justificación.
        </p>
      </div>

      {/* Tabs */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center space-x-2 rounded px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="rounded bg-slate-700 px-2 py-0.5 text-xs">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="flex min-w-[220px] flex-col gap-1">
            <span className="text-xs text-slate-400">Filtro por técnico</span>
            <select
              value={technicianFilter}
              onChange={(e) => setTechnicianFilter(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="">Todos los técnicos</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.full_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error ? (
          <p className="text-red-400">{error}</p>
        ) : isLoading ? (
          <p className="text-slate-300">Cargando…</p>
        ) : activeTab === 'assignments' ? (
          <TechnicianAssignmentsTab
            assignments={assignments}
            equipment={equipment}
            products={products}
            technicians={technicians}
            technicianFilter={technicianFilter}
            canManage={canManageTechnicians}
            canDelete={profile?.role === 'superuser'}
            requiresOfficeAssignment={requiresOfficeAssignment}
            onUpdate={setAssignments}
          />
        ) : activeTab === 'blocks' ? (
          <EquipmentBlocksTab
            blocks={blocks}
            equipment={equipment}
            products={products}
            technicians={technicians}
            canManage={canManageTechnicians}
            onUpdate={setBlocks}
          />
        ) : activeTab === 'requests' ? (
          <JustificationRequestsTab
            requests={requests}
            equipment={equipment}
            products={products}
            technicians={technicians}
            technicianFilter={technicianFilter}
            canManage={canManageTechnicians}
            onUpdate={setRequests}
          />
        ) : (
          <EquipmentTimelineTab
            equipment={equipment}
            products={products}
            assignments={assignments}
            blocks={blocks}
            requests={requests}
            technicianFilter={technicianFilter}
            technicians={technicians}
          />
        )}
      </div>
    </section>
  )
}

// Sub-components for each tab
const TechnicianAssignmentsTab = ({
  assignments,
  equipment,
  products,
  technicians,
  technicianFilter,
  canManage,
  canDelete,
  requiresOfficeAssignment,
  onUpdate,
}: {
  assignments: TechnicianAssignment[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  technicianFilter: string
  canManage: boolean
  canDelete: boolean
  requiresOfficeAssignment: boolean
  onUpdate: (assignments: TechnicianAssignment[]) => void
}) => {
  const [showForm, setShowForm] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [equipmentSearch, setEquipmentSearch] = useState('')
  const [assignmentToDelete, setAssignmentToDelete] = useState<TechnicianAssignment | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const filteredAssignments = technicianFilter
    ? assignments.filter((assignment) => assignment.technician_profile_id === technicianFilter)
    : assignments
  const pagedAssignments = filteredAssignments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const assignableEquipment = equipment
    .filter((item) => ['new', 'in-stock', 'used', 'returned'].includes(item.status))
    .filter((item) => {
      const product = products.find((p) => p.id === item.product_id)
      return equipmentMatchesInventorySearch(item, product, equipmentSearch)
    })

  const equipmentZeroNotice = useMemo(() => {
    if (assignableEquipment.length > 0) return null
    const baseAssignable = equipment.filter((item) =>
      ['new', 'in-stock', 'used', 'returned'].includes(item.status),
    )
    const q = equipmentSearch.trim()
    if (q) {
      if (baseAssignable.length === 0) {
        return 'No hay equipos en estados asignables (nuevo, en bodega, usado, devuelto) en tu alcance. Si el equipo ya está en otro estado u otra oficina, no aparecerá aquí.'
      }
      return '0 coincidencias con la búsqueda. Revisa MAC/serie (con o sin dos puntos), nombre de producto o SKU; confirma que el equipo esté en estado asignable.'
    }
    if (baseAssignable.length === 0) {
      return 'No hay equipos disponibles para asignar en estados: nuevo, en bodega, usado o devuelto.'
    }
    return null
  }, [equipment, equipmentSearch, assignableEquipment.length])

  const handleCreateAssignment = async (formData: FormData) => {
    setFormError(null)
    if (requiresOfficeAssignment) {
      setFormError('Tu perfil no tiene oficina asignada. Solicita asignación de oficina para crear asignaciones.')
      return
    }
    try {
      const technicianId = formData.get('technician_id') as string
      const equipmentId = formData.get('equipment_id') as string
      const notes = formData.get('notes') as string

      const newAssignment = await createTechnicianAssignment({
        technician_profile_id: technicianId,
        equipment_id: equipmentId,
        notes: notes || undefined,
      })

      onUpdate([...assignments, newAssignment])
      setShowForm(false)
    } catch (err) {
      console.error('No se pudo crear la asignación:', err)
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'No se pudo crear la asignación'
      if (message.includes('ASSIGNMENT_LIMIT_REACHED')) {
        setFormError('Límite alcanzado: el técnico ya tiene el máximo de equipos activos permitido.')
      } else if (message.includes('UNRESOLVED_ASSIGNMENTS')) {
        setFormError('Asignación bloqueada: existen equipos previos sin estado "asignado-cliente" o "usado en mantenimiento". Se requiere justificación y actualización de estado.')
      } else {
        setFormError('No fue posible crear la asignación.')
      }
    }
  }

  const handleToggleAssignment = async (assignment: TechnicianAssignment) => {
    if (!canDelete) {
      setFormError('Solo superusuario puede desactivar/eliminar asignaciones.')
      return
    }
    setFormError(null)
    try {
      const updated = await updateTechnicianAssignment(assignment.id, {
        is_active: !assignment.is_active,
      })
      onUpdate(assignments.map(a => a.id === assignment.id ? updated : a))
    } catch (err) {
      console.error('No se pudo actualizar la asignación:', err)
      setFormError('No se pudo actualizar la asignación')
    }
  }

  const handleRemoveAssignment = async () => {
    if (!canDelete) {
      setFormError('Solo superusuario puede desactivar/eliminar asignaciones.')
      return
    }
    if (!assignmentToDelete) return
    setFormError(null)
    try {
      const updated = await updateTechnicianAssignment(assignmentToDelete.id, {
        is_active: false,
      })
      onUpdate(assignments.map((a) => (a.id === assignmentToDelete.id ? updated : a)).filter((a) => a.is_active))
      setAssignmentToDelete(null)
    } catch (err) {
      console.error('No se pudo eliminar la asignación:', err)
      setFormError('No se pudo eliminar la asignación')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-100">Asignaciones de técnicos</h3>
        <div className="flex items-center gap-3">
          <p className="hidden text-xs text-slate-400 sm:block">Sugerido: asignar equipo desde el módulo de Escaneo para mejor trazabilidad.</p>
          {canManage ? (
            <button
              onClick={() => setShowForm(!showForm)}
              disabled={requiresOfficeAssignment}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showForm ? 'Cancelar' : 'Nueva asignación'}
            </button>
          ) : null}
        </div>
      </div>
      {requiresOfficeAssignment ? (
        <p className="rounded border border-amber-800 bg-amber-900/30 px-3 py-2 text-xs text-amber-300">
          Perfil sin oficina asignada: no se pueden crear asignaciones hasta que se asigne una oficina al usuario.
        </p>
      ) : null}

      {showForm && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleCreateAssignment(new FormData(e.currentTarget))
          }}
          className="rounded border border-slate-700 bg-slate-800 p-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Técnico</span>
              <select
                name="technician_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Selecciona técnico</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.full_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Equipo</span>
              <input
                value={equipmentSearch}
                onChange={(e) => setEquipmentSearch(e.target.value)}
                placeholder="Buscar por MAC, serie o producto…"
                className="mb-1 w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              />
              <p className="mb-2 text-[11px] text-slate-500">
                La MAC puede ir con o sin dos puntos; se compara con código de barras y número de serie guardados.
              </p>
              <select
                name="equipment_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Selecciona equipo</option>
                {assignableEquipment.map((item) => {
                  const product = products.find(p => p.id === item.product_id)
                  return (
                    <option key={item.id} value={item.id}>
                      {product?.name ?? 'Desconocido'} {item.barcode && `(${item.barcode})`}{item.serial_number ? ` SN:${item.serial_number}` : ''} · {item.status}
                    </option>
                  )
                })}
              </select>
              {equipmentZeroNotice ? (
                <p className="mt-2 rounded border border-amber-800/80 bg-amber-950/40 px-2 py-1.5 text-[11px] text-amber-200">
                  {equipmentZeroNotice}
                </p>
              ) : null}
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-medium text-slate-200">Notas</span>
              <textarea
                name="notes"
                rows={3}
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
                placeholder="Notas opcionales sobre esta asignación"
              />
            </label>
          </div>

          {formError && (
            <p className="mt-3 rounded border border-red-800 bg-red-900/30 px-3 py-2 text-sm text-red-300">
              {formError}
            </p>
          )}

          <div className="mt-4 flex justify-end space-x-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Crear asignación
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Técnico</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipo</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Asignado</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Estado</th>
                  {canManage ? <th className="px-3 py-2 text-left font-semibold text-slate-200">Acciones</th> : null}
            </tr>
          </thead>
          <tbody>
            {pagedAssignments.map((assignment) => {
              const technician = technicians.find(t => t.id === assignment.technician_profile_id)
              const item = equipment.find(e => e.id === assignment.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null

              return (
                <tr key={assignment.id} className="border-b border-slate-700 hover:bg-slate-950">
                  <td className="px-3 py-2 text-slate-300">
                    {technician?.full_name ?? 'Desconocido'}
                  </td>
                  <td className="px-3 py-2 text-slate-300">
                    {product?.name ?? 'Desconocido'} {item?.barcode && `(${item.barcode})`}
                  </td>
                  <td className="px-3 py-2 text-slate-400">
                    {new Date(assignment.assigned_at).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${
                        assignment.is_active
                          ? 'bg-emerald-900 text-emerald-200'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {assignment.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  {canManage ? (
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {canDelete ? (
                          <>
                            <button
                              onClick={() => handleToggleAssignment(assignment)}
                              className="rounded px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
                            >
                              {assignment.is_active ? 'Desactivar' : 'Activar'}
                            </button>
                            <button
                              onClick={() => setAssignmentToDelete(assignment)}
                              className="rounded p-1.5 text-red-400 hover:bg-red-900/20 hover:text-red-300"
                              title="Eliminar asignación"
                              aria-label="Eliminar asignación"
                            >
                              🗑
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">Solo superusuario puede eliminar</span>
                        )}
                      </div>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pagination
          page={page}
          totalItems={filteredAssignments.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
      {assignmentToDelete && canDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Eliminar asignación</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Eliminar esta asignación de la lista?
            </p>
            <p className="mt-1 text-xs text-red-300">La asignación se desactivará y dejará de mostrarse.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignmentToDelete(null)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleRemoveAssignment()}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

const EquipmentBlocksTab = ({
  blocks,
  equipment,
  products,
  technicians,
  canManage,
  onUpdate,
}: {
  blocks: EquipmentBlock[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  canManage: boolean
  onUpdate: (blocks: EquipmentBlock[]) => void
}) => {
  const [showForm, setShowForm] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const pagedBlocks = blocks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const handleCreateBlock = async (formData: FormData) => {
    setActionError(null)
    try {
      const equipmentId = formData.get('equipment_id') as string
      const blockedProfileId = formData.get('blocked_profile_id') as string
      const reason = formData.get('reason') as string
      const expiresAt = formData.get('expires_at') as string

      const newBlock = await createEquipmentBlock({
        equipment_id: equipmentId,
        blocked_profile_id: blockedProfileId || null,
        reason,
        expires_at: expiresAt || null,
      })

      onUpdate([...blocks, newBlock])
      setShowForm(false)
    } catch (err) {
      console.error('No se pudo crear el bloqueo:', err)
      setActionError('No se pudo crear el bloqueo')
    }
  }

  const handleToggleBlock = async (block: EquipmentBlock) => {
    setActionError(null)
    try {
      const updated = await updateEquipmentBlock(block.id, {
        is_active: !block.is_active,
      })
      onUpdate(blocks.map(b => b.id === block.id ? updated : b))
    } catch (err) {
      console.error('No se pudo actualizar el bloqueo:', err)
      setActionError('No se pudo actualizar el bloqueo')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-100">Bloqueos de equipo</h3>
        {canManage ? (
          <button
            onClick={() => setShowForm(!showForm)}
            className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            {showForm ? 'Cancelar' : 'Nuevo bloqueo'}
          </button>
        ) : null}
      </div>
      {actionError ? (
        <p className="rounded border border-red-800 bg-red-900/30 px-3 py-2 text-sm text-red-300">
          {actionError}
        </p>
      ) : null}

      {showForm && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleCreateBlock(new FormData(e.currentTarget))
          }}
          className="rounded border border-slate-700 bg-slate-800 p-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Equipo</span>
              <select
                name="equipment_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Selecciona equipo</option>
                {equipment.map((item) => {
                  const product = products.find(p => p.id === item.product_id)
                  return (
                    <option key={item.id} value={item.id}>
                      {product?.name ?? 'Desconocido'} {item.barcode && `(${item.barcode})`}
                    </option>
                  )
                })}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Técnico bloqueado (opcional)</span>
              <select
                name="blocked_profile_id"
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Todos los técnicos (bloqueo global)</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.full_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-medium text-slate-200">Motivo</span>
              <textarea
                name="reason"
                required
                rows={3}
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
                placeholder="Motivo del bloqueo"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Expira el (opcional)</span>
              <input
                name="expires_at"
                type="datetime-local"
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              />
            </label>
          </div>

          <div className="mt-4 flex justify-end space-x-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            >
              Crear bloqueo
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipo</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Técnico bloqueado</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Motivo</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Expira</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Estado</th>
              {canManage ? <th className="px-3 py-2 text-left font-semibold text-slate-200">Acciones</th> : null}
            </tr>
          </thead>
          <tbody>
            {pagedBlocks.map((block) => {
              const item = equipment.find(e => e.id === block.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null
              const blockedTech = block.blocked_profile_id
                ? technicians.find(t => t.id === block.blocked_profile_id)
                : null

              return (
                <tr key={block.id} className="border-b border-slate-700 hover:bg-slate-950">
                  <td className="px-3 py-2 text-slate-300">
                    {product?.name ?? 'Desconocido'} {item?.barcode && `(${item.barcode})`}
                  </td>
                  <td className="px-3 py-2 text-slate-300">
                    {blockedTech?.full_name ?? 'All Technicians'}
                  </td>
                  <td className="px-3 py-2 text-slate-400">{block.reason}</td>
                  <td className="px-3 py-2 text-slate-400">
                    {block.expires_at ? new Date(block.expires_at).toLocaleDateString() : 'Never'}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${
                        block.is_active
                          ? 'bg-red-900 text-red-200'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {block.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  {canManage ? (
                    <td className="px-3 py-2">
                      <button
                        onClick={() => handleToggleBlock(block)}
                        className="rounded px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
                      >
                        {block.is_active ? 'Desactivar' : 'Activar'}
                      </button>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pagination
          page={page}
          totalItems={blocks.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  )
}

const JustificationRequestsTab = ({
  requests,
  equipment,
  products,
  technicians,
  technicianFilter,
  canManage,
  onUpdate,
}: {
  requests: JustificationRequest[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  technicianFilter: string
  canManage: boolean
  onUpdate: (requests: JustificationRequest[]) => void
}) => {
  const [pendingPage, setPendingPage] = useState(1)
  const [completedPage, setCompletedPage] = useState(1)
  const [requestError, setRequestError] = useState<string | null>(null)
  const PAGE_SIZE = 8
  const handleUpdateRequest = async (request: JustificationRequest, status: 'approved' | 'denied', reviewNotes?: string) => {
    setRequestError(null)
    try {
      const updated = await updateJustificationRequest(request.id, {
        status,
        review_notes: reviewNotes,
      })
      onUpdate(requests.map(r => r.id === request.id ? updated : r))
    } catch (err) {
      console.error('No se pudo actualizar la solicitud:', err)
      setRequestError('No se pudo actualizar la solicitud')
    }
  }

  const requestsByTechnician = technicianFilter
    ? requests.filter((request) => request.requested_by_profile_id === technicianFilter || request.requested_to_profile_id === technicianFilter)
    : requests
  const pendingRequests = requestsByTechnician.filter(r => r.status === 'pending')
  const completedRequests = requestsByTechnician.filter(r => r.status !== 'pending')
  const pagedPendingRequests = pendingRequests.slice((pendingPage - 1) * PAGE_SIZE, pendingPage * PAGE_SIZE)
  const pagedCompletedRequests = completedRequests.slice((completedPage - 1) * PAGE_SIZE, completedPage * PAGE_SIZE)

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-slate-100">Justification Requests</h3>
      {requestError ? (
        <p className="rounded border border-red-800 bg-red-900/30 px-3 py-2 text-sm text-red-300">
          {requestError}
        </p>
      ) : null}

      {/* Pending Requests */}
      {pendingRequests.length > 0 && (
        <div>
          <h4 className="mb-3 font-medium text-slate-200">Solicitudes pendientes</h4>
          <div className="space-y-4">
            {pagedPendingRequests.map((request) => {
              const item = equipment.find(e => e.id === request.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null
              const requester = technicians.find(t => t.id === request.requested_by_profile_id)
              const reviewer = technicians.find(t => t.id === request.requested_to_profile_id)

              return (
                <div key={request.id} className="rounded border border-slate-700 bg-slate-800 p-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-sm text-slate-400">Equipo</p>
                      <p className="text-slate-200">
                        {product?.name ?? 'Desconocido'} {item?.barcode && `(${item.barcode})`}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Solicitante</p>
                      <p className="text-slate-200">{requester?.full_name ?? 'Desconocido'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Revisor</p>
                      <p className="text-slate-200">{reviewer?.full_name ?? 'Desconocido'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Solicitada</p>
                      <p className="text-slate-200">{new Date(request.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-sm text-slate-400">Motivo</p>
                    <p className="text-slate-200">{request.reason}</p>
                  </div>

                  {request.justification && (
                    <div className="mt-4">
                      <p className="text-sm text-slate-400">Justification</p>
                      <p className="text-slate-200">{request.justification}</p>
                    </div>
                  )}

                  {canManage ? (
                    <div className="mt-4 flex space-x-3">
                      <button
                        onClick={() => handleUpdateRequest(request, 'approved')}
                        className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                      >
                        Aprobar
                      </button>
                      <button
                        onClick={() => handleUpdateRequest(request, 'denied')}
                        className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                      >
                        Denegar
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
          <Pagination
            page={pendingPage}
            totalItems={pendingRequests.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPendingPage}
          />
        </div>
      )}

      {/* Completed Requests */}
      {completedRequests.length > 0 && (
        <div>
          <h4 className="mb-3 font-medium text-slate-200">Solicitudes completadas</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipo</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Solicitante</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Estado</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Revisada</th>
                </tr>
              </thead>
              <tbody>
                {pagedCompletedRequests.map((request) => {
                  const item = equipment.find(e => e.id === request.equipment_id)
                  const product = item ? products.find(p => p.id === item.product_id) : null
                  const requester = technicians.find(t => t.id === request.requested_by_profile_id)

                  return (
                    <tr key={request.id} className="border-b border-slate-700 hover:bg-slate-950">
                      <td className="px-3 py-2 text-slate-300">
                        {product?.name ?? 'Desconocido'} {item?.barcode && `(${item.barcode})`}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {requester?.full_name ?? 'Desconocido'}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${
                            request.status === 'approved'
                              ? 'bg-emerald-900 text-emerald-200'
                              : 'bg-red-900 text-red-200'
                          }`}
                        >
                          {request.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {request.reviewed_at ? new Date(request.reviewed_at).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pagination
              page={completedPage}
              totalItems={completedRequests.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCompletedPage}
            />
          </div>
        </div>
      )}

      {requests.length === 0 && (
        <p className="text-slate-400">No se encontraron solicitudes de justificación.</p>
      )}
    </div>
  )
}

const EquipmentTimelineTab = ({
  equipment,
  products,
  assignments,
  blocks,
  requests,
  technicianFilter,
  technicians,
}: {
  equipment: Equipment[]
  products: Product[]
  assignments: TechnicianAssignment[]
  blocks: EquipmentBlock[]
  requests: JustificationRequest[]
  technicianFilter: string
  technicians: Profile[]
}) => {
  const [selectedEquipment, setSelectedEquipment] = useState<string>('')
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 8

  const selectedItem = equipment.find(e => e.id === selectedEquipment)
  const selectedProduct = selectedItem ? products.find(p => p.id === selectedItem.product_id) : null
  const filteredEquipmentIds = technicianFilter
    ? new Set(assignments.filter((a) => a.technician_profile_id === technicianFilter).map((a) => a.equipment_id))
    : null
  const filteredEquipment = filteredEquipmentIds
    ? equipment.filter((item) => filteredEquipmentIds.has(item.id))
    : equipment

  // Get timeline events for selected equipment
  const timelineEvents = selectedEquipment ? [
    // Assignments
    ...assignments
      .filter(a => a.equipment_id === selectedEquipment)
      .filter((a) => !technicianFilter || a.technician_profile_id === technicianFilter)
      .map(a => ({
        type: 'assignment' as const,
        date: a.assigned_at,
        title: 'Asignado a técnico',
        description: `${technicians.find((t) => t.id === a.technician_profile_id)?.full_name ?? 'Técnico desconocido'} · ${a.notes || 'Asignación de técnico creada'}`,
        status: a.is_active ? 'active' : 'inactive',
      })),

    // Blocks
    ...blocks
      .filter(b => b.equipment_id === selectedEquipment)
      .map(b => ({
        type: 'block' as const,
        date: b.created_at,
        title: 'Acceso bloqueado',
        description: b.reason,
        status: b.is_active ? 'active' : 'expired',
        expires: b.expires_at,
      })),

    // Requests
    ...requests
      .filter(r => r.equipment_id === selectedEquipment)
      .map(r => ({
        type: 'request' as const,
        date: r.created_at,
        title: `Justificación ${r.status}`,
        description: r.reason,
        status: r.status,
        reviewed: r.reviewed_at,
      })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) : []
  const pagedTimelineEvents = timelineEvents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-slate-100">Historial de ciclo de vida del equipo</h3>

      <div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-200">Seleccionar equipo</span>
          <select
            value={selectedEquipment}
            onChange={(e) => setSelectedEquipment(e.target.value)}
            className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200 sm:max-w-md"
          >
            <option value="">Selecciona equipo para ver historial</option>
            {filteredEquipment.map((item) => {
              const product = products.find(p => p.id === item.product_id)
              return (
                <option key={item.id} value={item.id}>
                  {product?.name ?? 'Desconocido'} {item.barcode && `(${item.barcode})`}
                </option>
              )
            })}
          </select>
        </label>
      </div>

      {selectedEquipment && selectedItem && (
        <div className="rounded border border-slate-700 bg-slate-800 p-4">
          <h4 className="font-medium text-slate-200">
            Historial de {selectedProduct?.name ?? 'Equipo desconocido'}
            {selectedItem.barcode && ` (${selectedItem.barcode})`}
          </h4>

          {timelineEvents.length === 0 ? (
            <p className="mt-4 text-slate-400">No se encontraron eventos en el historial.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {pagedTimelineEvents.map((event, index) => (
                <div key={index} className="flex space-x-4">
                  <div className="flex flex-col items-center">
                    <div
                      className={`h-3 w-3 rounded-full ${
                        event.type === 'assignment'
                          ? 'bg-blue-500'
                          : event.type === 'block'
                            ? 'bg-red-500'
                            : 'bg-yellow-500'
                      }`}
                    />
                    {index < pagedTimelineEvents.length - 1 && (
                      <div className="mt-2 h-8 w-px bg-slate-600" />
                    )}
                  </div>

                  <div className="flex-1 pb-4">
                    <div className="flex items-center space-x-2">
                      <h5 className="font-medium text-slate-200">{event.title}</h5>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          event.status === 'active' || event.status === 'approved'
                            ? 'bg-emerald-900 text-emerald-200'
                            : event.status === 'inactive' || event.status === 'denied'
                              ? 'bg-red-900 text-red-200'
                              : 'bg-yellow-900 text-yellow-200'
                        }`}
                      >
                        {event.status}
                      </span>
                    </div>

                    <p className="text-sm text-slate-400">{event.description}</p>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>{new Date(event.date).toLocaleString()}</span>
                      {event.type === 'block' && event.expires && (
                        <span>Expira: {new Date(event.expires).toLocaleString()}</span>
                      )}
                      {event.type === 'request' && event.reviewed && (
                        <span>Revisada: {new Date(event.reviewed).toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Pagination
            page={page}
            totalItems={timelineEvents.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  )
}