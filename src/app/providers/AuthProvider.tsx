import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { getCurrentProfile } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import type { Profile } from '../../types'
import { AuthContext, type AuthContextValue } from './auth-context'

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const refreshProfile = async () => {
    const next = await getCurrentProfile()
    setProfile(next)
  }

  useEffect(() => {
    let mounted = true

    const load = async () => {
      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession()

      if (!mounted) {
        return
      }

      setSession(currentSession)
      if (currentSession) {
        await refreshProfile()
      } else {
        setProfile(null)
      }

      setIsLoading(false)
    }

    load()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, currentSession) => {
      if (event === 'PASSWORD_RECOVERY' && typeof window !== 'undefined') {
        if (window.location.pathname !== '/reset-password') {
          window.location.replace('/reset-password')
        }
      }
      setSession(currentSession)
      if (!currentSession) {
        setProfile(null)
      } else {
        void refreshProfile()
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      isLoading,
      refreshProfile,
    }),
    [isLoading, profile, session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
