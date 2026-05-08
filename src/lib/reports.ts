import { supabase } from './supabase'
import type {
  EquipmentStatusReport,
  AppointmentSummaryReport,
  ServiceOrderSummaryReport,
  EquipmentMovementReport,
  TechnicianWorkloadReport,
} from '../types'

export interface ReportFilters {
  office_id?: string
  technician_id?: string
  status?: string
  start_date?: string
  end_date?: string
  product_id?: string
}

// Equipment Status Reports
export const fetchEquipmentStatusReport = async (filters?: ReportFilters): Promise<EquipmentStatusReport[]> => {
  let query = supabase
    .from('equipment_status_report')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_id', filters.office_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.product_id) {
    // Note: This would require joining with equipment table, simplified for now
    // In a real implementation, you might need a custom query
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

// Appointment Summary Reports
export const fetchAppointmentSummaryReport = async (filters?: ReportFilters): Promise<AppointmentSummaryReport[]> => {
  let query = supabase
    .from('appointment_summary_report')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_code', filters.office_id) // office_code is actually the office code
  }

  if (filters?.technician_id) {
    // This would need to be implemented with a custom query since the view doesn't have technician_id
    // For now, we'll filter on the client side or create a more complex query
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.start_date && filters?.end_date) {
    query = query
      .gte('scheduled_at', filters.start_date)
      .lte('scheduled_at', filters.end_date)
  }

  query = query.order('scheduled_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

// Service Order Summary Reports
export const fetchServiceOrderSummaryReport = async (filters?: ReportFilters): Promise<ServiceOrderSummaryReport[]> => {
  let query = supabase
    .from('service_order_summary_report')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_code', filters.office_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.start_date && filters?.end_date) {
    query = query
      .gte('appointment_date', filters.start_date)
      .lte('appointment_date', filters.end_date)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

// Equipment Movement Reports
export const fetchEquipmentMovementReport = async (filters?: ReportFilters): Promise<EquipmentMovementReport[]> => {
  let query = supabase
    .from('equipment_movement_report')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_code', filters.office_id)
  }

  if (filters?.start_date && filters?.end_date) {
    query = query
      .gte('moved_at', filters.start_date)
      .lte('moved_at', filters.end_date)
  }

  query = query.order('moved_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

// Technician Workload Reports
export const fetchTechnicianWorkloadReport = async (filters?: ReportFilters): Promise<TechnicianWorkloadReport[]> => {
  let query = supabase
    .from('technician_workload_report')
    .select('*')

  if (filters?.office_id) {
    query = query.eq('office_code', filters.office_id)
  }

  query = query.order('technician_name', { ascending: true })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

// Generic report fetcher
export const fetchReportData = async (
  reportType: 'equipment' | 'appointments' | 'service-orders' | 'movements' | 'technicians',
  filters?: ReportFilters,
) => {
  switch (reportType) {
    case 'equipment':
      return fetchEquipmentStatusReport(filters)
    case 'appointments':
      return fetchAppointmentSummaryReport(filters)
    case 'service-orders':
      return fetchServiceOrderSummaryReport(filters)
    case 'movements':
      return fetchEquipmentMovementReport(filters)
    case 'technicians':
      return fetchTechnicianWorkloadReport(filters)
    default:
      throw new Error('Invalid report type')
  }
}
