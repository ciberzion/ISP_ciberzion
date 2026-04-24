import { lazy } from 'react'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../layouts/AppLayout'
import { useCurrentUser } from '../../hooks/useCurrentUser'

// Lazy load page components
const LoginPage = lazy(() => import('../pages/Login').then(module => ({ default: module.LoginPage })))
const RegisterPage = lazy(() => import('../pages/Register').then(module => ({ default: module.RegisterPage })))
const DashboardPage = lazy(() => import('../pages/Dashboard').then(module => ({ default: module.DashboardPage })))
const UserManagementPage = lazy(() => import('../pages/UserManagement').then(module => ({ default: module.UserManagementPage })))
const PlaceholderPage = lazy(() => import('../pages/PlaceholderPage').then(module => ({ default: module.PlaceholderPage })))

// Phase 2 - Inventory
const ProductsPage = lazy(() => import('../pages/Products').then(module => ({ default: module.ProductsPage })))
const EquipmentPage = lazy(() => import('../pages/Equipment').then(module => ({ default: module.EquipmentPage })))

// Phase 3 - Technician Control
const TechniciansPage = lazy(() => import('../pages/Technicians').then(module => ({ default: module.TechniciansPage })))

const ProtectedRoute = () => {
  const { session, isLoading } = useCurrentUser()

  if (isLoading) {
    return <p className="p-6 text-slate-300">Loading session...</p>
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

export const AppRouter = () => {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/users" element={<UserManagementPage />} />

          <Route
            path="/products"
            element={<ProductsPage />}
          />
          <Route
            path="/equipment"
            element={<EquipmentPage />}
          />
          <Route
            path="/inventory"
            element={<PlaceholderPage title="Inventory" phase="Phase 2 - Inventory Core" />}
          />
          <Route
            path="/technicians"
            element={<TechniciansPage />}
          />
          <Route
            path="/agenda"
            element={<PlaceholderPage title="Agenda" phase="Phase 4 - Agenda" />}
          />
          <Route
            path="/appointments/:appointmentId"
            element={<PlaceholderPage title="Appointment Detail" phase="Phase 4 - Agenda" />}
          />
          <Route
            path="/service-orders"
            element={<PlaceholderPage title="Service Orders" phase="Phase 5 - Service Orders" />}
          />
          <Route
            path="/service-orders/:orderId"
            element={
              <PlaceholderPage title="Service Order Detail" phase="Phase 5 - Service Orders" />
            }
          />
          <Route
            path="/reports"
            element={<PlaceholderPage title="Reports" phase="Phase 6 - Reports" />}
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
