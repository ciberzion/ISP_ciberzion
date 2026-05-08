import { lazy } from 'react'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../layouts/AppLayout'
import { useCurrentUser } from '../../hooks/useCurrentUser'

// Lazy load page components
const LoginPage = lazy(() => import('../pages/Login').then(module => ({ default: module.LoginPage })))
const RegisterPage = lazy(() => import('../pages/Register').then(module => ({ default: module.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('../pages/ForgotPassword').then(module => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('../pages/ResetPassword').then(module => ({ default: module.ResetPasswordPage })))
const DashboardPage = lazy(() => import('../pages/Dashboard').then(module => ({ default: module.DashboardPage })))
const UserManagementPage = lazy(() => import('../pages/UserManagement').then(module => ({ default: module.UserManagementPage })))
const OfficesPage = lazy(() => import('../pages/Offices').then(module => ({ default: module.OfficesPage })))
const PlaceholderPage = lazy(() => import('../pages/PlaceholderPage').then(module => ({ default: module.PlaceholderPage })))

// Phase 2 - Inventory
const ProductsPage = lazy(() => import('../pages/Products').then(module => ({ default: module.ProductsPage })))
const StockThresholdsPage = lazy(() =>
  import('../pages/StockThresholds').then((module) => ({ default: module.StockThresholdsPage })),
)
const EquipmentPage = lazy(() => import('../pages/Equipment').then(module => ({ default: module.EquipmentPage })))

// Phase 3 - Technician Control
const TechniciansPage = lazy(() => import('../pages/Technicians').then(module => ({ default: module.TechniciansPage })))

// Phase 2 - Movements & Scan
const MovementsPage = lazy(() => import('../pages/Movements').then(module => ({ default: module.MovementsPage })))
const ScanPage = lazy(() => import('../pages/Scan').then(module => ({ default: module.ScanPage })))

// Phase 4 - Agenda
const AgendaPage = lazy(() => import('../pages/Agenda').then(module => ({ default: module.AgendaPage })))
const AppointmentNewPage = lazy(() => import('../pages/AppointmentNew').then(module => ({ default: module.AppointmentNewPage })))

// Phase 5 - Service Orders
const ServiceOrdersPage = lazy(() => import('../pages/ServiceOrders').then(module => ({ default: module.ServiceOrdersPage })))

// Phase 6 - Reports
const ReportsPage = lazy(() => import('../pages/Reports').then(module => ({ default: module.default })))

const ProtectedRoute = () => {
  const { session, isLoading } = useCurrentUser()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-6">
        <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur">
          <div className="flex items-center gap-4">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-500" />
            <div>
              <p className="text-base font-semibold text-slate-100">Iniciando tu espacio de trabajo</p>
              <p className="text-sm text-slate-400">Cargando sesión y permisos...</p>
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded bg-slate-800">
            <div className="h-full w-1/2 animate-pulse rounded bg-indigo-500" />
          </div>
        </div>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

const DefaultHomeRoute = () => {
  const { profile } = useCurrentUser()
  if (profile?.role === 'technician' || profile?.role === 'user') {
    return <Navigate to="/agenda" replace />
  }
  return <Navigate to="/dashboard" replace />
}

export const AppRouter = () => {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DefaultHomeRoute />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/users" element={<UserManagementPage />} />
          <Route path="/offices" element={<OfficesPage />} />

          <Route
            path="/products"
            element={<ProductsPage />}
          />
          <Route path="/stock-thresholds" element={<StockThresholdsPage />} />
          <Route
            path="/equipment"
            element={<EquipmentPage />}
          />
          <Route path="/movements" element={<MovementsPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route
            path="/inventory"
            element={<PlaceholderPage title="Inventario" phase="Fase 2 - Inventario base" />}
          />
          <Route
            path="/technicians"
            element={<TechniciansPage />}
          />
          <Route
            path="/agenda"
            element={<AgendaPage />}
          />
          <Route
            path="/appointments/new"
            element={<AppointmentNewPage />}
          />
          <Route
            path="/appointments/:appointmentId"
            element={<PlaceholderPage title="Detalle de cita" phase="Fase 4 - Agenda" />}
          />
          <Route
            path="/service-orders"
            element={<ServiceOrdersPage />}
          />
          <Route
            path="/service-orders/:orderId"
            element={
              <PlaceholderPage title="Detalle de orden de servicio" phase="Fase 5 - Órdenes de servicio" />
            }
          />
          <Route
            path="/reports"
            element={<ReportsPage />}
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
