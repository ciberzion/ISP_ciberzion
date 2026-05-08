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

/** Empty or whitespace-only is OK; if there is text, enforce minimum length. */
const optionalTextMin = (min: number, whenPresentMsg: string) =>
  z.string().refine((s) => {
    const t = s.trim()
    return t.length === 0 || t.length >= min
  }, { message: whenPresentMsg })

const appointmentSchema = z.object({
  scheduled_by: z.string().min(2, 'Indica quién agenda la cita'),
  service_type: z.enum(SERVICE_TYPES, { message: 'Selecciona un tipo de servicio' }),
  technician_profile_id: z.string().min(1, 'Selecciona un técnico'),
  equipment_id: z.string(),
  client_name: z.string().min(3, 'Ingresa el nombre del cliente'),
  scheduled_date: z.string().min(1, 'Selecciona la fecha'),
  scheduled_time: z.string(),
  community: optionalTextMin(2, 'Si escribes comunidad o barrio, usa al menos 2 caracteres'),
  google_maps_url: z.string().refine((s) => {
    const t = s.trim()
    if (t === '') return true
    return z.string().url().safeParse(t).success
  }, 'Ingresa un enlace válido de Google Maps'),
  equipment_insurance: z.enum(EQUIPMENT_INSURANCE_OPTIONS, { message: 'Selecciona una opción de seguro' }),
  last_equipment_replacement_date: z.string(),
  current_plan: optionalTextMin(2, 'Si escribes el plan, usa al menos 2 caracteres'),
  current_ip: optionalTextMin(3, 'Si escribes la IP, usa al menos 3 caracteres'),
  total_charge: z.number().min(0, { message: 'El total no puede ser negativo' }),
  description: z.string().min(10, 'La descripción es obligatoria y debe tener al menos 10 caracteres'),
  notes: z.string(),
}).superRefine((values, ctx) => {
  if (values.equipment_insurance === 'si' && !values.last_equipment_replacement_date.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['last_equipment_replacement_date'],
      message: 'Indica la fecha de último reemplazo de equipos',
    })
  }
})

type AppointmentForm = z.infer<typeof appointmentSchema>

