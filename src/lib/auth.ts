import { supabase } from './supabase'
import { type Profile, type PublicRegisterRole } from '../types'

export interface RegisterPayload {
  fullName: string
  email: string
  password: string
  role: PublicRegisterRole
}

export const signInWithPassword = async (email: string, password: string) => {
  const { error } = await supabase.auth.signInWithPassword({ email, password })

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

export const registerPublicUser = async (payload: RegisterPayload) => {
  const { error } = await supabase.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: {
      data: {
        full_name: payload.fullName,
        role: payload.role,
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

export const createPrivilegedAccount = async (
  actorRole: Profile['role'],
  payload: {
    fullName: string
    email: string
    role: 'admin' | 'supervisor'
    officeId?: string
  },
) => {
  if (payload.role === 'admin' && actorRole !== 'superuser') {
    throw new Error('Only superuser can create admin accounts')
  }

  if (
    payload.role === 'supervisor' &&
    actorRole !== 'superuser' &&
    actorRole !== 'admin'
  ) {
    throw new Error('Only admin or superuser can create supervisor accounts')
  }

  return {
    message:
      'Privileged account creation requires a backend service or Supabase service role key. Create auth users manually in Supabase, then assign profiles here.',
    payload,
  }
}
