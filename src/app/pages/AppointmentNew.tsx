import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { canCreateAppointment } from '../../lib/permissions'
import { createAppointment } from '../../lib/agenda'
import { fetchProfiles } from '../../lib/auth'
import { fetchEquipment } from '../../lib/inventory'
import { fetchOffices, type Office } from '../../lib/offices'
import type { Equipment, Profile } from '../../types'

const SERVICE_TYPES = [
  'Actividad',
  'Instalación',
  'Soporte Técnico',
  'Cambio de domicilio',
  'Reubicación de equipos',
  'Recolección de equipos',
  'Reconexión',
  'Cambio de contraseña',
  'Visita de servicio',
  'Evaluación de zona',
  'Promoción',
  'Otro',
  'Instalación de base emisora',
  'Soporte a base emisora',
  'Visita de Mantenimiento',
] as const

const EQUIPMENT_INSURANCE_OPTIONS = ['si', 'no', 'servicio_comodato'] as const

const appointmentSchema = z.object({
  scheduled_by: z.string().min(2, 'Indica quién agenda la cita'),
  service_type: z.enum(SERVICE_TYPES, { message: 'Selecciona un tipo de servicio' }),
  technician_profile_id: z.string().min(1, 'Selecciona un técnico'),
  equipment_id: z.string().optional(),
  client_name: z.string().min(3, 'Ingresa el nombre del cliente'),
  scheduled_date: z.string().min(1, 'Selecciona la fecha'),
  scheduled_time: z.string().optional(),
  community: z.string().min(2, 'Ingresa comunidad, colonia o barrio'),
  google_maps_url: z.string().url('Ingresa un enlace válido de Google Maps').or(z.literal('')),
  equipment_insurance: z.enum(EQUIPMENT_INSURANCE_OPTIONS, { message: 'Selecciona una opción de seguro' }),
  last_equipment_replacement_date: z.string().optional(),
  current_plan: z.string().min(2, 'Ingresa el plan actual'),
  current_ip: z.string().min(3, 'Ingresa la IP actual'),
  total_charge: z.number().min(0, 'El total no puede ser negativo'),
  description: z.string().min(10, 'La descripción es obligatoria y debe tener al menos 10 caracteres'),
  notes: z.string().optional(),
}).superRefine((values, ctx) => {
  if (values.equipment_insurance === 'si' && !values.last_equipment_replacement_date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['last_equipment_replacement_date'],
      message: 'Indica la fecha de último reemplazo de equipos',
    })
  }
})

type AppointmentForm = z.infer<typeof appointmentSchema>

