import type { Role } from '../types'

const isSuperuser = (role: Role): boolean => role === 'superuser'

export const canAccessUserManagement = (role: Role): boolean =>
  isSuperuser(role)

export const canCreateAdmin = (role: Role): boolean => isSuperuser(role)

export const canCreateSupervisor = (role: Role): boolean =>
  isSuperuser(role)

export const canCreateTechnician = (role: Role): boolean =>
  isSuperuser(role)

export const canAssignRole = (
  actorRole: Role,
  targetRole: Role,
): boolean => {
  if (targetRole === 'superuser') {
    return isSuperuser(actorRole)
  }

  if (targetRole === 'admin') {
    return isSuperuser(actorRole)
  }

  if (targetRole === 'supervisor') return isSuperuser(actorRole)
  return isSuperuser(actorRole)
}

export const canUpdateTargetProfile = (
  actorRole: Role,
  targetRole: Role,
  actorOfficeId: string | null,
  targetOfficeId: string | null,
): boolean => {
  if (isSuperuser(actorRole)) {
    return true
  }

  void actorOfficeId
  void targetOfficeId
  void targetRole
  return false
}

// Offices
export const canAccessOffices = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor' || role === 'admin'

export const canCreateOffice = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor'

export const canDeleteOffice = (role: Role): boolean =>
  isSuperuser(role)

// Products
export const canAccessProducts = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor' || role === 'admin'

export const canCreateProduct = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor'

export const canDeleteProduct = (role: Role): boolean =>
  isSuperuser(role)

export const canManageStockThresholds = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor'

// Inventory modules
export const canAccessEquipment = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician'

export const canAccessMovements = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canAccessTechnicianControl = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician'

export const canManageTechnicianControl = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

// Phase 4 - Agenda permissions
export const canAccessAgenda = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician' || role === 'user'

export const canCreateAppointment = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canManageAppointments = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canRescheduleAppointment = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canDeleteAppointment = (role: Role): boolean =>
  isSuperuser(role) || role === 'supervisor'

// Phase 5 - Service Orders permissions
export const canAccessServiceOrders = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician'

export const canCreateServiceOrder = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician'

export const canManageServiceOrders = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canSignServiceOrder = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor' || role === 'technician'

// Phase 6 - Reports permissions
export const canAccessReports = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canExportReports = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'

export const canAccessDashboard = (role: Role): boolean =>
  isSuperuser(role) || role === 'admin' || role === 'supervisor'
