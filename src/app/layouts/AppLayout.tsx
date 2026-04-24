import { Outlet } from 'react-router-dom'
import { signOut } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { Sidebar } from '../../components/layout/Sidebar'

export const AppLayout = () => {
  const { profile } = useCurrentUser()

  return (
    <div className="flex min-h-screen">
      <Sidebar profile={profile} />
      <main className="flex-1 bg-slate-950 p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-400">Signed in as</p>
            <p className="font-medium text-slate-100">{profile?.email ?? 'Unknown'}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700"
          >
            Sign out
          </button>
        </div>
        <Outlet />
      </main>
    </div>
  )
}
