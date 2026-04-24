import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  createPrivilegedAccount,
  fetchProfiles,
  updateProfileRole,
} from '../../lib/auth'
import {
  canAccessUserManagement,
  canAssignRole,
  canCreateAdmin,
  canCreateSupervisor,
  canUpdateTargetProfile,
} from '../../lib/permissions'
import { ALL_ROLES, type Profile } from '../../types'
import { useCurrentUser } from '../../hooks/useCurrentUser'

const inviteSchema = z.object({
  fullName: z.string().min(3),
  email: z.string().email(),
  role: z.enum(['admin', 'supervisor']),
  officeId: z.string().optional(),
})

type InviteForm = z.infer<typeof inviteSchema>

type RoleEditState = Record<string, string>

export const UserManagementPage = () => {
  const { profile } = useCurrentUser()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(true)
  const [roleEdits, setRoleEdits] = useState<RoleEditState>({})
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteSchema),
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
        const data = await fetchProfiles()
        setProfiles(data)
      } catch (loadError) {
        console.error(loadError)
      } finally {
        setIsLoadingProfiles(false)
      }
    }

    void loadProfiles()
  }, [])

  if (!profile) {
    return <p className="text-slate-300">You must be logged in.</p>
  }

  const isUserManagementAllowed = canAccessUserManagement(profile.role)

  const allowedRoles = useMemo(
    () => [
      ...(canCreateSupervisor(profile.role) ? (['supervisor'] as const) : []),
      ...(canCreateAdmin(profile.role) ? (['admin'] as const) : []),
    ],
    [profile.role],
  )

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
      form.reset()
    } catch (submitError) {
      const nextError =
        submitError instanceof Error
          ? submitError.message
          : 'Unable to create privileged account'
      setError(nextError)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRoleChange = (userId: string, value: string) => {
    setRoleEdits((current) => ({ ...current, [userId]: value }))
  }

  const handleUpdateRole = async (target: Profile) => {
    const nextRole = roleEdits[target.id] as Profile['role'] | undefined
    if (!nextRole || nextRole === target.role) {
      return
    }

    setUpdatingId(target.id)
    setMessage(null)
    setError(null)

    try {
      await updateProfileRole(profile.role, target.id, {
        role: nextRole,
      })
      setProfiles((current) =>
        current.map((item) =>
          item.id === target.id ? { ...item, role: nextRole } : item,
        ),
      )
      setMessage(`Updated role for ${target.full_name}`)
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : 'Unable to update role',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  if (!isUserManagementAllowed) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">User Management</h2>
        <p className="mt-2 text-slate-300">
          You do not have permission to manage privileged accounts.
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">User Management</h2>
        <p className="mt-2 text-sm text-slate-300">
          Public registration remains limited to technician and user. Privileged role assignment
          is managed through profiles.
        </p>
      </div>

      <section className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <form
          className="max-w-xl space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <h3 className="text-xl font-semibold text-slate-100">Create privileged profile</h3>
          <label className="block space-y-1 text-sm">
            <span>Full name</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('fullName')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Email</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('email')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Role</span>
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
            <span>Office ID (optional)</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('officeId')}
            />
          </label>
          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          {message ? <p className="text-sm text-emerald-400">{message}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSubmitting ? 'Submitting...' : 'Create account'}
          </button>
        </form>

        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-xl font-semibold text-slate-100">Existing profiles</h3>
          {isLoadingProfiles ? (
            <p className="mt-4 text-slate-300">Loading profiles…</p>
          ) : profiles.length === 0 ? (
            <p className="mt-4 text-slate-300">No profiles found.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {profiles.map((target) => {
                const canUpdate = canUpdateTargetProfile(
                  profile.role,
                  target.role,
                  profile.office_id,
                  target.office_id,
                )
                const nextRole = roleEdits[target.id] ?? target.role
                const availableRoles = ALL_ROLES.filter((role) =>
                  canAssignRole(profile.role, role),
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
                        <p className="text-sm text-slate-400">Office: {target.office_id ?? 'none'}</p>
                      </div>
                      <div className="space-y-2 sm:text-right">
                        <p className="text-sm text-slate-300">Current role: {target.role}</p>
                        {canUpdate ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <select
                              className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
                              value={nextRole}
                              onChange={(event) => handleRoleChange(target.id, event.target.value)}
                            >
                              {availableRoles.map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </select>
                            <button
                              disabled={updatingId === target.id}
                              onClick={() => void handleUpdateRole(target)}
                              className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              {updatingId === target.id ? 'Saving…' : 'Save role'}
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">Role cannot be updated from your account.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </section>
  )
}
