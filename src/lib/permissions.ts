import type { Role } from '../types'

export const canAccessUserManagement = (role: Role): boolean =>
  role === 'superuser' || role === 'admin'

export const canCreateAdmin = (role: Role): boolean => role === 'superuser'

export const canCreateSupervisor = (role: Role): boolean =>
  role === 'superuser' || role === 'admin'

export const canAssignRole = (
  actorRole: Role,
  targetRole: Role,
): boolean => {
  if (targetRole === 'superuser') {
    return actorRole === 'superuser'
  }

  if (targetRole === 'admin') {
    return actorRole === 'superuser'
  }

  if (targetRole === 'supervisor') {
    return actorRole === 'superuser' || actorRole === 'admin'
  }

  return actorRole === 'superuser' || actorRole === 'admin'
}

export const canUpdateTargetProfile = (
  actorRole: Role,
  targetRole: Role,
  actorOfficeId: string | null,
  targetOfficeId: string | null,
): boolean => {
  if (actorRole === 'superuser') {
    return true
  }

  if (actorRole === 'admin') {
    if (targetRole === 'superuser' || targetRole === 'admin') {
      return false
    }
    return actorOfficeId === targetOfficeId
  }

  return false
}