const RequiredStar = () => (
  <span className="ml-0.5 font-semibold text-red-500" aria-hidden="true">
    *
  </span>
)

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
  const [officeFieldError, setOfficeFieldError] = useState(false)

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

  const fieldMsg = (name: keyof AppointmentForm) =>
    form.formState.errors[name]?.message as string | undefined

  const inputClass = (name: keyof AppointmentForm) =>
    [
      'w-full rounded border bg-slate-950 px-3 py-2 text-slate-100 outline-none transition-colors',
      fieldMsg(name)
        ? 'border-red-500 ring-2 ring-red-500/40 focus:border-red-400 focus:ring-red-400/50'
        : 'border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40',
    ].join(' ')

  const labelClass = (name: keyof AppointmentForm) =>
    fieldMsg(name) ? 'text-red-300' : 'text-slate-200'

  useEffect(() => {
    if (!profile) return

    const loadOptions = async () => {
      setIsLoadingOptions(true)
      setError(null)
      try {
        const officeId =
          profile.role === 'superuser' || profile.role === 'admin'
            ? undefined
            : (profile.office_id ?? undefined)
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
      setOfficeFieldError(true)
      return
    }
    setOfficeFieldError(false)

    setError(null)
    setIsSubmitting(true)
    try {
      const normalizedTime =
        values.scheduled_time && values.scheduled_time.trim() ? values.scheduled_time.trim() : '12:00'
      const scheduledAt = new Date(`${values.scheduled_date}T${normalizedTime}`)
      const generatedTitle = `${values.service_type} - ${values.client_name}`
      const totalCharge = Number.isFinite(values.total_charge) && !Number.isNaN(values.total_charge) ? values.total_charge : 0
      await createAppointment({
        title: generatedTitle,
        description: values.description.trim(),
        office_id: officeId,
        created_by_profile_id: profile.id,
        technician_profile_id: values.technician_profile_id,
        equipment_id: values.equipment_id.trim() || undefined,
        client_name: values.client_name.trim(),
        scheduled_at: scheduledAt.toISOString(),
        duration_minutes: 60,
        scheduled_by: values.scheduled_by.trim(),
        service_type: values.service_type,
        is_open_schedule: !values.scheduled_time || !values.scheduled_time.trim(),
        community: values.community.trim(),
        google_maps_url: values.google_maps_url.trim() || undefined,
        equipment_insurance: values.equipment_insurance,
        last_equipment_replacement_date:
          values.equipment_insurance === 'si'
            ? values.last_equipment_replacement_date.trim() || undefined
            : undefined,
        current_plan: values.current_plan.trim(),
        current_ip: values.current_ip.trim(),
        total_charge: totalCharge,
        notes: values.notes.trim() || undefined,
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
          {(!profile.office_id || profile.role === 'superuser' || profile.role === 'admin') ? (
            <label className="block space-y-1 text-sm md:col-span-2">
              <span className={officeFieldError ? 'text-red-300' : ''}>
                Oficina
                <RequiredStar />
              </span>
              <select
                className={
                  officeFieldError
                    ? 'w-full rounded border border-red-500 bg-slate-950 px-3 py-2 text-slate-100 ring-2 ring-red-500/40 outline-none'
                    : 'w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100'
                }
                value={selectedOfficeId}
                onChange={(e) => {
                  setOfficeFieldError(false)
                  setSelectedOfficeId(e.target.value)
                }}
              >
                <option value="">Selecciona una oficina</option>
                {offices.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.code} - {office.name}
                  </option>
                ))}
              </select>
              {officeFieldError ? (
                <p className="text-xs text-red-400">Selecciona una oficina para registrar la cita.</p>
              ) : null}
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            <span className={labelClass('scheduled_by')}>
              Quién agenda la cita
              <RequiredStar />
            </span>
            <input
              className={inputClass('scheduled_by')}
              placeholder="Ej. Zaira"
              {...form.register('scheduled_by')}
            />
            {fieldMsg('scheduled_by') ? <p className="text-xs text-red-400">{fieldMsg('scheduled_by')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('service_type')}>
              Tipo de servicio
              <RequiredStar />
            </span>
            <select
              className={inputClass('service_type')}
              {...form.register('service_type')}
            >
              {SERVICE_TYPES.map((serviceType) => (
                <option key={serviceType} value={serviceType}>
                  {serviceType}
                </option>
              ))}
            </select>
            {fieldMsg('service_type') ? <p className="text-xs text-red-400">{fieldMsg('service_type')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('technician_profile_id')}>
              Técnico
              <RequiredStar />
            </span>
            <select
              className={inputClass('technician_profile_id')}
              {...form.register('technician_profile_id')}
            >
              <option value="">Selecciona un técnico</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.full_name}
                </option>
              ))}
            </select>
            {fieldMsg('technician_profile_id') ? (
              <p className="text-xs text-red-400">{fieldMsg('technician_profile_id')}</p>
            ) : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('client_name')}>
              Cliente
              <RequiredStar />
            </span>
            <input
              className={inputClass('client_name')}
              {...form.register('client_name')}
            />
            {fieldMsg('client_name') ? <p className="text-xs text-red-400">{fieldMsg('client_name')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('equipment_id')}>Equipo (opcional)</span>
            <select
              className={inputClass('equipment_id')}
              {...form.register('equipment_id')}
            >
              <option value="">Sin equipo</option>
              {equipment.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.barcode ?? item.serial_number ?? item.id}
                </option>
              ))}
            </select>
            {fieldMsg('equipment_id') ? <p className="text-xs text-red-400">{fieldMsg('equipment_id')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('scheduled_date')}>
              Fecha
              <RequiredStar />
            </span>
            <input
              type="date"
              className={`${inputClass('scheduled_date')} [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:contrast-200`}
              {...form.register('scheduled_date')}
            />
            {fieldMsg('scheduled_date') ? <p className="text-xs text-red-400">{fieldMsg('scheduled_date')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('scheduled_time')}>Hora (opcional)</span>
            <input
              type="time"
              className={inputClass('scheduled_time')}
              {...form.register('scheduled_time')}
            />
            {fieldMsg('scheduled_time') ? <p className="text-xs text-red-400">{fieldMsg('scheduled_time')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('community')}>Comunidad / Colonia / Barrio (opcional)</span>
            <input
              className={inputClass('community')}
              {...form.register('community')}
            />
            {fieldMsg('community') ? <p className="text-xs text-red-400">{fieldMsg('community')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('google_maps_url')}>Enlace Google Maps (opcional)</span>
            <input
              className={inputClass('google_maps_url')}
              placeholder="https://maps.google.com/..."
              {...form.register('google_maps_url')}
            />
            {fieldMsg('google_maps_url') ? (
              <p className="text-xs text-red-400">{fieldMsg('google_maps_url')}</p>
            ) : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('equipment_insurance')}>
              Seguro de equipos
              <RequiredStar />
            </span>
            <select
              className={inputClass('equipment_insurance')}
              {...form.register('equipment_insurance')}
            >
              <option value="si">Sí</option>
              <option value="no">No</option>
              <option value="servicio_comodato">Servicio comodato</option>
            </select>
            {fieldMsg('equipment_insurance') ? (
              <p className="text-xs text-red-400">{fieldMsg('equipment_insurance')}</p>
            ) : null}
          </label>
          {selectedInsurance === 'si' ? (
            <label className="block space-y-1 text-sm">
              <span className={labelClass('last_equipment_replacement_date')}>
                Fecha de último reemplazo de equipos
                <RequiredStar />
              </span>
              <input
                type="date"
                className={`${inputClass('last_equipment_replacement_date')} [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:contrast-200`}
                {...form.register('last_equipment_replacement_date')}
              />
              {fieldMsg('last_equipment_replacement_date') ? (
                <p className="text-xs text-red-400">{fieldMsg('last_equipment_replacement_date')}</p>
              ) : null}
            </label>
          ) : null}
          <label className="block space-y-1 text-sm">
            <span className={labelClass('current_plan')}>Plan actual (opcional)</span>
            <input
              className={inputClass('current_plan')}
              {...form.register('current_plan')}
            />
            {fieldMsg('current_plan') ? <p className="text-xs text-red-400">{fieldMsg('current_plan')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('current_ip')}>IP actual (opcional)</span>
            <input
              className={inputClass('current_ip')}
              {...form.register('current_ip')}
            />
            {fieldMsg('current_ip') ? <p className="text-xs text-red-400">{fieldMsg('current_ip')}</p> : null}
          </label>
          <label className="block space-y-1 text-sm">
            <span className={labelClass('total_charge')}>
              Total a cobrar
              <RequiredStar />
            </span>
            <input
              type="number"
              min={0}
              step={0.01}
              className={inputClass('total_charge')}
              {...form.register('total_charge', {
                valueAsNumber: true,
                setValueAs: (v) => {
                  if (v === '' || v === null || v === undefined) return 0
                  const n = typeof v === 'number' ? v : Number(v)
                  return Number.isFinite(n) && !Number.isNaN(n) ? n : 0
                },
              })}
            />
            {fieldMsg('total_charge') ? <p className="text-xs text-red-400">{fieldMsg('total_charge')}</p> : null}
          </label>
        </div>

        <label className="block space-y-1 text-sm">
          <span className={labelClass('description')}>
            Descripción
            <RequiredStar />
          </span>
          <textarea
            rows={3}
            className={inputClass('description')}
            {...form.register('description')}
          />
          {fieldMsg('description') ? <p className="text-xs text-red-400">{fieldMsg('description')}</p> : null}
        </label>

        <label className="block space-y-1 text-sm">
          <span className={labelClass('notes')}>Notas internas (opcional)</span>
          <textarea
            rows={3}
            className={inputClass('notes')}
            {...form.register('notes')}
          />
          {fieldMsg('notes') ? <p className="text-xs text-red-400">{fieldMsg('notes')}</p> : null}
        </label>

        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {Object.keys(form.formState.errors).length > 0 || officeFieldError ? (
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
