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
export type EquipmentStatus =
  | 'new'                  // Nuevo: brand new, never activated
  | 'in-stock'             // En bodega: available at office/warehouse
  | 'assigned-technician'  // Asignado técnico: in technician hands for deployment
  | 'assigned-client'      // Asignado cliente: installed at client (comodato)
  | 'returned'             // Devuelto: just came back from client, pending inspection
  | 'used'                 // Usado: functional, previously deployed, back in stock
  | 'maintenance'          // Mantenimiento: undergoing repair
  | 'used-maintenance'     // Usado en mantenimiento: deployed for active repair work
  | 'defective'            // Inservible: non-functional, pending disposal
  | 'archived'             // Archivado: permanently retired

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  'new': 'Nuevo',
  'in-stock': 'En bodega',
  'assigned-technician': 'Asignado a técnico',
  'assigned-client': 'Asignado a cliente',
  'returned': 'Devuelto',
  'used': 'Usado',
  'maintenance': 'Mantenimiento',
  'used-maintenance': 'Usado en mantenimiento',
  'defective': 'Inservible',
  'archived': 'Archivado',
}

export const EQUIPMENT_STATUS_COLORS: Record<EquipmentStatus, string> = {
  'new': 'bg-blue-600',
  'in-stock': 'bg-emerald-600',
  'assigned-technician': 'bg-yellow-600',
  'assigned-client': 'bg-purple-600',
  'returned': 'bg-orange-600',
  'used': 'bg-teal-600',
  'maintenance': 'bg-amber-600',
  'used-maintenance': 'bg-amber-700',
  'defective': 'bg-red-700',
  'archived': 'bg-slate-600',
}

// Statuses that satisfy the technician blocking rule (JD requirement)
export const BLOCKING_EXEMPT_STATUSES: EquipmentStatus[] = [
  'assigned-client',
  'used-maintenance',
]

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
  client_id: string | null  // Phase 7: comodato client link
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

export interface StockThreshold {
  id: string
  office_id: string
  product_id: string
  min_quantity: number
  created_by_profile_id: string
  created_at: string
  updated_at: string
}

export interface LowStockAlert {
  office_id: string
  office_name: string
  office_code: string
  product_id: string
  product_name: string
  sku: string
  min_quantity: number
  available_quantity: number
  shortage: number
  is_below_threshold: boolean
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

// Phase 4 - Agenda types
export type AppointmentStatus = 'scheduled' | 'in-progress' | 'completed' | 'cancelled'

export interface Appointment {
  id: string
  title: string
  description: string | null
  office_id: string
  technician_profile_id: string
  equipment_id: string | null
  client_name: string
  client_phone: string | null
  client_email: string | null
  scheduled_at: string
  duration_minutes: number
  scheduled_by: string | null
  service_type: string | null
  is_open_schedule: boolean
  community: string | null
  google_maps_url: string | null
  equipment_insurance: 'si' | 'no' | 'servicio_comodato' | null
  last_equipment_replacement_date: string | null
  current_plan: string | null
  current_ip: string | null
  total_charge: number | null
  status: AppointmentStatus
  notes: string | null
  created_by_profile_id: string
  created_at: string
  updated_at: string
}

export interface AppointmentReschedule {
  id: string
  appointment_id: string
  previous_scheduled_at: string
  previous_technician_profile_id: string
  new_scheduled_at: string
  new_technician_profile_id: string
  reason: string
  rescheduled_by_profile_id: string
  rescheduled_at: string
}

// Phase 7 - Clients
export interface Client {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  address: string | null
  office_id: string | null
  plan_name: string | null
  plan_price: number | null
  payment_day_start: number | null
  payment_day_end: number | null
  cut_day: number | null
  is_active: boolean
  notes: string | null
  created_by_profile_id: string
  created_at: string
  updated_at: string
}

// Phase 5 - Service Orders types
export type ServiceOrderStatus = 'draft' | 'in-progress' | 'completed' | 'signed'

export type ServiceType =
  | 'instalacion_fibra'
  | 'instalacion_antena'
  | 'soporte_fibra'
  | 'soporte_antena'
  | 'retiro'
  | 'cambio_equipo'
  | 'otro'

export type ContractType = 'comodato' | 'venta' | 'otro'

export interface ServiceOrder {
  id: string
  appointment_id: string
  title: string
  description: string | null
  work_performed: string | null
  parts_used: string | null
  labor_hours: number | null
  total_cost: number | null
  client_signature_url: string | null
  technician_signature_url: string | null
  pdf_url: string | null
  evidence_photo_urls: string[] | null
  status: ServiceOrderStatus
  created_by_profile_id: string
  completed_at: string | null
  created_at: string
  updated_at: string

