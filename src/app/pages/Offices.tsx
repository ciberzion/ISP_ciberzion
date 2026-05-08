import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { canAccessOffices, canCreateOffice, canDeleteOffice } from '../../lib/permissions'
import { createOffice, deleteOffice, fetchOffices, type Office } from '../../lib/offices'
import { Trash2 } from 'lucide-react'
import { Pagination } from '../../components/ui/Pagination'

const officeSchema = z.object({
  code: z.string().min(2, 'Código mínimo 2 caracteres'),
  name: z.string().min(3, 'Nombre mínimo 3 caracteres'),
})

type OfficeForm = z.infer<typeof officeSchema>

export const OfficesPage = () => {
  const { profile } = useCurrentUser()
  const [offices, setOffices] = useState<Office[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [officeToDelete, setOfficeToDelete] = useState<Office | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10

  const form = useForm<OfficeForm>({
    resolver: zodResolver(officeSchema),
    defaultValues: { code: '', name: '' },
  })

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      setError(null)
      try {
        const data = await fetchOffices()
        setOffices(data)
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar oficinas')
      } finally {
        setIsLoading(false)
      }
    }
    void load()
  }, [])

  if (!profile) return <p className="text-slate-300">Debes iniciar sesión.</p>

  if (!canAccessOffices(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Oficinas</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para administrar oficinas.</p>
      </section>
    )
  }

  const onSubmit = async (values: OfficeForm) => {
    setIsSubmitting(true)
    setError(null)
    try {
      const created = await createOffice(values)
      setOffices((current) => [created, ...current])
      setPage(1)
      form.reset()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo crear la oficina')
    } finally {
      setIsSubmitting(false)
    }
  }

  const pagedOffices = useMemo(
    () => offices.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [offices, page],
  )
  const canCreate = canCreateOffice(profile.role)
  const canDelete = canDeleteOffice(profile.role)

  const openDeleteModal = (office: Office) => {
    if (!canDelete) {
      return
    }
    setOfficeToDelete(office)
  }

  const closeDeleteModal = () => {
    if (deletingId) {
      return
    }
    setOfficeToDelete(null)
  }

  const confirmDeleteOffice = async () => {
    const office = officeToDelete
    if (!office) {
      return
    }
    if (!canDelete) {
      return
    }
    setDeletingId(office.id)
    setError(null)
    try {
      await deleteOffice(office.id)
      setOffices((current) => {
        const next = current.filter((item) => item.id !== office.id)
        const maxPage = Math.max(1, Math.ceil(next.length / PAGE_SIZE))
        setPage((prev) => Math.min(prev, maxPage))
        return next
      })
      setOfficeToDelete(null)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar la oficina')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Oficinas</h2>
        <p className="mt-2 text-sm text-slate-300">
          Da de alta tus oficinas actuales y agrega nuevas sedes cuando se integren.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <form
          className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <h3 className="text-lg font-semibold text-slate-100">Agregar oficina</h3>

          <label className="block space-y-1 text-sm">
            <span>Código</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="Ej. MZT-CENTRO"
              {...form.register('code')}
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span>Nombre</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="Ej. Oficina Centro Mazatlán"
              {...form.register('name')}
            />
          </label>

          {error ? <p className="text-sm text-red-400">{error}</p> : null}

          {canCreate ? (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {isSubmitting ? 'Guardando...' : 'Crear oficina'}
            </button>
          ) : (
            <p className="text-xs text-slate-400">Tu perfil solo puede consultar oficinas.</p>
          )}
        </form>

        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-lg font-semibold text-slate-100">Oficinas registradas</h3>

          {isLoading ? (
            <p className="mt-4 text-slate-300">Cargando oficinas...</p>
          ) : offices.length === 0 ? (
            <p className="mt-4 text-slate-300">No hay oficinas registradas.</p>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="space-y-2 sm:hidden">
                {pagedOffices.map((office) => (
                  <div key={office.id} className="rounded border border-slate-800 bg-slate-950 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-sm text-slate-300">{office.code}</p>
                        <p className="text-base font-semibold text-slate-100">{office.name}</p>
                        <p className="text-xs text-slate-400">
                          {office.is_active ? 'Activa' : 'Inactiva'} · {new Date(office.created_at).toLocaleDateString('es-MX')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (canDelete) openDeleteModal(office)
                        }}
                        disabled={!canDelete || deletingId === office.id}
                        aria-label={
                          canDelete
                            ? `Eliminar oficina ${office.name}`
                            : 'Eliminar no disponible para tu rol'
                        }
                        title={
                          canDelete
                            ? 'Eliminar oficina'
                            : 'Solo el superusuario puede eliminar oficinas'
                        }
                        className={`inline-flex rounded p-2 ${
                          canDelete
                            ? 'text-red-400 hover:bg-red-900/20 hover:text-red-300 disabled:opacity-50'
                            : 'cursor-not-allowed text-slate-600 opacity-50'
                        }`}
                      >
                        {deletingId === office.id ? (
                          <span className="text-xs text-slate-400">…</span>
                        ) : (
                          <Trash2 className="h-4 w-4" aria-hidden />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-700 text-left">
                      <th className="px-3 py-2 font-semibold text-slate-300">Código</th>
                      <th className="px-3 py-2 font-semibold text-slate-300">Nombre</th>
                      <th className="px-3 py-2 font-semibold text-slate-300">Estado</th>
                      <th className="px-3 py-2 font-semibold text-slate-300">Creada</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-300">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedOffices.map((office) => (
                      <tr key={office.id} className="border-b border-slate-800">
                        <td className="px-3 py-2 font-mono text-slate-300">{office.code}</td>
                        <td className="px-3 py-2 text-slate-200">{office.name}</td>
                        <td className="px-3 py-2 text-slate-300">{office.is_active ? 'Activa' : 'Inactiva'}</td>
                        <td className="px-3 py-2 text-slate-400">
                          {new Date(office.created_at).toLocaleDateString('es-MX')}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (canDelete) openDeleteModal(office)
                            }}
                            disabled={!canDelete || deletingId === office.id}
                            aria-label={
                              canDelete
                                ? `Eliminar oficina ${office.name}`
                                : 'Eliminar no disponible para tu rol'
                            }
                            title={
                              canDelete
                                ? 'Eliminar oficina'
                                : 'Solo el superusuario puede eliminar oficinas'
                            }
                            className={`inline-flex rounded p-2 ${
                              canDelete
                                ? 'text-red-400 hover:bg-red-900/20 hover:text-red-300 disabled:opacity-50'
                                : 'cursor-not-allowed text-slate-600 opacity-50'
                            }`}
                          >
                            {deletingId === office.id ? (
                              <span className="text-xs text-slate-400">…</span>
                            ) : (
                              <Trash2 className="h-4 w-4" aria-hidden />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                page={page}
                totalItems={offices.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </div>
      {officeToDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Confirmar eliminación</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Seguro que deseas eliminar la oficina <span className="font-semibold text-slate-100">{officeToDelete.name}</span>?
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Esta acción no se puede deshacer.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={Boolean(deletingId)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteOffice()}
                disabled={Boolean(deletingId)}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deletingId ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
