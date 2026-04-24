import { useAuth } from './useAuth'

export const useCurrentUser = () => {
  const { profile, session, isLoading, refreshProfile } = useAuth()

  return {
    session,
    profile,
    isLoading,
    refreshProfile,
  }
}
