export const ALL_ROLES = [
  'superuser',
  'admin',
  'supervisor',
  'technician',
  'user',
] as const

export type Role = (typeof ALL_ROLES)[number]
export type PublicRegisterRole = Extract<Role, 'technician' | 'user'>

export interface Profile {
  id: string
  full_name: string
  email: string
  role: Role
  office_id: string | null
  is_active: boolean
  created_at: string
}

export const PUBLIC_REGISTER_ROLES: PublicRegisterRole[] = [
  'user',
  'technician',
]

export const ROLE_CAPABILITIES: Record<Role, string[]> = {
  superuser: [
    'full-system-access',
    'create-admin',
    'assign-roles',
    'cross-office-visibility',
  ],
  admin: ['office-admin', 'create-supervisor', 'assign-office-users'],
  supervisor: ['operational-oversight', 'manage-technician-workflow'],
  technician: ['self-service-orders', 'own-appointments'],
  user: ['basic-self-service'],
}

// Phase 2 - Inventory Core types
export type EquipmentStatus = 'in-stock' | 'assigned' | 'maintenance' | 'archived'

export interface Product {
  id: string
  name: string
  description: string | null
  sku: string
  is_active: boolean
  created_by: string
  created_at: string
  updated_at: string
}

export interface Equipment {
  id: string
  product_id: string
  office_id: string | null
  barcode: string | null
  serial_number: string | null
  status: EquipmentStatus
  assigned_to_profile_id: string | null
  assigned_at: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface EquipmentMovement {
  id: string
  equipment_id: string
  from_status: EquipmentStatus
  to_status: EquipmentStatus
  from_profile_id: string | null
  to_profile_id: string | null
  notes: string | null
  moved_by_profile_id: string
  moved_at: string
}

// Phase 3 - Technician Control types
export interface TechnicianAssignment {
  id: string
  technician_profile_id: string
  equipment_id: string
  assigned_by_profile_id: string
  assigned_at: string
  is_active: boolean
  notes: string | null
}

export interface EquipmentBlock {
  id: string
  equipment_id: string
  blocked_profile_id: string | null
  blocked_by_profile_id: string
  reason: string
  is_active: boolean
  created_at: string
  expires_at: string | null
}

export type JustificationRequestStatus = 'pending' | 'approved' | 'denied'

export interface JustificationRequest {
  id: string
  equipment_id: string
  requested_by_profile_id: string
  requested_to_profile_id: string
  reason: string
  justification: string | null
  status: JustificationRequestStatus
  reviewed_by_profile_id: string | null
  reviewed_at: string | null
  review_notes: string | null
  created_at: string
  updated_at: string
}
