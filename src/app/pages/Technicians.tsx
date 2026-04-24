import { useEffect, useState } from 'react'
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

export const TechniciansPage = () => {
  const { profile } = useCurrentUser()
  const [assignments, setAssignments] = useState<TechnicianAssignment[]>([])
  const [blocks, setBlocks] = useState<EquipmentBlock[]>([])
  const [requests, setRequests] = useState<JustificationRequest[]>([])
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [technicians, setTechnicians] = useState<Profile[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'assignments' | 'blocks' | 'requests' | 'timeline'>('assignments')

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      try {
        const [
          assignmentsData,
          blocksData,
          requestsData,
          equipmentData,
          productsData,
          techniciansData,
        ] = await Promise.all([
          fetchTechnicianAssignments({ is_active: true }),
          fetchEquipmentBlocks({ is_active: true }),
          fetchJustificationRequests(),
          fetchEquipment({
            office_id: profile?.office_id ?? undefined,
          }),
          fetchProducts(),
          fetchProfiles({ role: 'technician', office_id: profile?.office_id ?? undefined }),
        ])

        setAssignments(assignmentsData)
        setBlocks(blocksData)
        setRequests(requestsData)
        setEquipment(equipmentData)
        setProducts(productsData)
        setTechnicians(techniciansData)
      } catch (err) {
        console.error(err)
        setError(err instanceof Error ? err.message : 'Failed to load technician data')
      } finally {
        setIsLoading(false)
      }
    }

    void load()
  }, [profile?.office_id])

  const canManageTechnicians = profile?.role && ['admin', 'supervisor', 'superuser'].includes(profile.role)

  if (!canManageTechnicians) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Technician Control</h2>
        <p className="mt-2 text-slate-300">Only admin, supervisor, or superuser can manage technician controls.</p>
      </section>
    )
  }

  const tabs = [
    { id: 'assignments' as const, label: 'Assignments', count: assignments.length },
    { id: 'blocks' as const, label: 'Blocks', count: blocks.length },
    { id: 'requests' as const, label: 'Requests', count: requests.filter(r => r.status === 'pending').length },
    { id: 'timeline' as const, label: 'Timeline' },
  ]

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Technician Control</h2>
        <p className="mt-2 text-sm text-slate-300">
          Manage technician assignments, access controls, and justification requests.
        </p>
      </div>

      {/* Tabs */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex space-x-1">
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
        {error ? (
          <p className="text-red-400">{error}</p>
        ) : isLoading ? (
          <p className="text-slate-300">Loading…</p>
        ) : activeTab === 'assignments' ? (
          <TechnicianAssignmentsTab
            assignments={assignments}
            equipment={equipment}
            products={products}
            technicians={technicians}
            onUpdate={setAssignments}
          />
        ) : activeTab === 'blocks' ? (
          <EquipmentBlocksTab
            blocks={blocks}
            equipment={equipment}
            products={products}
            technicians={technicians}
            onUpdate={setBlocks}
          />
        ) : activeTab === 'requests' ? (
          <JustificationRequestsTab
            requests={requests}
            equipment={equipment}
            products={products}
            technicians={technicians}
            onUpdate={setRequests}
          />
        ) : (
          <EquipmentTimelineTab
            equipment={equipment}
            products={products}
            assignments={assignments}
            blocks={blocks}
            requests={requests}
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
  onUpdate,
}: {
  assignments: TechnicianAssignment[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  onUpdate: (assignments: TechnicianAssignment[]) => void
}) => {
  const [showForm, setShowForm] = useState(false)

  const handleCreateAssignment = async (formData: FormData) => {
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
      console.error('Failed to create assignment:', err)
      alert('Failed to create assignment')
    }
  }

  const handleToggleAssignment = async (assignment: TechnicianAssignment) => {
    try {
      const updated = await updateTechnicianAssignment(assignment.id, {
        is_active: !assignment.is_active,
      })
      onUpdate(assignments.map(a => a.id === assignment.id ? updated : a))
    } catch (err) {
      console.error('Failed to update assignment:', err)
      alert('Failed to update assignment')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-100">Technician Assignments</h3>
        <button
          onClick={() => setShowForm(!showForm)}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {showForm ? 'Cancel' : 'New Assignment'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleCreateAssignment(new FormData(e.currentTarget))
          }}
          className="rounded border border-slate-700 bg-slate-800 p-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Technician</span>
              <select
                name="technician_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Select technician</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.full_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Equipment</span>
              <select
                name="equipment_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Select equipment</option>
                {equipment.map((item) => {
                  const product = products.find(p => p.id === item.product_id)
                  return (
                    <option key={item.id} value={item.id}>
                      {product?.name ?? 'Unknown'} {item.barcode && `(${item.barcode})`}
                    </option>
                  )
                })}
              </select>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-medium text-slate-200">Notes</span>
              <textarea
                name="notes"
                rows={3}
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
                placeholder="Optional notes about this assignment"
              />
            </label>
          </div>

          <div className="mt-4 flex justify-end space-x-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create Assignment
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Technician</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipment</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Assigned</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Status</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Actions</th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((assignment) => {
              const technician = technicians.find(t => t.id === assignment.technician_profile_id)
              const item = equipment.find(e => e.id === assignment.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null

              return (
                <tr key={assignment.id} className="border-b border-slate-700 hover:bg-slate-950">
                  <td className="px-3 py-2 text-slate-300">
                    {technician?.full_name ?? 'Unknown'}
                  </td>
                  <td className="px-3 py-2 text-slate-300">
                    {product?.name ?? 'Unknown'} {item?.barcode && `(${item.barcode})`}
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
                      {assignment.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => handleToggleAssignment(assignment)}
                      className="rounded px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
                    >
                      {assignment.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const EquipmentBlocksTab = ({
  blocks,
  equipment,
  products,
  technicians,
  onUpdate,
}: {
  blocks: EquipmentBlock[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  onUpdate: (blocks: EquipmentBlock[]) => void
}) => {
  const [showForm, setShowForm] = useState(false)

  const handleCreateBlock = async (formData: FormData) => {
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
      console.error('Failed to create block:', err)
      alert('Failed to create block')
    }
  }

  const handleToggleBlock = async (block: EquipmentBlock) => {
    try {
      const updated = await updateEquipmentBlock(block.id, {
        is_active: !block.is_active,
      })
      onUpdate(blocks.map(b => b.id === block.id ? updated : b))
    } catch (err) {
      console.error('Failed to update block:', err)
      alert('Failed to update block')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-100">Equipment Blocks</h3>
        <button
          onClick={() => setShowForm(!showForm)}
          className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          {showForm ? 'Cancel' : 'New Block'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleCreateBlock(new FormData(e.currentTarget))
          }}
          className="rounded border border-slate-700 bg-slate-800 p-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Equipment</span>
              <select
                name="equipment_id"
                required
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">Select equipment</option>
                {equipment.map((item) => {
                  const product = products.find(p => p.id === item.product_id)
                  return (
                    <option key={item.id} value={item.id}>
                      {product?.name ?? 'Unknown'} {item.barcode && `(${item.barcode})`}
                    </option>
                  )
                })}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Blocked Technician (optional)</span>
              <select
                name="blocked_profile_id"
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
              >
                <option value="">All technicians (global block)</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.full_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-medium text-slate-200">Reason</span>
              <textarea
                name="reason"
                required
                rows={3}
                className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200"
                placeholder="Reason for blocking access"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-200">Expires At (optional)</span>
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
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            >
              Create Block
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipment</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Blocked Technician</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Reason</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Expires</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Status</th>
              <th className="px-3 py-2 text-left font-semibold text-slate-200">Actions</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((block) => {
              const item = equipment.find(e => e.id === block.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null
              const blockedTech = block.blocked_profile_id
                ? technicians.find(t => t.id === block.blocked_profile_id)
                : null

              return (
                <tr key={block.id} className="border-b border-slate-700 hover:bg-slate-950">
                  <td className="px-3 py-2 text-slate-300">
                    {product?.name ?? 'Unknown'} {item?.barcode && `(${item.barcode})`}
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
                      {block.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => handleToggleBlock(block)}
                      className="rounded px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
                    >
                      {block.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const JustificationRequestsTab = ({
  requests,
  equipment,
  products,
  technicians,
  onUpdate,
}: {
  requests: JustificationRequest[]
  equipment: Equipment[]
  products: Product[]
  technicians: Profile[]
  onUpdate: (requests: JustificationRequest[]) => void
}) => {
  const handleUpdateRequest = async (request: JustificationRequest, status: 'approved' | 'denied', reviewNotes?: string) => {
    try {
      const updated = await updateJustificationRequest(request.id, {
        status,
        review_notes: reviewNotes,
      })
      onUpdate(requests.map(r => r.id === request.id ? updated : r))
    } catch (err) {
      console.error('Failed to update request:', err)
      alert('Failed to update request')
    }
  }

  const pendingRequests = requests.filter(r => r.status === 'pending')
  const completedRequests = requests.filter(r => r.status !== 'pending')

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-slate-100">Justification Requests</h3>

      {/* Pending Requests */}
      {pendingRequests.length > 0 && (
        <div>
          <h4 className="mb-3 font-medium text-slate-200">Pending Requests</h4>
          <div className="space-y-4">
            {pendingRequests.map((request) => {
              const item = equipment.find(e => e.id === request.equipment_id)
              const product = item ? products.find(p => p.id === item.product_id) : null
              const requester = technicians.find(t => t.id === request.requested_by_profile_id)
              const reviewer = technicians.find(t => t.id === request.requested_to_profile_id)

              return (
                <div key={request.id} className="rounded border border-slate-700 bg-slate-800 p-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-sm text-slate-400">Equipment</p>
                      <p className="text-slate-200">
                        {product?.name ?? 'Unknown'} {item?.barcode && `(${item.barcode})`}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Requester</p>
                      <p className="text-slate-200">{requester?.full_name ?? 'Unknown'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Reviewer</p>
                      <p className="text-slate-200">{reviewer?.full_name ?? 'Unknown'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Requested</p>
                      <p className="text-slate-200">{new Date(request.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-sm text-slate-400">Reason</p>
                    <p className="text-slate-200">{request.reason}</p>
                  </div>

                  {request.justification && (
                    <div className="mt-4">
                      <p className="text-sm text-slate-400">Justification</p>
                      <p className="text-slate-200">{request.justification}</p>
                    </div>
                  )}

                  <div className="mt-4 flex space-x-3">
                    <button
                      onClick={() => handleUpdateRequest(request, 'approved')}
                      className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleUpdateRequest(request, 'denied')}
                      className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                    >
                      Deny
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Completed Requests */}
      {completedRequests.length > 0 && (
        <div>
          <h4 className="mb-3 font-medium text-slate-200">Completed Requests</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Equipment</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Requester</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Status</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Reviewed</th>
                </tr>
              </thead>
              <tbody>
                {completedRequests.map((request) => {
                  const item = equipment.find(e => e.id === request.equipment_id)
                  const product = item ? products.find(p => p.id === item.product_id) : null
                  const requester = technicians.find(t => t.id === request.requested_by_profile_id)

                  return (
                    <tr key={request.id} className="border-b border-slate-700 hover:bg-slate-950">
                      <td className="px-3 py-2 text-slate-300">
                        {product?.name ?? 'Unknown'} {item?.barcode && `(${item.barcode})`}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {requester?.full_name ?? 'Unknown'}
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
          </div>
        </div>
      )}

      {requests.length === 0 && (
        <p className="text-slate-400">No justification requests found.</p>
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
}: {
  equipment: Equipment[]
  products: Product[]
  assignments: TechnicianAssignment[]
  blocks: EquipmentBlock[]
  requests: JustificationRequest[]
}) => {
  const [selectedEquipment, setSelectedEquipment] = useState<string>('')

  const selectedItem = equipment.find(e => e.id === selectedEquipment)
  const selectedProduct = selectedItem ? products.find(p => p.id === selectedItem.product_id) : null

  // Get timeline events for selected equipment
  const timelineEvents = selectedEquipment ? [
    // Assignments
    ...assignments
      .filter(a => a.equipment_id === selectedEquipment)
      .map(a => ({
        type: 'assignment' as const,
        date: a.assigned_at,
        title: `Assigned to technician`,
        description: a.notes || 'Technician assignment created',
        status: a.is_active ? 'active' : 'inactive',
      })),

    // Blocks
    ...blocks
      .filter(b => b.equipment_id === selectedEquipment)
      .map(b => ({
        type: 'block' as const,
        date: b.created_at,
        title: `Access blocked`,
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
        title: `Justification ${r.status}`,
        description: r.reason,
        status: r.status,
        reviewed: r.reviewed_at,
      })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) : []

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-slate-100">Equipment Lifecycle Timeline</h3>

      <div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-200">Select Equipment</span>
          <select
            value={selectedEquipment}
            onChange={(e) => setSelectedEquipment(e.target.value)}
            className="w-full rounded border border-slate-600 bg-slate-700 px-3 py-2 text-slate-200 sm:max-w-md"
          >
            <option value="">Select equipment to view timeline</option>
            {equipment.map((item) => {
              const product = products.find(p => p.id === item.product_id)
              return (
                <option key={item.id} value={item.id}>
                  {product?.name ?? 'Unknown'} {item.barcode && `(${item.barcode})`}
                </option>
              )
            })}
          </select>
        </label>
      </div>

      {selectedEquipment && selectedItem && (
        <div className="rounded border border-slate-700 bg-slate-800 p-4">
          <h4 className="font-medium text-slate-200">
            Timeline for {selectedProduct?.name ?? 'Unknown Equipment'}
            {selectedItem.barcode && ` (${selectedItem.barcode})`}
          </h4>

          {timelineEvents.length === 0 ? (
            <p className="mt-4 text-slate-400">No timeline events found.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {timelineEvents.map((event, index) => (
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
                    {index < timelineEvents.length - 1 && (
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

                    <div className="mt-1 flex items-center space-x-4 text-xs text-slate-500">
                      <span>{new Date(event.date).toLocaleString()}</span>
                      {event.type === 'block' && event.expires && (
                        <span>Expires: {new Date(event.expires).toLocaleString()}</span>
                      )}
                      {event.type === 'request' && event.reviewed && (
                        <span>Reviewed: {new Date(event.reviewed).toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}