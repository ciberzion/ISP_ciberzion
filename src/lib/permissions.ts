import type { Role } from '../types'

const isSuperuser = (role: Role): boolean => role === 'superuser'
const isAdmin = (role: Role): boolean => role === 'admin'
const isSupervisor = (role: Role): boolean => role === 'supervisor'

export const canAccessUserManagement = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canCreateAdmin = (role: Role): boolean => isSuperuser(role)

export const canCreateSupervisor = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canCreateTechnician = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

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

  if (targetRole === 'supervisor') return isSuperuser(actorRole) || isAdmin(actorRole)
  return isSuperuser(actorRole) || isAdmin(actorRole)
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

  if (isAdmin(actorRole)) {
    if (targetRole === 'superuser' || targetRole === 'admin') return false
    return actorOfficeId !== null && actorOfficeId === targetOfficeId
  }

  return false
}

// Offices
export const canAccessOffices = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role)

export const canCreateOffice = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canDeleteOffice = (role: Role): boolean =>
  isSuperuser(role)

// Products
export const canAccessProducts = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role)

export const canCreateProduct = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canDeleteProduct = (role: Role): boolean =>
  isSuperuser(role)

export const canManageStockThresholds = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

// Inventory modules
export const canAccessEquipment = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role) || role === 'technician'

export const canAccessMovements = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role)

export const canAccessTechnicianControl = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role) || role === 'technician'

export const canManageTechnicianControl = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

// Phase 4 - Agenda permissions
export const canAccessAgenda = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role) || role === 'technician' || role === 'user'

export const canCreateAppointment = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canManageAppointments = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canRescheduleAppointment = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canDeleteAppointment = (role: Role): boolean =>
  isSuperuser(role)

// Phase 5 - Service Orders permissions
export const canAccessServiceOrders = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role) || role === 'technician'

export const canCreateServiceOrder = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role) || role === 'technician'

export const canManageServiceOrders = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canDeleteServiceOrders = (role: Role): boolean =>
  isSuperuser(role)

export const canSignServiceOrder = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || role === 'technician'

// Phase 6 - Reports permissions
export const canAccessReports = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role)

export const canExportReports = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role)

export const canAccessDashboard = (role: Role): boolean =>
  isSuperuser(role) || isAdmin(role) || isSupervisor(role)
