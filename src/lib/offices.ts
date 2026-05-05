import { supabase } from './supabase'

export interface Office {
  id: string
  code: string
  name: string
  is_active: boolean
  created_at: string
}

export const fetchOffices = async (): Promise<Office[]> => {
  const { data, error } = await supabase
    .from('offices')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data as Office[]) ?? []
}

export const createOffice = async (payload: {
  code: string
  name: string
}): Promise<Office> => {
  const { data, error } = await supabase
    .from('offices')
    .insert({
      code: payload.code.trim().toUpperCase(),
      name: payload.name.trim(),
      is_active: true,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return data as Office
}

export const deleteOffice = async (officeId: string): Promise<void> => {
  const { error } = await supabase
    .from('offices')
    .delete()
    .eq('id', officeId)

  if (error) {
    const maybeCode = 'code' in error ? String(error.code ?? '') : ''
    const maybeDetails = 'details' in error ? String(error.details ?? '') : ''
    const isForeignKeyConflict =
      maybeCode === '23503' ||
      /foreign key/i.test(error.message) ||
      /is still referenced/i.test(maybeDetails)

    if (isForeignKeyConflict) {
      throw new Error(
        'No se puede eliminar la oficina porque tiene registros asociados (usuarios, equipos, citas u otros datos). Reasigna o elimina esos registros primero.',
      )
    }
    throw error
  }
}