export const AppointmentNewPage = () => {
  const navigate = useNavigate()
  const { profile } = useCurrentUser()
  const [technicians, setTechnicians] = useState<Profile[]>([])
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [offices, setOffices] = useState<Office[]>([])
  const [selectedOfficeId, setSelectedOfficeId] = useState('')
  const [isLoadingOptions, setIsLoadingOptions] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const form = useForm<AppointmentForm>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      scheduled_by: '',
      service_type: 'Soporte Técnico',
      description: '',
      technician_profile_id: '',
      equipment_id: '',
      client_name: '',
      scheduled_date: '',
      scheduled_time: '',
      community: '',
      google_maps_url: '',
      equipment_insurance: 'no',
      last_equipment_replacement_date: '',
      current_plan: '',
      current_ip: '',
      total_charge: 0,
      notes: '',
    },
  })
  const selectedInsurance = form.watch('equipment_insurance')

  useEffect(() => {
    if (!profile) return

    const loadOptions = async () => {
      setIsLoadingOptions(true)
      setError(null)
      try {
        const officeId = profile.role === 'superuser' ? undefined : (profile.office_id ?? undefined)
        const [techs, eq, officeList] = await Promise.all([
          fetchProfiles({ role: 'technician', office_id: officeId }),
          fetchEquipment({ office_id: officeId }),
          fetchOffices(),
        ])
        setTechnicians(techs)
        setEquipment(eq.filter((item) => ['new', 'in-stock', 'used', 'returned'].includes(item.status)))
        const activeOffices = officeList.filter((office) => office.is_active)
        setOffices(activeOffices)
        if (profile.office_id) {
          setSelectedOfficeId(profile.office_id)
        } else if (activeOffices.length > 0) {
          setSelectedOfficeId(activeOffices[0].id)
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar opciones')
      } finally {
        setIsLoadingOptions(false)
      }
    }

    void loadOptions()
  }, [profile])

  if (!profile) {
    return <p className="text-slate-300">Debes iniciar sesión.</p>
  }

  if (!canCreateAppointment(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Nueva cita</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para crear citas.</p>
      </section>
    )
  }

  const onSubmit = async (values: AppointmentForm) => {
    const officeId = profile.office_id ?? selectedOfficeId
    if (!officeId) {
      setError('Selecciona una oficina para registrar la cita.')
      return
    }

    setError(null)
    setIsSubmitting(true)
    try {
      const normalizedTime = values.scheduled_time && values.scheduled_time.trim() ? values.scheduled_time : '12:00'
      const scheduledAt = new Date(`${values.scheduled_date}T${normalizedTime}`)
      const generatedTitle = `${values.service_type} - ${values.client_name}`
      await createAppointment({
        title: generatedTitle,
        description: values.description,
        office_id: officeId,
        created_by_profile_id: profile.id,
        technician_profile_id: values.technician_profile_id,
        equipment_id: values.equipment_id || undefined,
        client_name: values.client_name,
        scheduled_at: scheduledAt.toISOString(),
        duration_minutes: 60,
        scheduled_by: values.scheduled_by,
        service_type: values.service_type,
        is_open_schedule: !values.scheduled_time || !values.scheduled_time.trim(),
        community: values.community,
        google_maps_url: values.google_maps_url || undefined,
        equipment_insurance: values.equipment_insurance,
        last_equipment_replacement_date:
          values.equipment_insurance === 'si' ? values.last_equipment_replacement_date || undefined : undefined,
        current_plan: values.current_plan,
        current_ip: values.current_ip,
        total_charge: values.total_charge,
        notes: values.notes || undefined,
      })
      navigate('/agenda', { replace: true })
    } catch (submitError) {
      const apiError = submitError as { message?: string; details?: string; hint?: string }
      const detailedMessage = [apiError?.message, apiError?.details, apiError?.hint]
        .filter(Boolean)
        .join(' | ')
      setError(detailedMessage || 'No se pudo crear la cita')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold text-slate-100">Nueva cita</h2>
            <p className="mt-2 text-sm text-slate-300">
              Registra una cita para agenda técnica y seguimiento con cliente.
            </p>
          </div>
          <Link
            to="/agenda"
            className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Volver
          </Link>
        </div>
      </div>

      <form
        className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        {isLoadingOptions ? <p className="text-slate-400">Cargando opciones…</p> : null}

        <div className="grid gap-4 md:grid-cols-2">
          {(!profile.office_id || profile.role === 'superuser') ? (
            <label className="block space-y-1 text-sm md:col-span-2">
              <span>Oficina</span>
              <select
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                value={selectedOfficeId}
                onChange={(e) => setSelectedOfficeId(e.target.value)}
              >
                <option value="">Selecciona una oficina</option>
                {offices.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.code} - {office.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            <span>Quién agenda la cita</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="Ej. Zaira"
              {...form.register('scheduled_by')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Tipo de servicio</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('service_type')}
            >
              {SERVICE_TYPES.map((serviceType) => (
                <option key={serviceType} value={serviceType}>
                  {serviceType}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Técnico</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('technician_profile_id')}
            >
              <option value="">Selecciona un técnico</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.full_name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Cliente</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('client_name')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Equipo (opcional)</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('equipment_id')}
            >
              <option value="">Sin equipo</option>
              {equipment.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.barcode ?? item.serial_number ?? item.id}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>Fecha</span>
            <input
              type="date"
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:contrast-200"
              {...form.register('scheduled_date')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Hora (opcional)</span>
            <input
              type="time"
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('scheduled_time')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Comunidad / Colonia / Barrio</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('community')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Enlace Google Maps (opcional)</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="https://maps.google.com/..."
              {...form.register('google_maps_url')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Seguro de equipos</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('equipment_insurance')}
            >
              <option value="si">Sí</option>
              <option value="no">No</option>
              <option value="servicio_comodato">Servicio comodato</option>
            </select>
          </label>
          {selectedInsurance === 'si' ? (
            <label className="block space-y-1 text-sm">
              <span>Fecha de último reemplazo de equipos</span>
              <input
                type="date"
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:contrast-200"
                {...form.register('last_equipment_replacement_date')}
              />
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            <span>Plan actual</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('current_plan')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>IP actual</span>
            <input
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('current_ip')}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Total a cobrar</span>
            <input
              type="number"
              min={0}
              step={0.01}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('total_charge', { valueAsNumber: true })}
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm">
          <span>Descripción</span>
          <textarea
            rows={3}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('description')}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span>Notas internas (opcional)</span>
          <textarea
            rows={3}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('notes')}
          />
        </label>

        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {Object.keys(form.formState.errors).length > 0 ? (
          <p className="text-sm text-red-400">Revisa los campos marcados e inténtalo de nuevo.</p>
        ) : null}
        <button
          type="submit"
          disabled={isSubmitting || isLoadingOptions}
          className="rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Guardando…' : 'Crear cita'}
        </button>
      </form>
    </section>
  )
}
