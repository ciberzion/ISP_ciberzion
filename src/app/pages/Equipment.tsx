import { useEffect, useState } from 'react'
import { fetchEquipment, fetchProducts } from '../../lib/inventory'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import type { Equipment, EquipmentStatus, Product } from '../../types'

export const EquipmentPage = () => {
  const { profile } = useCurrentUser()
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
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
        setEquipment(equipmentData as Equipment[])
        setProducts(productsData)
      } catch (err) {
        console.error(err)
        setError(err instanceof Error ? err.message : 'Failed to load equipment')
      } finally {
        setIsLoading(false)
      }
    }

    void load()
  }, [profile?.office_id, filters])

  const canManageEquipment = profile?.role && ['admin', 'supervisor', 'superuser'].includes(profile.role)

  if (!canManageEquipment) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Equipment</h2>
        <p className="mt-2 text-slate-300">Only admin, supervisor, or superuser can view equipment.</p>
      </section>
    )
  }

  const statusOptions: EquipmentStatus[] = ['in-stock', 'assigned', 'maintenance', 'archived']

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Equipment Tracking</h2>
        <p className="mt-2 text-sm text-slate-300">View and manage equipment inventory for your office.</p>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h3 className="text-lg font-semibold text-slate-100">Filters</h3>
        <div className="mt-4 space-y-3">
          <label className="block space-y-1 text-sm">
            <span>Status</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 sm:max-w-xs"
              value={filters.status ?? ''}
              onChange={(e) =>
                setFilters((current) => ({
                  ...current,
                  status: (e.target.value as EquipmentStatus) || undefined,
                }))
              }
            >
              <option value="">All statuses</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h3 className="text-lg font-semibold text-slate-100">Equipment</h3>

        {error ? (
          <p className="mt-4 text-red-400">{error}</p>
        ) : isLoading ? (
          <p className="mt-4 text-slate-300">Loading equipment…</p>
        ) : equipment.length === 0 ? (
          <p className="mt-4 text-slate-300">No equipment found.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Product</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Barcode</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Serial</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Status</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-200">Assigned To</th>
                </tr>
              </thead>
              <tbody>
                {equipment.map((item) => {
                  const product = products.find((p) => p.id === item.product_id)
                  return (
                    <tr key={item.id} className="border-b border-slate-700 hover:bg-slate-950">
                      <td className="px-3 py-2 text-slate-300">{product?.name ?? 'Unknown'}</td>
                      <td className="px-3 py-2 text-slate-400">{item.barcode ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-400">{item.serial_number ?? '—'}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded px-2 py-1 text-xs font-semibold ${
                            item.status === 'in-stock'
                              ? 'bg-emerald-900 text-emerald-200'
                              : item.status === 'assigned'
                                ? 'bg-blue-900 text-blue-200'
                                : item.status === 'maintenance'
                                  ? 'bg-yellow-900 text-yellow-200'
                                  : 'bg-slate-700 text-slate-300'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {item.assigned_to_profile_id ? 'Assigned' : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
