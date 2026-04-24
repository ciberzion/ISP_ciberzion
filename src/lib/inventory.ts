import { supabase } from './supabase'
import type {
  Equipment,
  EquipmentMovement,
  EquipmentStatus,
  Product,
  TechnicianAssignment,
  EquipmentBlock,
  JustificationRequest,
  JustificationRequestStatus,
} from '../types'

// Products
export const fetchProducts = async (): Promise<Product[]> => {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .order('name', { ascending: true })

  if (error) {
    throw error
  }

  return data ?? []
}

export const createProduct = async (payload: {
  name: string
  description?: string
  sku: string
}): Promise<Product> => {
  const { data, error } = await supabase
    .from('products')
    .insert({
      name: payload.name,
      description: payload.description,
      sku: payload.sku,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

// Equipment
export const fetchEquipment = async (filters?: {
  office_id?: string | null
  status?: EquipmentStatus
  product_id?: string
}): Promise<(Equipment & { product?: Product; assigned_to?: { id: string; full_name: string } })[]> => {
  let query = supabase
    .from('equipment')
    .select('*, product:product_id(id,name,sku), assigned_to:assigned_to_profile_id(id,full_name)')
    .eq('is_active', true)

  if (filters?.office_id) {
    query = query.eq('office_id', filters.office_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  if (filters?.product_id) {
    query = query.eq('product_id', filters.product_id)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return (data as (Equipment & { product?: Product; assigned_to?: { id: string; full_name: string } })[]) ?? []
}

export const createEquipment = async (payload: {
  product_id: string
  office_id?: string | null
  barcode?: string
  serial_number?: string
  status?: EquipmentStatus
}): Promise<Equipment> => {
  const { data, error } = await supabase
    .from('equipment')
    .insert({
      product_id: payload.product_id,
      office_id: payload.office_id ?? null,
      barcode: payload.barcode,
      serial_number: payload.serial_number,
      status: payload.status ?? 'in-stock',
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateEquipmentStatus = async (
  equipmentId: string,
  fromStatus: EquipmentStatus,
  toStatus: EquipmentStatus,
  updateData: {
    assigned_to_profile_id?: string | null
    assigned_at?: string | null
    notes?: string
  },
): Promise<{ equipment: Equipment; movement: EquipmentMovement }> => {
  // Get current user
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    throw new Error('Not authenticated')
  }

  // Get current profile to extract office_id
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .single()

  if (profileError || !profile) {
    throw new Error('Profile not found')
  }

  // Update equipment status
  const { data: equipmentData, error: equipmentError } = await supabase
    .from('equipment')
    .update({
      status: toStatus,
      assigned_to_profile_id: updateData.assigned_to_profile_id ?? null,
      assigned_at: updateData.assigned_at ?? null,
    })
    .eq('id', equipmentId)
    .select()
    .single()

  if (equipmentError) {
    throw equipmentError
  }

  // Log the movement
  const { data: movementData, error: movementError } = await supabase
    .from('equipment_movements')
    .insert({
      equipment_id: equipmentId,
      from_status: fromStatus,
      to_status: toStatus,
      to_profile_id: updateData.assigned_to_profile_id ?? null,
      notes: updateData.notes,
      moved_by_profile_id: user.id,
    })
    .select()
    .single()

  if (movementError) {
    throw movementError
  }

  return {
    equipment: equipmentData,
    movement: movementData,
  }
}

// Equipment Movements
export const fetchEquipmentMovements = async (
  equipmentId: string,
): Promise<EquipmentMovement[]> => {
  const { data, error } = await supabase
    .from('equipment_movements')
    .select('*')
    .eq('equipment_id', equipmentId)
    .order('moved_at', { ascending: false })

  if (error) {
    throw error
  }

  return data ?? []
}

// Phase 3 - Technician Control functions

// Technician Assignments
export const fetchTechnicianAssignments = async (filters?: {
  technician_profile_id?: string
  equipment_id?: string
  is_active?: boolean
}): Promise<TechnicianAssignment[]> => {
  let query = supabase
    .from('technician_assignments')
    .select('*')

  if (filters?.technician_profile_id) {
    query = query.eq('technician_profile_id', filters.technician_profile_id)
  }

  if (filters?.equipment_id) {
    query = query.eq('equipment_id', filters.equipment_id)
  }

  if (filters?.is_active !== undefined) {
    query = query.eq('is_active', filters.is_active)
  }

  query = query.order('assigned_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const createTechnicianAssignment = async (payload: {
  technician_profile_id: string
  equipment_id: string
  notes?: string
}): Promise<TechnicianAssignment> => {
  const { data, error } = await supabase
    .from('technician_assignments')
    .insert({
      technician_profile_id: payload.technician_profile_id,
      equipment_id: payload.equipment_id,
      notes: payload.notes,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateTechnicianAssignment = async (
  id: string,
  updates: {
    is_active?: boolean
    notes?: string
  },
): Promise<TechnicianAssignment> => {
  const { data, error } = await supabase
    .from('technician_assignments')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

// Equipment Blocks
export const fetchEquipmentBlocks = async (filters?: {
  equipment_id?: string
  blocked_profile_id?: string
  is_active?: boolean
}): Promise<EquipmentBlock[]> => {
  let query = supabase
    .from('equipment_blocks')
    .select('*')

  if (filters?.equipment_id) {
    query = query.eq('equipment_id', filters.equipment_id)
  }

  if (filters?.blocked_profile_id) {
    query = query.eq('blocked_profile_id', filters.blocked_profile_id)
  }

  if (filters?.is_active !== undefined) {
    query = query.eq('is_active', filters.is_active)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const createEquipmentBlock = async (payload: {
  equipment_id: string
  blocked_profile_id?: string | null
  reason: string
  expires_at?: string | null
}): Promise<EquipmentBlock> => {
  const { data, error } = await supabase
    .from('equipment_blocks')
    .insert({
      equipment_id: payload.equipment_id,
      blocked_profile_id: payload.blocked_profile_id ?? null,
      reason: payload.reason,
      expires_at: payload.expires_at ?? null,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateEquipmentBlock = async (
  id: string,
  updates: {
    is_active?: boolean
    reason?: string
    expires_at?: string | null
  },
): Promise<EquipmentBlock> => {
  const { data, error } = await supabase
    .from('equipment_blocks')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

// Justification Requests
export const fetchJustificationRequests = async (filters?: {
  equipment_id?: string
  requested_by_profile_id?: string
  requested_to_profile_id?: string
  status?: JustificationRequestStatus
}): Promise<JustificationRequest[]> => {
  let query = supabase
    .from('justification_requests')
    .select('*')

  if (filters?.equipment_id) {
    query = query.eq('equipment_id', filters.equipment_id)
  }

  if (filters?.requested_by_profile_id) {
    query = query.eq('requested_by_profile_id', filters.requested_by_profile_id)
  }

  if (filters?.requested_to_profile_id) {
    query = query.eq('requested_to_profile_id', filters.requested_to_profile_id)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const createJustificationRequest = async (payload: {
  equipment_id: string
  requested_to_profile_id: string
  reason: string
  justification?: string
}): Promise<JustificationRequest> => {
  const { data, error } = await supabase
    .from('justification_requests')
    .insert({
      equipment_id: payload.equipment_id,
      requested_to_profile_id: payload.requested_to_profile_id,
      reason: payload.reason,
      justification: payload.justification,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export const updateJustificationRequest = async (
  id: string,
  updates: {
    status?: JustificationRequestStatus
    justification?: string
    review_notes?: string
  },
): Promise<JustificationRequest> => {
  const updateData: {
    status?: JustificationRequestStatus
    justification?: string
    review_notes?: string
    reviewed_by_profile_id?: string
    reviewed_at?: string
  } = { ...updates }

  // Set reviewed_at and reviewed_by when status changes
  if (updates.status && updates.status !== 'pending') {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      throw new Error('Not authenticated')
    }

    updateData.reviewed_by_profile_id = user.id
    updateData.reviewed_at = new Date().toISOString()
  }

  const { data, error } = await supabase
    .from('justification_requests')
    .update(updateData)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

// Check if technician can access equipment (combines assignments and blocks)
export const checkTechnicianEquipmentAccess = async (
  technicianProfileId: string,
  equipmentId: string,
): Promise<{
  canAccess: boolean
  isAssigned: boolean
  isBlocked: boolean
  blockReason?: string
}> => {
  // Check if technician is assigned to this equipment
  const { data: assignments, error: assignmentError } = await supabase
    .from('technician_assignments')
    .select('id')
    .eq('technician_profile_id', technicianProfileId)
    .eq('equipment_id', equipmentId)
    .eq('is_active', true)
    .limit(1)

  if (assignmentError) {
    throw assignmentError
  }

  const isAssigned = assignments && assignments.length > 0

  // Check if technician is blocked from this equipment
  const { data: blocks, error: blockError } = await supabase
    .from('equipment_blocks')
    .select('reason')
    .eq('equipment_id', equipmentId)
    .or(`blocked_profile_id.eq.${technicianProfileId},blocked_profile_id.is.null`)
    .eq('is_active', true)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .limit(1)

  if (blockError) {
    throw blockError
  }

  const isBlocked = blocks && blocks.length > 0
  const blockReason = blocks?.[0]?.reason

  // Technician can access if assigned and not blocked
  const canAccess = isAssigned && !isBlocked

  return {
    canAccess,
    isAssigned,
    isBlocked,
    blockReason,
  }
}