  // ISP-specific fields (migration 008)
  folio: string | null
  service_type: ServiceType | null
  contract_type: ContractType | null
  installation_date: string | null

  // Client supplement
  client_address: string | null
  client_email: string | null

  // Commercial / plan
  plan_name: string | null
  plan_price: number | null
  payment_day_start: number | null
  payment_day_end: number | null
  cut_day: number | null
  suspension_day: number | null
  suspension_time: string | null

  // Payment breakdown
  payment_installation: number
  payment_monthly: number
  payment_insurance: number
  payment_other_concept: string | null
  payment_total: number

  // Technical / network
  ip_address: string | null
  replaced_equipment: string | null
  onu_model: string | null
  onu_serial: string | null
  onu_mac: string | null
  signal_strength: number | null
  cable_drop_meters: number | null
  connectors_count: number | null
  ssid_main: string | null
  ssid_guest: string | null
  wifi_password: string | null
  nap_box: string | null
  fiber_port: string | null

  // Authorization flags
  auth_data_sharing: boolean
  auth_promotions: boolean
  auth_invoice: boolean
  auth_rights_letter: boolean
  auth_contract: boolean
  authorized_email: string | null

  // Phase 7: client entity link
  client_id: string | null
}

export type SignerType = 'client' | 'technician'

export interface ServiceOrderSignature {
  id: string
  service_order_id: string
  signer_type: SignerType
  signature_data: string
  signed_by_profile_id: string | null
  signed_at: string
  ip_address: string | null
  user_agent: string | null
}

// Phase 6 - Reports types
export interface ReportFilters {
  office_id?: string
  technician_id?: string
  status?: string
  start_date?: string
  end_date?: string
  product_id?: string
}
export interface EquipmentStatusReport {
  id: string
  barcode: string | null
  serial_number: string | null
  product_name: string
  sku: string
  status: EquipmentStatus
  assigned_to_profile_id: string | null
  assigned_to_name: string | null
  assigned_at: string | null
  office_name: string | null
  office_code: string | null
  created_at: string
  updated_at: string
}

export interface AppointmentSummaryReport {
  id: string
  title: string
  client_name: string
  client_phone: string | null
  client_email: string | null
  scheduled_at: string
  duration_minutes: number
  status: AppointmentStatus
  technician_name: string
  technician_role: Role
  office_name: string
  office_code: string
  created_by_profile_id: string
  created_by_name: string
  created_at: string
  updated_at: string
}

export interface ServiceOrderSummaryReport {
  id: string
  title: string
  work_performed: string | null
  parts_used: string | null
  labor_hours: number | null
  total_cost: number | null
  status: ServiceOrderStatus
  completed_at: string | null
  appointment_title: string
  client_name: string
  appointment_date: string
  technician_name: string
  office_name: string
  office_code: string
  created_by_name: string
  created_at: string
  updated_at: string
}

export interface EquipmentMovementReport {
  id: string
  equipment_id: string
  barcode: string | null
  serial_number: string | null
  product_name: string
  sku: string
  from_status: EquipmentStatus
  to_status: EquipmentStatus
  from_profile_id: string | null
  from_profile_name: string | null
  to_profile_id: string | null
  to_profile_name: string | null
  notes: string | null
  moved_by_profile_id: string
  moved_by_name: string
  office_name: string | null
  office_code: string | null
  moved_at: string
}

export interface TechnicianWorkloadReport {
  technician_id: string
  technician_name: string
  email: string
  role: Role
  office_name: string | null
  office_code: string | null
  total_appointments: number
  completed_appointments: number
  scheduled_appointments: number
  in_progress_appointments: number
  total_service_orders: number
  completed_service_orders: number
  total_labor_hours: number | null
  total_revenue: number | null
}
