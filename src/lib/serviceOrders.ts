import { supabase } from './supabase'
import type {
  ServiceOrder,
  ServiceOrderSignature,
  SignerType,
  ServiceType,
  ContractType,
} from '../types'

export interface IspFields {
  // General
  service_type?: ServiceType
  contract_type?: ContractType
  installation_date?: string
  // Client supplement
  client_address?: string
  client_email?: string
  // Commercial
  plan_name?: string
  plan_price?: number
  payment_day_start?: number
  payment_day_end?: number
  cut_day?: number
  suspension_day?: number
  suspension_time?: string
  // Payments
  payment_installation?: number
  payment_monthly?: number
  payment_insurance?: number
  payment_other_concept?: string
  payment_total?: number
  // Technical
  ip_address?: string
  replaced_equipment?: string
  onu_model?: string
  onu_serial?: string
  onu_mac?: string
  signal_strength?: number
  cable_drop_meters?: number
  connectors_count?: number
  ssid_main?: string
  ssid_guest?: string
  wifi_password?: string
  nap_box?: string
  fiber_port?: string
  // Authorizations
  auth_data_sharing?: boolean
  auth_promotions?: boolean
  auth_invoice?: boolean
  auth_rights_letter?: boolean
  auth_contract?: boolean
  authorized_email?: string
  evidence_photo_urls?: string[]
}

export interface CreateServiceOrderPayload extends IspFields {
  appointment_id: string
  created_by_profile_id: string
  title: string
  description?: string
}

export interface UpdateServiceOrderPayload extends IspFields {
  title?: string
  description?: string
  work_performed?: string
  parts_used?: string
  labor_hours?: number
  total_cost?: number
  status?: 'draft' | 'in-progress' | 'completed' | 'signed'
  pdf_url?: string
  client_signature_url?: string
  technician_signature_url?: string
}

export interface CreateSignaturePayload {
  service_order_id: string
  signer_type: SignerType
  signature_data: string
  ip_address?: string
  user_agent?: string
}

