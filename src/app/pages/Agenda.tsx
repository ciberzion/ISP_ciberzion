import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { canAccessAgenda, canCreateAppointment } from '../../lib/permissions'
import { deleteAppointment, fetchAppointments, updateAppointment } from '../../lib/agenda'
import { fetchProfiles } from '../../lib/auth'
import type { Appointment, Profile } from '../../types'
import { Pagination } from '../../components/ui/Pagination'

type ViewMode = 'day' | 'week' | 'month'
type StatusFilter = '' | 'pending' | 'completed' | 'cancelled'

export const AgendaPage = () => {
  const navigate = useNavigate()
  const { profile } = useCurrentUser()
  const [viewMode, setViewMode] = useState<ViewMode>('month')
  const [currentDate, setCurrentDate] = useState<Date>(new Date())
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [technicians, setTechnicians] = useState<Profile[]>([])
  const [technicianFilter, setTechnicianFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyAppointmentId, setBusyAppointmentId] = useState<string | null>(null)
  const [appointmentToEdit, setAppointmentToEdit] = useState<Appointment | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [appointmentToCancel, setAppointmentToCancel] = useState<Appointment | null>(null)
  const [appointmentToDelete, setAppointmentToDelete] = useState<Appointment | null>(null)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10
  const canFilterByTechnician = profile?.role ? ['supervisor', 'admin', 'superuser'].includes(profile.role) : false
  const isSuperuser = profile?.role === 'superuser'

  useEffect(() => {
    if (!profile || !canFilterByTechnician) return
    const loadTechnicians = async () => {
      try {
        const data = await fetchProfiles({
          role: 'technician',
          office_id: profile.role === 'superuser' ? undefined : profile.office_id ?? undefined,
        })
        setTechnicians(data)
      } catch {
        setTechnicians([])
      }
    }
    void loadTechnicians()
  }, [profile, canFilterByTechnician])

  useEffect(() => {
    if (!profile) return

    const loadAppointments = async () => {
      setIsLoading(true)
      setError(null)

      try {
        let start: Date
        let end: Date
        if (viewMode === 'day') {
          start = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate())
          end = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), 23, 59, 59, 999)
        } else if (viewMode === 'week') {
          const day = currentDate.getDay()
          const mondayOffset = day === 0 ? -6 : 1 - day
          start = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + mondayOffset)
          end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999)
        } else {
          start = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)
          end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0, 23, 59, 59, 999)
        }

        const filters: any = {
          start_date: start.toISOString(),
          end_date: end.toISOString(),
        }

        // If not superuser, filter by office
        if (profile.role !== 'superuser' && profile.office_id) {
          filters.office_id = profile.office_id
        }

        // If technician, show only their appointments
        if (profile.role === 'technician') {
          filters.technician_profile_id = profile.id
        }
        if (canFilterByTechnician && technicianFilter) {
          filters.technician_profile_id = technicianFilter
        }

        const data = await fetchAppointments(filters)
        setAppointments(data)
        setPage(1)
      } catch (loadError) {
        console.error(loadError)
        setError(loadError instanceof Error ? loadError.message : 'Failed to load appointments')
      } finally {
        setIsLoading(false)
      }
    }

    void loadAppointments()
  }, [profile, currentDate, viewMode, canFilterByTechnician, technicianFilter])

  if (!profile) {
    return <p className="text-slate-300">Debes iniciar sesión.</p>
  }

  if (!canAccessAgenda(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Agenda</h2>
        <p className="mt-2 text-slate-300">
          No tienes permiso para acceder a la agenda.
        </p>
      </section>
    )
  }

  const dateInputValue = [
    currentDate.getFullYear(),
    String(currentDate.getMonth() + 1).padStart(2, '0'),
    String(currentDate.getDate()).padStart(2, '0'),
  ].join('-')

  const handlePrevPeriod = () => {
    if (viewMode === 'day') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 1))
      return
    }
    if (viewMode === 'week') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() - 7))
      return
    }
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  }

  const handleNextPeriod = () => {
    if (viewMode === 'day') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 1))
      return
    }
    if (viewMode === 'week') {
      setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 7))
      return
    }
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))
  }

  const handleToday = () => {
    setCurrentDate(new Date())
  }

  const handleDateChange = (value: string) => {
    if (!value) return
    const [year, month, day] = value.split('-').map(Number)
    setCurrentDate(new Date(year, month - 1, day))
  }

  const updateLocalAppointment = (updated: Appointment) => {
    setAppointments((current) => current.map((item) => (item.id === updated.id ? updated : item)))
  }

  const handleQuickEdit = async (appointment: Appointment) => {
    if (!isSuperuser || appointment.status === 'completed') return
    setActionError(null)
    setAppointmentToEdit(appointment)
    setEditTitle(appointment.title)
    setEditDescription(appointment.description ?? '')
  }

  const confirmQuickEdit = async () => {
    if (!appointmentToEdit) return
    const normalizedTitle = editTitle.trim()
    if (!normalizedTitle) {
      setActionError('El título no puede estar vacío.')
      return
    }

    setBusyAppointmentId(appointmentToEdit.id)
    setActionError(null)
    try {
      const updated = await updateAppointment(appointmentToEdit.id, {
        title: normalizedTitle,
        description: editDescription.trim(),
      })
      updateLocalAppointment(updated)
      setAppointmentToEdit(null)
    } catch (actionErr) {
      setActionError(actionErr instanceof Error ? actionErr.message : 'No se pudo editar la cita.')
    } finally {
      setBusyAppointmentId(null)
    }
  }

  const handleCancelAppointment = async (appointment: Appointment) => {
    if (!isSuperuser || appointment.status === 'completed') return
    setActionError(null)
    setAppointmentToCancel(appointment)
  }

  const confirmCancelAppointment = async () => {
    if (!appointmentToCancel) return

    setBusyAppointmentId(appointmentToCancel.id)
    setActionError(null)
    try {
      const updated = await updateAppointment(appointmentToCancel.id, { status: 'cancelled' })
      updateLocalAppointment(updated)
      setAppointmentToCancel(null)
    } catch (actionErr) {
      setActionError(actionErr instanceof Error ? actionErr.message : 'No se pudo cancelar la cita.')
    } finally {
      setBusyAppointmentId(null)
    }
  }

  const handleDeleteAppointment = async (appointment: Appointment) => {
    if (!isSuperuser || appointment.status === 'completed') return
    setActionError(null)
    setAppointmentToDelete(appointment)
  }

  const confirmDeleteAppointment = async () => {
    if (!appointmentToDelete) return

    setBusyAppointmentId(appointmentToDelete.id)
    setActionError(null)
    try {
      await deleteAppointment(appointmentToDelete.id)
      setAppointments((current) => current.filter((item) => item.id !== appointmentToDelete.id))
      setAppointmentToDelete(null)
    } catch (actionErr) {
      setActionError(actionErr instanceof Error ? actionErr.message : 'No se pudo eliminar la cita.')
    } finally {
      setBusyAppointmentId(null)
    }
  }

  const filteredAppointments = useMemo(() => {
    if (!statusFilter) return appointments
    if (statusFilter === 'pending') {
      return appointments.filter((apt) => apt.status === 'scheduled' || apt.status === 'in-progress')
    }
    return appointments.filter((apt) => apt.status === statusFilter)
  }, [appointments, statusFilter])

  const pagedAppointments = useMemo(
    () => filteredAppointments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredAppointments, page],
  )

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-semibold text-slate-100">Agenda</h2>
            <p className="mt-2 text-sm text-slate-300">
              Consulta de citas por día, semana y mes.
            </p>
          </div>
          <button
            aria-label="Nueva cita"
            disabled={!canCreateAppointment(profile.role)}
            title={
              canCreateAppointment(profile.role)
                ? 'Nueva cita'
                : 'No tienes permiso para crear citas'
            }
            onClick={() => {
              if (!canCreateAppointment(profile.role)) return
              navigate('/appointments/new')
            }}
            className={`shrink-0 rounded px-4 py-2 text-lg font-semibold leading-none text-white ${
              canCreateAppointment(profile.role)
                ? 'bg-indigo-600 hover:bg-indigo-500'
                : 'cursor-not-allowed bg-slate-700 opacity-60'
            }`}
          >
            +
          </button>
        </div>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        {/* Calendar Controls */}
        <div className="mb-6 space-y-3">
          <div className="rounded border border-[#2c7798] bg-[#0f5f88] p-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="min-w-0 flex-1 rounded border border-slate-400 bg-slate-100 px-2 py-1 text-sm text-slate-700 sm:min-w-[220px] md:max-w-[240px]">
                <input
                  type="date"
                  value={dateInputValue}
                  onChange={(e) => handleDateChange(e.target.value)}
                  onClick={(e) => {
                    const input = e.currentTarget
                    if (typeof input.showPicker === 'function') {
                      input.showPicker()
                    }
                  }}
                  className="w-full cursor-pointer bg-transparent pr-1 text-slate-700 outline-none [color-scheme:light] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:brightness-0 [&::-webkit-calendar-picker-indicator]:contrast-200"
                  aria-label="Agenda date"
                />
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  onClick={handlePrevPeriod}
                  className="rounded border border-[#6ca4be] bg-[#1d6f98] px-2 py-1 text-white transition-colors hover:bg-[#2a7fa8]"
                  aria-label="Previous period"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="h-4 w-4"
                  >
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
                <button
                  onClick={handleNextPeriod}
                  className="rounded border border-[#6ca4be] bg-[#1d6f98] px-2 py-1 text-white transition-colors hover:bg-[#2a7fa8]"
                  aria-label="Next period"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="h-4 w-4"
                  >
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </button>
                <button
                  onClick={handleToday}
                  className="rounded border border-[#6ca4be] bg-[#1d6f98] px-3 py-1 text-sm font-medium text-white transition-colors hover:bg-[#2a7fa8]"
                >
                  Hoy
                </button>
              </div>
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-2 ${canFilterByTechnician ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2'}`}>
            {canFilterByTechnician ? (
              <select
                value={technicianFilter}
                onChange={(e) => setTechnicianFilter(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="">Todos los técnicos</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.full_name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as ViewMode)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="day">Día</option>
              <option value="month">Mes</option>
              <option value="week">Semana</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter)
                setPage(1)
              }}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="">Todas las citas</option>
              <option value="pending">Pendientes</option>
              <option value="completed">Completadas</option>
              <option value="cancelled">Canceladas</option>
            </select>
          </div>
        </div>

        {/* Calendar View */}
        {isLoading ? (
          <p className="text-slate-300">Cargando citas…</p>
        ) : error ? (
          <p className="text-red-400">{error}</p>
        ) : (
          <div className="space-y-4">
            {actionError ? (
              <p className="rounded border border-red-800 bg-red-900/20 px-3 py-2 text-sm text-red-300">
                {actionError}
              </p>
            ) : null}
            {filteredAppointments.length === 0 ? (
              <p className="text-slate-400">No hay citas para este periodo.</p>
            ) : (
              <div className="space-y-2">
                {pagedAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="rounded border border-slate-700 bg-slate-950 p-3"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="font-semibold text-slate-100">{apt.title}</p>
                        <p className="text-sm text-slate-400">{apt.client_name}</p>
                        <p className="text-xs text-slate-500">
                          {apt.is_open_schedule
                            ? `${new Date(apt.scheduled_at).toLocaleDateString('es-MX')} · horario abierto`
                            : new Date(apt.scheduled_at).toLocaleString('es-MX')}
                        </p>
                        {apt.description && (
                          <p className="mt-1 text-sm text-slate-300">{apt.description}</p>
                        )}
                      </div>
                      <span
                        className={`rounded px-2 py-1 text-xs font-medium ${
                          apt.status === 'completed'
                            ? 'bg-emerald-900 text-emerald-200'
                            : apt.status === 'in-progress'
                              ? 'bg-blue-900 text-blue-200'
                              : apt.status === 'cancelled'
                                ? 'bg-red-900 text-red-200'
                                : 'bg-indigo-900 text-indigo-200'
                        }`}
                      >
                        {apt.status}
                      </span>
                    </div>
                    {isSuperuser && apt.status !== 'completed' ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleQuickEdit(apt)}
                          disabled={busyAppointmentId === apt.id}
                          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                        >
                          Editar
                        </button>
                        {apt.status !== 'cancelled' ? (
                          <button
                            type="button"
                            onClick={() => void handleCancelAppointment(apt)}
                            disabled={busyAppointmentId === apt.id}
                            className="rounded border border-amber-700 px-2 py-1 text-xs text-amber-200 hover:bg-amber-900/30 disabled:opacity-50"
                          >
                            Cancelar
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleDeleteAppointment(apt)}
                          disabled={busyAppointmentId === apt.id}
                          className="rounded border border-red-700 px-2 py-1 text-xs text-red-300 hover:bg-red-900/30 disabled:opacity-50"
                        >
                          Eliminar
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            <Pagination
              page={page}
              totalItems={filteredAppointments.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>
      {appointmentToEdit ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Editar cita</h3>
            <div className="mt-4 space-y-3">
              <label className="block space-y-1 text-sm">
                <span>Título</span>
                <input
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Descripción</span>
                <textarea
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  rows={4}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAppointmentToEdit(null)}
                disabled={busyAppointmentId === appointmentToEdit.id}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmQuickEdit()}
                disabled={busyAppointmentId === appointmentToEdit.id}
                className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {busyAppointmentId === appointmentToEdit.id ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {appointmentToCancel ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Cancelar cita</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Seguro que deseas cancelar la cita <span className="font-semibold text-slate-100">{appointmentToCancel.title}</span>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAppointmentToCancel(null)}
                disabled={busyAppointmentId === appointmentToCancel.id}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => void confirmCancelAppointment()}
                disabled={busyAppointmentId === appointmentToCancel.id}
                className="rounded bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
              >
                {busyAppointmentId === appointmentToCancel.id ? 'Cancelando...' : 'Confirmar cancelación'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {appointmentToDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Eliminar cita</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Seguro que deseas eliminar la cita <span className="font-semibold text-slate-100">{appointmentToDelete.title}</span>?
            </p>
            <p className="mt-1 text-xs text-slate-400">Esta acción no se puede deshacer.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAppointmentToDelete(null)}
                disabled={busyAppointmentId === appointmentToDelete.id}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteAppointment()}
                disabled={busyAppointmentId === appointmentToDelete.id}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {busyAppointmentId === appointmentToDelete.id ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
