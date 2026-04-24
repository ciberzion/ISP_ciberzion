import { Link, useLocation } from 'react-router-dom'
import type { Profile } from '../../types'
import { canAccessUserManagement } from '../../lib/permissions'

const navItems = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/equipment', label: 'Equipment' },
  { to: '/products', label: 'Products' },
  { to: '/movements', label: 'Movements' },
  { to: '/scan', label: 'Scan' },
  { to: '/technicians', label: 'Technicians' },
  { to: '/agenda', label: 'Agenda' },
  { to: '/service-orders', label: 'Service Orders' },
  { to: '/reports', label: 'Reports' },
] as const

export const Sidebar = ({ profile }: { profile: Profile | null }) => {
  const { pathname } = useLocation()

  return (
    <aside className="w-64 border-r border-slate-800 bg-slate-900 p-4">
      <h1 className="mb-1 text-lg font-semibold text-slate-100">ISP Ops</h1>
      <p className="mb-6 text-xs uppercase tracking-wide text-slate-400">
        {profile?.role ?? 'guest'}
      </p>

      <nav className="space-y-2">
        {navItems.map((item) => {
          const isActive = pathname === item.to
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`block rounded px-3 py-2 text-sm ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          )
        })}

        {profile && canAccessUserManagement(profile.role) ? (
          <Link
            to="/users"
            className={`block rounded px-3 py-2 text-sm ${
              pathname === '/users'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            User Management
          </Link>
        ) : null}
      </nav>
    </aside>
  )
}
