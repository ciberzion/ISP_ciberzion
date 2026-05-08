import { Link, useLocation } from 'react-router-dom'
import type { Profile } from '../../types'
import {
  canAccessEquipment,
  canAccessDashboard,
  canAccessAgenda,
  canAccessMovements,
  canAccessReports,
  canAccessServiceOrders,
  canAccessTechnicianControl,
  canAccessProducts,
  canAccessOffices,
  canAccessUserManagement,
  canManageStockThresholds,
} from '../../lib/permissions'
import { signOut } from '../../lib/auth'

const navItems = [
  { to: '/dashboard', label: 'Panel' },
  { to: '/stock-thresholds', label: 'Mínimos y alertas' },
  { to: '/offices', label: 'Oficinas' },
  { to: '/equipment', label: 'Equipos' },
  { to: '/products', label: 'Productos' },
  { to: '/movements', label: 'Movimientos' },
  { to: '/scan', label: 'Escaneo' },
  { to: '/technicians', label: 'Técnicos' },
  { to: '/agenda', label: 'Agenda' },
  { to: '/service-orders', label: 'Órdenes de servicio' },
  { to: '/reports', label: 'Reportes' },
] as const

export const Sidebar = ({
  profile,
  loginEmail,
  isOpen,
  onClose,
}: {
  profile: Profile | null
  /** Auth login email (session); shown next to role, e.g. ADMIN-user@corp.com */
  loginEmail?: string | null
  isOpen: boolean
  onClose: () => void
}) => {
  const { pathname } = useLocation()
  const role = profile?.role
  const badgeEmail = (loginEmail?.trim() || profile?.email?.trim()) ?? ''

  const visibleNavItems = navItems.filter((item) => {
    if (item.to === '/dashboard') return role ? canAccessDashboard(role) : false
    if (item.to === '/products') return role ? canAccessProducts(role) : false
    if (item.to === '/stock-thresholds') return role ? canManageStockThresholds(role) : false
    if (item.to === '/offices') return role ? canAccessOffices(role) : false
    if (item.to === '/equipment') return role ? canAccessEquipment(role) : false
    if (item.to === '/movements') return role ? canAccessMovements(role) : false
    if (item.to === '/technicians') return role ? canAccessTechnicianControl(role) : false
    if (item.to === '/scan') return role ? ['superuser', 'admin', 'supervisor'].includes(role) : false
    if (item.to === '/agenda') return role ? canAccessAgenda(role) : false
    if (item.to === '/service-orders') return role ? canAccessServiceOrders(role) : false
    if (item.to === '/reports') return role ? canAccessReports(role) : false
    return false
  })

  return (
    <>
      <button
        type="button"
        aria-label="Cerrar menú"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/50 transition-opacity lg:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-800 bg-slate-900 p-4 transition-transform lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-lg font-semibold text-slate-100">ISP Ops</h1>
        </div>
        <p className="mb-6 break-all text-xs text-slate-400">
          {profile?.role ? (
            <>
              <span className="font-semibold uppercase tracking-wide">{profile.role}</span>
              {badgeEmail ? (
                <>
                  <span>-</span>
                  <span className="normal-case">{badgeEmail}</span>
                </>
              ) : null}
            </>
          ) : (
            <span className="uppercase tracking-wide">invitado</span>
          )}
        </p>

        <nav className="space-y-2 pb-16">
          {visibleNavItems.map((item) => {
            const isActive = pathname === item.to
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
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
              onClick={onClose}
              className={`block rounded px-3 py-2 text-sm ${
                pathname === '/users'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              Gestión de usuarios
            </Link>
          ) : null}
        </nav>

        <div className="absolute bottom-4 right-4">
          <button
            type="button"
            onClick={() => {
              onClose()
              void signOut()
            }}
            className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
    </>
  )
}
