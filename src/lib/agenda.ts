import { supabase } from './supabase'
import { type Appointment, type AppointmentReschedule } from '../types'

export interface CreateAppointmentPayload {
  title: string
  description?: string
  office_id: string
  created_by_profile_id: string
  technician_profile_id: string
  equipment_id?: string
  client_name: string
  scheduled_at: string
  duration_minutes: number
  scheduled_by: string
  service_type: string
  is_open_schedule: boolean
  community: string
  google_maps_url?: string
  equipment_insurance: 'si' | 'no' | 'servicio_comodato'
  last_equipment_replacement_date?: string
  current_plan: string
  current_ip: string
  total_charge: number
  notes?: string
}

export interface UpdateAppointmentPayload {
  title?: string
  description?: string
  status?: 'scheduled' | 'in-progress' | 'completed' | 'cancelled'
  notes?: string
  scheduled_at?: string
  technician_profile_id?: string
  is_open_schedule?: boolean
}

export interface RescheduleAppointmentPayload {
  new_scheduled_at: string
  new_technician_profile_id: string
  reason: string
}

export const fetchAppointments = async (filters?: {
  office_id?: string
  technician_profile_id?: string
  status?: string
  start_date?: string
  end_date?: string
}): Promise<Appointment[]> => {
  let query = supabase
    .from('appointments')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_id', filters.office_id)
  }

  if (filters?.technician_profile_id) {
    query = query.eq('technician_profile_id', filters.technician_profile_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.start_date && filters?.end_date) {
    query = query
      .gte('scheduled_at', filters.start_date)
      .lte('scheduled_at', filters.end_date)
  }

  query = query.order('scheduled_at', { ascending: true })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const fetchAppointmentById = async (id: string): Promise<Appointment | null> => {
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ?? null
}

export const createAppointment = async (payload: CreateAppointmentPayload): Promise<Appointment> => {
  const { data, error } = await supabase
    .from('appointments')
    .insert([
      {
        title: payload.title,
        description: payload.description ?? null,
        office_id: payload.office_id,
        created_by_profile_id: payload.created_by_profile_id,
        technician_profile_id: payload.technician_profile_id,
        equipment_id: payload.equipment_id ?? null,
        client_name: payload.client_name,
        scheduled_at: payload.scheduled_at,
        duration_minutes: payload.duration_minutes,
        scheduled_by: payload.scheduled_by,
        service_type: payload.service_type,
        is_open_schedule: payload.is_open_schedule,
        community: payload.community,
        google_maps_url: payload.google_maps_url ?? null,
        equipment_insurance: payload.equipment_insurance,
        last_equipment_replacement_date: payload.last_equipment_replacement_date ?? null,
        current_plan: payload.current_plan,
        current_ip: payload.current_ip,
        total_charge: payload.total_charge,
        notes: payload.notes ?? null,
      },
    ])
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateAppointment = async (
  id: string,
  payload: UpdateAppointmentPayload,
): Promise<Appointment> => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const patch: Record<string, any> = { updated_at: new Date().toISOString() }
  if (payload.title !== undefined) patch.title = payload.title
  if (payload.description !== undefined) patch.description = payload.description
  if (payload.status !== undefined) patch.status = payload.status
  if (payload.notes !== undefined) patch.notes = payload.notes
  if (payload.scheduled_at !== undefined) patch.scheduled_at = payload.scheduled_at
  if (payload.technician_profile_id !== undefined) patch.technician_profile_id = payload.technician_profile_id
  if (payload.is_open_schedule !== undefined) patch.is_open_schedule = payload.is_open_schedule

  const { data, error } = await supabase
    .from('appointments')
    .update(patch)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const rescheduleAppointment = async (
  appointment_id: string,
  payload: RescheduleAppointmentPayload,
): Promise<Appointment> => {
  // First, get the current appointment
  const current = await fetchAppointmentById(appointment_id)
  if (!current) {
    throw new Error('Appointment not found')
  }

  // Create reschedule record
  const { error: rescheduleError } = await supabase
    .from('appointment_reschedules')
    .insert([
      {
        appointment_id,
        previous_scheduled_at: current.scheduled_at,
        previous_technician_profile_id: current.technician_profile_id,
        new_scheduled_at: payload.new_scheduled_at,
        new_technician_profile_id: payload.new_technician_profile_id,
        reason: payload.reason,
      },
    ])

  if (rescheduleError) {
    throw rescheduleError
  }

  // Update the appointment
  const { data, error } = await supabase
    .from('appointments')
    .update({
      scheduled_at: payload.new_scheduled_at,
      technician_profile_id: payload.new_technician_profile_id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', appointment_id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const deleteAppointment = async (id: string): Promise<void> => {
  const { error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', id)

  if (error) {
    throw error
  }
}

export const fetchAppointmentReschedules = async (appointment_id: string): Promise<AppointmentReschedule[]> => {
  const { data, error } = await supabase
    .from('appointment_reschedules')
    .select('*')
    .eq('appointment_id', appointment_id)
    .order('rescheduled_at', { ascending: false })

  if (error) {
    throw error
  }

  return data ?? []
}
