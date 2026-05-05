import React, { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { canAccessReports, canExportReports } from '../../lib/permissions'
import { fetchReportData } from '../../lib/reports'
import type { ReportFilters } from '../../types'
import * as XLSX from 'xlsx'
import { Pagination } from '../../components/ui/Pagination'

type ReportType = 'equipment' | 'appointments' | 'service-orders' | 'movements' | 'technicians'

interface ReportConfig {
  title: string
  description: string
  columns: string[]
}

const reportConfigs: Record<ReportType, ReportConfig> = {
  equipment: {
    title: 'Reporte de estado de equipos',
    description: 'Estado actual y asignación de todos los equipos',
    columns: ['Código de barras', 'Serie', 'Producto', 'SKU', 'Estado', 'Asignado a', 'Oficina', 'Creado'],
  },
  appointments: {
    title: 'Reporte de citas',
    description: 'Resumen de citas con datos de cliente y técnico',
    columns: ['Título', 'Cliente', 'Teléfono', 'Correo', 'Programada', 'Duración', 'Estado', 'Técnico', 'Oficina'],
  },
  'service-orders': {
    title: 'Reporte de órdenes de servicio',
    description: 'Resumen de órdenes con trabajo realizado y costos',
    columns: ['Título', 'Trabajo realizado', 'Material usado', 'Horas', 'Costo total', 'Estado', 'Cliente', 'Fecha de cita', 'Técnico', 'Oficina'],
  },
  movements: {
    title: 'Reporte de movimientos de equipos',
    description: 'Historial de cambios de estado y asignaciones',
    columns: ['Equipo', 'Código de barras', 'Serie', 'Estado origen', 'Estado destino', 'De usuario', 'A usuario', 'Movido por', 'Oficina', 'Fecha movimiento'],
  },
  technicians: {
    title: 'Reporte de carga de técnicos',
    description: 'Resumen de carga operativa por técnico',
    columns: ['Técnico', 'Correo', 'Rol', 'Oficina', 'Total citas', 'Completadas', 'Programadas', 'En progreso', 'Órdenes de servicio', 'Horas trabajadas', 'Ingresos'],
  },
}

const Reports: React.FC = () => {
  const { profile } = useAuth()
  const [selectedReport, setSelectedReport] = useState<ReportType>('equipment')
  const [filters, setFilters] = useState<ReportFilters>({})
  const [data, setData] = useState<unknown[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [triggerLoad, setTriggerLoad] = useState(0)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 20

  const loadReportData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const reportData = await fetchReportData(selectedReport, filters)
      setData(reportData)
      setPage(1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los reportes')
    } finally {
      setLoading(false)
    }
  }, [selectedReport, filters])

  useEffect(() => {
    if (profile && canAccessReports(profile.role)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadReportData()
    }
  }, [profile, triggerLoad, loadReportData])

  const handleReportChange = (report: ReportType) => {
    setSelectedReport(report)
    setTriggerLoad(prev => prev + 1)
  }

  const handleFiltersChange = (newFilters: ReportFilters) => {
    setFilters(newFilters)
    setTriggerLoad(prev => prev + 1)
  }

  // Check permissions
  if (!profile || !canAccessReports(profile.role)) {
    return (
      <section className="space-y-6">
        <div className="rounded border border-slate-800 bg-slate-900 p-6 text-center">
          <h2 className="text-2xl font-semibold text-slate-100">Acceso denegado</h2>
          <p className="mt-2 text-slate-400">No tienes permiso para ver reportes.</p>
        </div>
      </section>
    )
  }

  const exportToExcel = () => {
    if (!canExportReports(profile.role)) {
      setError('No tienes permiso para exportar reportes.')
      return
    }

    const config = reportConfigs[selectedReport]
    const worksheet = XLSX.utils.json_to_sheet(data)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, config.title)
    XLSX.writeFile(workbook, `${config.title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`)
  }

  const renderTable = () => {
    if (loading) {
      return (
        <div className="flex h-64 items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-500" />
        </div>
      )
    }

    if (error) {
      return (
        <div className="rounded border border-red-800 bg-red-900/30 px-4 py-3 text-sm text-red-300">
          <p>Error: {error}</p>
          <button
            onClick={loadReportData}
            className="mt-3 rounded bg-slate-700 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-600"
          >
            Reintentar
          </button>
        </div>
      )
    }

    if (data.length === 0) {
      return (
        <div className="rounded border border-slate-700 bg-slate-950 p-8 text-center text-slate-400">
          No hay datos disponibles para los filtros seleccionados.
        </div>
      )
    }

    const config = reportConfigs[selectedReport]
    const pagedData = data.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

    const getCellValue = (row: unknown, column: string): string => {
      const rowData = row as Record<string, unknown>
      switch (column) {
        case 'Código de barras':
          return (rowData.barcode as string) || ''
        case 'Serie':
          return (rowData.serial_number as string) || ''
        case 'Producto':
          return (rowData.product_name as string) || ''
        case 'SKU':
          return (rowData.sku as string) || ''
        case 'Estado':
          return (rowData.status as string) || ''
        case 'Asignado a':
          return (rowData.assigned_to_name as string) || ''
        case 'Oficina':
          return (rowData.office_name as string) || ''
        case 'Creado':
          return new Date(rowData.created_at as string).toLocaleDateString()
        case 'Título':
          return (rowData.title as string) || ''
        case 'Cliente':
          return (rowData.client_name as string) || ''
        case 'Teléfono':
          return (rowData.client_phone as string) || ''
        case 'Correo':
          return (rowData.client_email as string) || ''
        case 'Programada':
          return new Date(rowData.scheduled_at as string).toLocaleString()
        case 'Duración':
          return `${rowData.duration_minutes} min`
        case 'Técnico':
          return (rowData.technician_name as string) || ''
        case 'Trabajo realizado':
          return (rowData.work_performed as string) || ''
        case 'Material usado':
          return (rowData.parts_used as string) || ''
        case 'Horas':
          return (rowData.labor_hours as number)?.toString() || ''
        case 'Costo total':
          return rowData.total_cost ? `$${(rowData.total_cost as number)}` : ''
        case 'Cliente':
          return (rowData.client_name as string) || ''
        case 'Fecha de cita':
          return new Date(rowData.appointment_date as string).toLocaleDateString()
        case 'Equipo':
          return (rowData.product_name as string) || ''
        case 'Serie':
          return (rowData.serial_number as string) || ''
        case 'Estado origen':
          return (rowData.from_status as string) || ''
        case 'Estado destino':
          return (rowData.to_status as string) || ''
        case 'De usuario':
          return (rowData.from_profile_name as string) || ''
        case 'A usuario':
          return (rowData.to_profile_name as string) || ''
        case 'Movido por':
          return (rowData.moved_by_name as string) || ''
        case 'Fecha movimiento':
          return new Date(rowData.moved_at as string).toLocaleString()
        case 'Rol':
          return (rowData.role as string) || ''
        case 'Total citas':
          return (rowData.total_appointments as number).toString()
        case 'Completadas':
          return (rowData.completed_appointments as number).toString()
        case 'Programadas':
          return (rowData.scheduled_appointments as number).toString()
        case 'En progreso':
          return (rowData.in_progress_appointments as number).toString()
        case 'Órdenes de servicio':
          return (rowData.total_service_orders as number).toString()
        case 'Ingresos':
          return rowData.total_revenue ? `$${(rowData.total_revenue as number)}` : ''
        default:
          return ''
      }
    }

    return (
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700 text-left">
              {config.columns.map((column, index) => (
                <th
                  key={index}
                  className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 sm:px-3"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pagedData.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-slate-800 hover:bg-slate-900/60">
                {config.columns.map((column, colIndex) => (
                  <td key={colIndex} className="px-2 py-2 text-slate-200 sm:px-3">
                    {getCellValue(row, column)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination
          page={page}
          totalItems={data.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    )
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Reportes</h2>
        <p className="mt-2 text-sm text-slate-400">
          Genera y exporta reportes detallados de tu operación ISP.
        </p>
      </div>

      {/* Report Selection */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <label className="mb-2 block text-sm font-medium text-slate-300">Seleccionar tipo de reporte</label>
        <select
          value={selectedReport}
          onChange={(e) => handleReportChange(e.target.value as ReportType)}
          className="w-full max-w-md rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
        >
          {Object.entries(reportConfigs).map(([key, config]) => (
            <option key={key} value={key}>
              {config.title}
            </option>
          ))}
        </select>
        <p className="mt-2 text-sm text-slate-400">{reportConfigs[selectedReport].description}</p>
      </div>

      {/* Filters */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h3 className="text-lg font-semibold text-slate-100">Filtros</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-300">Fecha inicio</label>
            <input
              type="date"
              value={filters.start_date || ''}
              onChange={(e) => handleFiltersChange({ ...filters, start_date: e.target.value })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-300">Fecha fin</label>
            <input
              type="date"
              value={filters.end_date || ''}
              onChange={(e) => handleFiltersChange({ ...filters, end_date: e.target.value })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-300">Estado</label>
            <select
              value={filters.status || ''}
              onChange={(e) => handleFiltersChange({ ...filters, status: e.target.value })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Todos los estados</option>
              <option value="available">Disponible</option>
              <option value="assigned">Asignado</option>
              <option value="maintenance">Mantenimiento</option>
              <option value="retired">Retirado</option>
              <option value="scheduled">Programada</option>
              <option value="completed">Completada</option>
              <option value="cancelled">Cancelada</option>
              <option value="draft">Borrador</option>
              <option value="in-progress">En progreso</option>
              <option value="signed">Firmada</option>
            </select>
          </div>
        </div>
        <div className="mt-4">
          <button
            onClick={() => handleFiltersChange({})}
            className="rounded bg-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-600"
          >
            Limpiar filtros
          </button>
        </div>
      </div>

      {/* Export Button */}
      {canExportReports(profile.role) && (
        <div>
          <button
            onClick={exportToExcel}
            disabled={data.length === 0}
            className="rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Exportar a Excel
          </button>
        </div>
      )}

      {/* Report Data */}
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        {renderTable()}
      </div>
    </section>
  )
}

export default Reports