export const fetchServiceOrders = async (filters?: {
  appointment_id?: string
  status?: string
  created_by_profile_id?: string
}): Promise<ServiceOrder[]> => {
  let query = supabase
    .from('service_orders')
    .select('*')

  if (filters?.appointment_id) {
    query = query.eq('appointment_id', filters.appointment_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.created_by_profile_id) {
    query = query.eq('created_by_profile_id', filters.created_by_profile_id)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const fetchServiceOrderById = async (id: string): Promise<ServiceOrder | null> => {
  const { data, error } = await supabase
    .from('service_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ?? null
}

const ISP_FIELD_KEYS: (keyof IspFields)[] = [
  'service_type', 'contract_type', 'installation_date',
  'client_address', 'client_email',
  'plan_name', 'plan_price', 'payment_day_start', 'payment_day_end',
  'cut_day', 'suspension_day', 'suspension_time',
  'payment_installation', 'payment_monthly', 'payment_insurance',
  'payment_other_concept', 'payment_total',
  'ip_address', 'replaced_equipment', 'onu_model', 'onu_serial', 'onu_mac',
  'signal_strength', 'cable_drop_meters', 'connectors_count',
  'ssid_main', 'ssid_guest', 'wifi_password', 'nap_box', 'fiber_port',
  'auth_data_sharing', 'auth_promotions', 'auth_invoice',
  'auth_rights_letter', 'auth_contract', 'authorized_email',
]

function pickIspFields(payload: IspFields): Partial<IspFields> {
  const result: Partial<IspFields> = {}
  for (const key of ISP_FIELD_KEYS) {
    if (payload[key] !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(result as any)[key] = payload[key]
    }
  }
  return result
}

export const createServiceOrder = async (payload: CreateServiceOrderPayload): Promise<ServiceOrder> => {
  const { data, error } = await supabase
    .from('service_orders')
    .insert([
      {
        appointment_id: payload.appointment_id,
        created_by_profile_id: payload.created_by_profile_id,
        title: payload.title,
        description: payload.description ?? null,
        ...pickIspFields(payload),
      },
    ])
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateServiceOrder = async (
  id: string,
  payload: UpdateServiceOrderPayload,
): Promise<ServiceOrder> => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateData: Record<string, any> = {
    updated_at: new Date().toISOString(),
    ...pickIspFields(payload),
  }

  if (payload.title !== undefined) updateData.title = payload.title
  if (payload.description !== undefined) updateData.description = payload.description
  if (payload.work_performed !== undefined) updateData.work_performed = payload.work_performed
  if (payload.parts_used !== undefined) updateData.parts_used = payload.parts_used
  if (payload.labor_hours !== undefined) updateData.labor_hours = payload.labor_hours
  if (payload.total_cost !== undefined) updateData.total_cost = payload.total_cost
  if (payload.pdf_url !== undefined) updateData.pdf_url = payload.pdf_url
  if (payload.client_signature_url !== undefined) updateData.client_signature_url = payload.client_signature_url
  if (payload.technician_signature_url !== undefined) updateData.technician_signature_url = payload.technician_signature_url
  if (payload.status !== undefined) {
    updateData.status = payload.status
    if (payload.status === 'completed' || payload.status === 'signed') {
      updateData.completed_at = new Date().toISOString()
    }
  }

  const { data, error } = await supabase
    .from('service_orders')
    .update(updateData)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const deleteServiceOrder = async (id: string): Promise<void> => {
  const { error } = await supabase
    .from('service_orders')
    .delete()
    .eq('id', id)

  if (error) {
    throw error
  }
}

export const createServiceOrderSignature = async (payload: CreateSignaturePayload): Promise<ServiceOrderSignature> => {
  const { data, error } = await supabase
    .from('service_order_signatures')
    .insert([
      {
        service_order_id: payload.service_order_id,
        signer_type: payload.signer_type,
        signature_data: payload.signature_data,
        ip_address: payload.ip_address ?? null,
        user_agent: payload.user_agent ?? null,
      },
    ])
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const fetchServiceOrderSignatures = async (service_order_id: string): Promise<ServiceOrderSignature[]> => {
  const { data, error } = await supabase
    .from('service_order_signatures')
    .select('*')
    .eq('service_order_id', service_order_id)
    .order('signed_at', { ascending: false })

  if (error) {
    throw error
  }

  return data ?? []
}

export const uploadServiceOrderPDF = async (
  serviceOrderId: string,
  pdfBlob: Blob,
  fileName: string,
): Promise<string> => {
  const filePath = `service-orders/${serviceOrderId}/${fileName}`

  const { error: uploadError } = await supabase.storage
    .from('service-orders')
    .upload(filePath, pdfBlob, {
      contentType: 'application/pdf',
      upsert: true,
    })

  if (uploadError) {
    throw uploadError
  }

  const { data } = supabase.storage
    .from('service-orders')
    .getPublicUrl(filePath)

  return data.publicUrl
}

export const uploadSignatureImage = async (
  serviceOrderId: string,
  signatureData: string,
  signerType: SignerType,
): Promise<string> => {
  // Convert base64 to blob
  const base64Data = signatureData.replace(/^data:image\/png;base64,/, '')
  const binaryData = atob(base64Data)
  const bytes = new Uint8Array(binaryData.length)
  for (let i = 0; i < binaryData.length; i++) {
    bytes[i] = binaryData.charCodeAt(i)
  }
  const blob = new Blob([bytes], { type: 'image/png' })

  const fileName = `${signerType}-signature-${Date.now()}.png`
  const filePath = `service-orders/${serviceOrderId}/signatures/${fileName}`

  const { error: uploadError } = await supabase.storage
    .from('service-orders')
    .upload(filePath, blob, {
      contentType: 'image/png',
      upsert: true,
    })

  if (uploadError) {
    throw uploadError
  }

  const { data } = supabase.storage
    .from('service-orders')
    .getPublicUrl(filePath)

  return data.publicUrl
}

export const uploadServiceOrderEvidenceImages = async (
  serviceOrderId: string,
  files: File[],
): Promise<string[]> => {
  const uploadedUrls: string[] = []

  for (const file of files) {
    const safeName = file.name.replace(/[^\w.-]/g, '_')
    const fileName = `evidence-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`
    const filePath = `service-orders/${serviceOrderId}/evidence/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('service-orders')
      .upload(filePath, file, {
        contentType: file.type || 'image/jpeg',
        upsert: false,
      })

    if (uploadError) {
      throw uploadError
    }

    const { data } = supabase.storage
      .from('service-orders')
      .getPublicUrl(filePath)

    uploadedUrls.push(data.publicUrl)
  }

  return uploadedUrls
}
