import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  createPrivilegedAccount,
  deleteUserAccountPermanently,
  fetchProfiles,
  updateManagedProfile,
} from '../../lib/auth'
import { fetchOffices, type Office } from '../../lib/offices'
import {
  canAccessUserManagement,
  canCreateAdmin,
  canCreateTechnician,
  canCreateSupervisor,
  canUpdateTargetProfile,
} from '../../lib/permissions'
import { type Profile } from '../../types'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { Pagination } from '../../components/ui/Pagination'

const inviteSchema = z.object({
  fullName: z.string().min(3),
  email: z.string().email(),
  role: z.enum(['admin', 'supervisor', 'technician']),
  officeId: z.string().optional(),
})

type InviteForm = z.infer<typeof inviteSchema>
const editProfileSchema = z.object({
  fullName: z.string().min(3),
  email: z.string().email(),
  role: z.enum(['admin', 'supervisor', 'technician', 'user']),
  officeId: z.string().optional(),
})
type EditProfileForm = z.infer<typeof editProfileSchema>

export const UserManagementPage = () => {
  const { profile } = useCurrentUser()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(true)
  const [offices, setOffices] = useState<Office[]>([])
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null)
  const [profileToDeactivate, setProfileToDeactivate] = useState<Profile | null>(null)
  const [profileToEdit, setProfileToEdit] = useState<Profile | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 8

  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      fullName: '',
      email: '',
      role: 'supervisor',
      officeId: '',
    },
  })
  const editForm = useForm<EditProfileForm>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: {
      fullName: '',
      email: '',
      role: 'supervisor',
      officeId: '',
    },
  })

  useEffect(() => {
    const loadProfiles = async () => {
      setIsLoadingProfiles(true)
      try {
        const [data, officeData] = await Promise.all([
          fetchProfiles(),
          fetchOffices(),
        ])
        setProfiles(data)
        // Keep all offices for resolving names on profiles; invite form uses active only.
        setOffices(officeData)
      } catch (loadError) {
        console.error(loadError)
      } finally {
        setIsLoadingProfiles(false)
      }
    }

    void loadProfiles()
  }, [])

  if (!profile) {
    return <p className="text-slate-300">Debes iniciar sesión.</p>
  }

  const isUserManagementAllowed = canAccessUserManagement(profile.role)

  const allowedRoles = useMemo(
    () => [
      ...(canCreateSupervisor(profile.role) ? (['supervisor'] as const) : []),
      ...(canCreateTechnician(profile.role) ? (['technician'] as const) : []),
      ...(canCreateAdmin(profile.role) ? (['admin'] as const) : []),
    ],
    [profile.role],
  )

  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      // Hide inactive profiles from management list
      if (!p.is_active) {
        return false
      }
      // Never show superuser profiles
      if (p.role === 'superuser') {
        return false
      }
      // If current user is admin, don't show other admin profiles
      if (profile.role === 'admin' && p.role === 'admin') {
        return false
      }
      return true
    })
  }, [profiles, profile.role])

  const pagedProfiles = useMemo(
    () => filteredProfiles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredProfiles, page],
  )

  const activeOffices = useMemo(() => offices.filter((o) => o.is_active), [offices])

  const officeLabelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const o of offices) {
      map.set(o.id, `${o.code} — ${o.name}`)
    }
    return map
  }, [offices])

  const onSubmit = async (values: InviteForm) => {
    setMessage(null)
    setError(null)
    setIsSubmitting(true)

    try {
      const result = await createPrivilegedAccount(profile.role, {
        fullName: values.fullName,
        email: values.email,
        role: values.role,
        officeId: values.officeId || undefined,
      })
      setMessage(result.message)
      setPage(1)
      form.reset()
    } catch (submitError) {
      const nextError =
        submitError instanceof Error
          ? submitError.message
          : 'No se pudo crear la cuenta'
      setError(nextError)
    } finally {
      setIsSubmitting(false)
    }
  }

  const openEditModal = (target: Profile) => {
    setMessage(null)
    setError(null)
    setProfileToEdit(target)
    editForm.reset({
      fullName: target.full_name,
      email: target.email,
      role: target.role === 'admin' || target.role === 'supervisor' || target.role === 'technician' || target.role === 'user'
        ? target.role
        : 'technician',
      officeId: target.office_id ?? '',
    })
  }

  const closeEditModal = () => {
    if (updatingId) return
    setProfileToEdit(null)
  }

  const handleUpdateProfile = async (values: EditProfileForm) => {
    const target = profileToEdit
    if (!target) return
    setUpdatingId(target.id)
    setMessage(null)
    setError(null)

    try {
      await updateManagedProfile(profile.role, target.id, {
        fullName: values.fullName,
        email: values.email,
        role: values.role,
        officeId: values.officeId || null,
      })
      setProfiles((current) =>
        current.map((item) =>
          item.id === target.id
            ? {
              ...item,
              full_name: values.fullName.trim(),
              email: values.email.trim().toLowerCase(),
              role: values.role,
              office_id: values.officeId || null,
            }
            : item,
        ),
      )
      setProfileToEdit(null)
      setMessage(`Perfil actualizado: ${values.fullName}`)
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : 'Unable to update profile',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  const openDeactivateModal = (target: Profile) => {
    setProfileToDeactivate(target)
  }

  const closeDeactivateModal = () => {
    if (deactivatingId) return
    setProfileToDeactivate(null)
  }

  const handleDeactivateProfile = async () => {
    const target = profileToDeactivate
    if (!target) return

    setDeactivatingId(target.id)
    setMessage(null)
    setError(null)

    try {
      await deleteUserAccountPermanently(profile.role, profile.id, target.id)
      setProfiles((current) => current.filter((item) => item.id !== target.id))
      setProfileToDeactivate(null)
      setMessage(`Usuario eliminado permanentemente: ${target.full_name}`)
    } catch (deactivateError) {
      setError(
        deactivateError instanceof Error
          ? deactivateError.message
          : 'No se pudo eliminar el usuario',
      )
    } finally {
      setDeactivatingId(null)
    }
  }

  if (!isUserManagementAllowed) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Gestión de usuarios</h2>
        <p className="mt-2 text-slate-300">
          No tienes permiso para gestionar cuentas privilegiadas.
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Gestión de usuarios</h2>
        <p className="mt-2 text-sm text-slate-300">
          Registro público limitado a técnico y usuario. La asignación interna de roles se
          administra desde perfiles.
        </p>
      </div>

      <section className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <form
          className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <h3 className="text-xl font-semibold text-slate-100">Crear perfil privilegiado</h3>
          <label className="block space-y-1 text-sm">
            <span>Nombre completo</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('fullName')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Correo</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('email')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Rol</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('role')}
            >
              {allowedRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Oficina (opcional)</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('officeId')}
            >
              <option value="">Sin oficina asignada</option>
              {activeOffices.map((office) => (
                <option key={office.id} value={office.id}>
                  {office.code} - {office.name}
                </option>
              ))}
            </select>
          </label>
          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          {message ? <p className="text-sm text-emerald-400">{message}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSubmitting ? 'Enviando...' : 'Crear cuenta'}
          </button>
        </form>

        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-xl font-semibold text-slate-100">Perfiles existentes</h3>
          {isLoadingProfiles ? (
            <p className="mt-4 text-slate-300">Cargando perfiles…</p>
          ) : filteredProfiles.length === 0 ? (
            <p className="mt-4 text-slate-300">No se encontraron perfiles.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {pagedProfiles.map((target) => {
                const canUpdate = canUpdateTargetProfile(
                  profile.role,
                  target.role,
                  profile.office_id,
                  target.office_id,
                )

                return (
                  <div
                    key={target.id}
                    className="rounded border border-slate-700 bg-slate-950 p-4"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-semibold text-slate-100">{target.full_name}</p>
                        <p className="text-sm text-slate-400">{target.email}</p>
                        <p className="text-sm text-slate-400">
                          Oficina:{' '}
                          {target.office_id
                            ? (officeLabelById.get(target.office_id) ?? 'Oficina desconocida')
                            : 'ninguna'}
                        </p>
                      </div>
                      <div className="space-y-2 sm:text-right">
                        <p className="text-sm text-slate-300">Rol actual: {target.role}</p>
                        {canUpdate ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <button
                              disabled={updatingId === target.id}
                              onClick={() => openEditModal(target)}
                              className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              Editar perfil
                            </button>
                            {target.id !== profile.id ? (
                              <button
                                type="button"
                                onClick={() => openDeactivateModal(target)}
                                disabled={deactivatingId === target.id}
                                aria-label={`Eliminar usuario ${target.full_name}`}
                                className="rounded p-2 text-red-400 hover:bg-red-900/20 hover:text-red-300 disabled:opacity-50"
                                title="Eliminar usuario"
                              >
                                {deactivatingId === target.id ? '…' : '🗑'}
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">No puedes actualizar este rol con tu cuenta.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
              <Pagination
                page={page}
                totalItems={filteredProfiles.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </section>
      {profileToDeactivate ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Confirmar eliminación</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Seguro que deseas eliminar permanentemente a <span className="font-semibold text-slate-100">{profileToDeactivate.full_name}</span>?
            </p>
            <p className="mt-1 text-xs text-red-300">Esta acción es irreversible.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDeactivateModal}
                disabled={Boolean(deactivatingId)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeactivateProfile()}
                disabled={Boolean(deactivatingId)}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deactivatingId ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {profileToEdit ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl"
            onSubmit={editForm.handleSubmit(handleUpdateProfile)}
          >
            <h3 className="text-lg font-semibold text-slate-100">Editar perfil</h3>
            <div className="mt-4 space-y-3">
              <label className="block space-y-1 text-sm">
                <span>Nombre completo</span>
                <input
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('fullName')}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Correo</span>
                <input
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('email')}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Rol</span>
                <select
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('role')}
                >
                  <option value="admin">admin</option>
                  <option value="supervisor">supervisor</option>
                  <option value="technician">technician</option>
                  <option value="user">user</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span>Oficina (opcional)</span>
                <select
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('officeId')}
                >
                  <option value="">Sin oficina asignada</option>
                  {activeOffices.map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.code} - {office.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeEditModal}
                disabled={Boolean(updatingId)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={Boolean(updatingId)}
                className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {updatingId ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  )
}
