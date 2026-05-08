import { createClient } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { type Profile, type PublicRegisterRole } from '../types'

export interface RegisterPayload {
  fullName: string
  email: string
  password: string
  role: PublicRegisterRole
  officeId?: string
}

export const signInWithPassword = async (email: string, password: string) => {
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    throw error
  }
}

export const requestPasswordReset = async (email: string) => {
  const configuredRedirect = import.meta.env.VITE_PASSWORD_RESET_REDIRECT_URL as string | undefined
  const productionRedirect = import.meta.env.VITE_PASSWORD_RESET_REDIRECT_URL ?? ''
  const redirectTo = configuredRedirect?.trim() ? configuredRedirect.trim() : productionRedirect

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo,
  })

  if (error) {
    throw error
  }
}

export const updateMyPassword = async (password: string) => {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    throw error
  }
}

export const signOut = async () => {
  const { error } = await supabase.auth.signOut()
  if (error) {
    throw error
  }
}

const resolveAuthEmailRedirectUrl = (): string | undefined => {
  const fromEnv = (import.meta.env.VITE_AUTH_EMAIL_REDIRECT_URL as string | undefined)?.trim()
  if (fromEnv) return fromEnv
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/`
  }
  return undefined
}

export const registerPublicUser = async (payload: RegisterPayload) => {
  const emailRedirectTo = resolveAuthEmailRedirectUrl()
  const { error } = await supabase.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: {
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
      data: {
        full_name: payload.fullName,
        role: payload.role,
        office_id: payload.officeId ?? null,
      },
    },
  })

  if (error) {
    throw error
  }

  // Profile will be auto-created by database trigger on auth.users insert
  // See: supabase/migrations/002_phase1_auto_profile_trigger.sql
}

export const getCurrentProfile = async (retries = 3): Promise<Profile | null> => {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return null
  }

  for (let attempt = 0; attempt < retries; attempt++) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    if (error) {
      throw error
    }

    if (data) {
      return data
    }

    // If profile not found yet and we have retries left, wait and retry
    // (trigger might not have executed immediately)
    if (attempt < retries - 1) {
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
  }

  return null
}


export const fetchProfiles = async (filters?: {
  role?: Profile['role']
  office_id?: string | null
}): Promise<Profile[]> => {
  let query = supabase
    .from('profiles')
    .select('*')

  if (filters?.role) {
    query = query.eq('role', filters.role)
  }

  if (filters?.office_id) {
    query = query.eq('office_id', filters.office_id)
  }

  query = query.order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    throw error
  }

  return data ?? []
}

export const updateProfileRole = async (
  actorRole: Profile['role'],
  targetProfileId: string,
  updates: {
    role?: Profile['role']
    officeId?: string | null
    is_active?: boolean
  },
) => {
  if (updates.role === 'superuser' && actorRole !== 'superuser') {
    throw new Error('Only superuser can assign superuser role')
  }

  if (updates.role === 'admin' && actorRole !== 'superuser') {
    throw new Error('Only superuser can assign admin role')
  }

  if (
    updates.role === 'supervisor' &&
    actorRole !== 'superuser' &&
    actorRole !== 'admin'
  ) {
    throw new Error('Only admin or superuser can assign supervisor role')
  }

  const { error } = await supabase.from('profiles').update({
    role: updates.role,
    office_id: updates.officeId ?? null,
    is_active: updates.is_active,
  })
  .eq('id', targetProfileId)

  if (error) {
    throw error
  }
}

export const updateManagedProfile = async (
  actorRole: Profile['role'],
  targetProfileId: string,
  updates: {
    fullName: string
    email: string
    role: Profile['role']
    officeId?: string | null
  },
) => {
  if (actorRole !== 'superuser') {
    throw new Error('Only superuser can update managed profiles')
  }

  const normalizedEmail = updates.email.trim().toLowerCase()
  const normalizedName = updates.fullName.trim()
  if (!normalizedName) throw new Error('Full name is required')
  if (!normalizedEmail) throw new Error('Email is required')

  const { data: targetProfile, error: readError } = await supabase
    .from('profiles')
    .select('email')
    .eq('id', targetProfileId)
    .single()

  if (readError) {
    throw readError
  }

  const currentEmail = String(targetProfile?.email ?? '').trim().toLowerCase()
  if (currentEmail !== normalizedEmail) {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
    const serviceRoleKey = import.meta.env.VITE_SUPABASE_SERVICE_KEY
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Email update requires VITE_SUPABASE_SERVICE_KEY')
    }
    const serviceClient = createClient(supabaseUrl, serviceRoleKey)
    const { error: authUpdateError } = await serviceClient.auth.admin.updateUserById(targetProfileId, {
      email: normalizedEmail,
      user_metadata: {
        full_name: normalizedName,
        role: updates.role,
        office_id: updates.officeId ?? null,
      },
    })
    if (authUpdateError) {
      throw authUpdateError
    }
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: normalizedName,
      email: normalizedEmail,
      role: updates.role,
      office_id: updates.officeId ?? null,
    })
    .eq('id', targetProfileId)

  if (error) {
    throw error
  }
}

export const createPrivilegedAccount = async (
  actorRole: Profile['role'],
  payload: {
    fullName: string
    email: string
    role: 'admin' | 'supervisor' | 'technician'
    officeId?: string
  },
) => {
  if (payload.role === 'admin' && actorRole !== 'superuser') {
    throw new Error('Only superuser can create admin accounts')
  }

  if (
    payload.role === 'technician' &&
    actorRole !== 'superuser' &&
    actorRole !== 'admin'
  ) {
    throw new Error('Only admin or superuser can create technician accounts')
  }

  if (
    payload.role === 'supervisor' &&
    actorRole !== 'superuser' &&
    actorRole !== 'admin'
  ) {
    throw new Error('Only admin or superuser can create supervisor accounts')
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const serviceRoleKey = import.meta.env.VITE_SUPABASE_SERVICE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      message:
        'Privileged account creation requires a backend service or Supabase service role key. Create auth users manually in Supabase, then assign profiles here.',
      payload,
    }
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey)
  const temporaryPassword = `Tmp-${Math.random().toString(36).slice(2)}${Math.floor(
    Math.random() * 1000,
  )}!`

  const { data, error } = await serviceClient.auth.admin.createUser({
    email: payload.email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: {
      full_name: payload.fullName,
      role: payload.role,
      office_id: payload.officeId ?? null,
    },
  })

  if (error) {
    throw error
  }

  return {
    message: `Privileged account created for ${payload.email}. Temporary password: ${temporaryPassword}`,
    payload,
    userId: data.user?.id,
  }
}

export const deleteUserAccountPermanently = async (
  actorRole: Profile['role'],
  actorProfileId: string,
  targetProfileId: string,
) => {
  if (actorRole !== 'superuser') {
    throw new Error('Only superuser can permanently delete accounts')
  }

  if (actorProfileId === targetProfileId) {
    throw new Error('You cannot delete your own account')
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const serviceRoleKey = import.meta.env.VITE_SUPABASE_SERVICE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Permanent deletion requires VITE_SUPABASE_SERVICE_KEY')
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey)

  // Delete the Auth user first. `profiles.id` references `auth.users(id)` with
  // ON DELETE CASCADE, so the profile row is removed automatically. Deleting the
  // profile row first only removes public data and leaves an orphaned auth.users.
  const { error: authDeleteError } = await serviceClient.auth.admin.deleteUser(targetProfileId)
  if (authDeleteError) {
    throw authDeleteError
  }
}
