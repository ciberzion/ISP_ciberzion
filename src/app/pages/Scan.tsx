import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { supabase } from '../../lib/supabase'
import { createEquipment, fetchProducts, updateEquipmentStatus } from '../../lib/inventory'
import { fetchOffices, type Office } from '../../lib/offices'
import type { Equipment, EquipmentMovement, EquipmentStatus, Product } from '../../types'
import { EQUIPMENT_STATUS_LABELS, EQUIPMENT_STATUS_COLORS } from '../../types'

type MovementType =
  | 'entrada_proveedor'
  | 'entrada_recuperado'
  | 'asignado_usuario'
  | 'asignado_uso_interno'
  | 'asignado_tecnico'
  | 'salida_venta'
  | 'traspaso_salida'
  | 'traspaso_entrada'
  | 'salida_desecho'
  | 'ajuste_inventario'
  | 'entrada_recompra'
  | 'transito_garantia'
  | 'entrada_garantia'

const LIFE_CYCLE_STATUS_OPTIONS: EquipmentStatus[] = ['new', 'used', 'defective', 'maintenance', 'archived']
const STOCK_REENTRY_STATUS_OPTIONS: EquipmentStatus[] = ['in-stock', 'used', 'defective', 'maintenance', 'archived']

const MOVEMENT_DEFINITIONS: Record<MovementType, {
  label: string
  fixedToStatus?: EquipmentStatus
  selectableStatuses?: EquipmentStatus[]
  requiresDestinationOffice?: boolean
  requiresNote?: boolean
  notePrefix: string
}> = {
  entrada_proveedor: { label: 'Entrada - Equipo nuevo', selectableStatuses: LIFE_CYCLE_STATUS_OPTIONS, notePrefix: 'Entrada proveedor' },
  entrada_recuperado: { label: 'Entrada - Equipo recuperado', selectableStatuses: STOCK_REENTRY_STATUS_OPTIONS, notePrefix: 'Entrada recuperado' },
  asignado_usuario: { label: 'Asignado a cliente', fixedToStatus: 'assigned-client', notePrefix: 'Asignado cliente' },
  asignado_uso_interno: { label: 'Asignado - Uso interno', fixedToStatus: 'used-maintenance', notePrefix: 'Asignado uso interno' },
  asignado_tecnico: { label: 'Asignado - Técnico', fixedToStatus: 'assigned-technician', notePrefix: 'Asignado técnico' },
  salida_venta: { label: 'Salida - Venta de equipo', fixedToStatus: 'archived', requiresNote: true, notePrefix: 'Salida venta' },
  traspaso_salida: { label: 'Traspaso - Salida', fixedToStatus: 'in-stock', requiresDestinationOffice: true, notePrefix: 'Traspaso salida' },
  traspaso_entrada: { label: 'Traspaso - Entrada', fixedToStatus: 'in-stock', notePrefix: 'Traspaso entrada' },
  salida_desecho: { label: 'Salida - Desecho', fixedToStatus: 'archived', requiresNote: true, notePrefix: 'Salida desecho' },
  ajuste_inventario: { label: 'Ajuste de inventario', selectableStatuses: LIFE_CYCLE_STATUS_OPTIONS, requiresNote: true, notePrefix: 'Ajuste inventario' },
  entrada_recompra: { label: 'Entrada - Recompra', selectableStatuses: ['used', 'in-stock'], notePrefix: 'Entrada recompra' },
  transito_garantia: { label: 'Tránsito - Para revisión/garantía', fixedToStatus: 'maintenance', notePrefix: 'Tránsito garantía' },
  entrada_garantia: { label: 'Entrada - Equipo de garantía', selectableStatuses: ['used', 'in-stock', 'defective', 'archived'], notePrefix: 'Entrada garantía' },
}

interface EquipmentWithProduct extends Equipment {
  product?: Product & { name: string; sku: string }
  office?: { id: string; code: string; name: string } | null
}

interface ToastMsg {
  id: number
  text: string
  type: 'success' | 'error'
}

export const ScanPage = () => {
  const { profile } = useCurrentUser()
  const inputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  const [barcode, setBarcode] = useState('')
  const [lastScannedCode, setLastScannedCode] = useState('')
  const [equipment, setEquipment] = useState<EquipmentWithProduct | null>(null)
  const [lastMovement, setLastMovement] = useState<EquipmentMovement | null>(null)
  const [movementHistory, setMovementHistory] = useState<EquipmentMovement[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [offices, setOffices] = useState<Office[]>([])
  const [isFetching, setIsFetching] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [isNewEquipmentFlow, setIsNewEquipmentFlow] = useState(false)
  const [selectedMovementType, setSelectedMovementType] = useState<MovementType | null>(null)
  const [selectedResultStatus, setSelectedResultStatus] = useState<EquipmentStatus | null>(null)
  const [selectedDestinationOffice, setSelectedDestinationOffice] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedOfficeId, setSelectedOfficeId] = useState('')
  const [selectedClientName, setSelectedClientName] = useState('')
  const [note, setNote] = useState('')
  const [newEquipmentObservation, setNewEquipmentObservation] = useState('')
  const [isApplying, setIsApplying] = useState(false)
  const [toasts, setToasts] = useState<ToastMsg[]>([])
  const [showCamera, setShowCamera] = useState(false)
  const toastCounter = useRef(0)

  const canAccess = profile?.role && ['superuser', 'admin', 'supervisor'].includes(profile.role)
  const isGlobalOperator = profile?.role === 'superuser' || profile?.role === 'admin'
  const scopedOffices = useMemo(() => {
    if (!profile) return offices
    if (isGlobalOperator) return offices
    return offices.filter((office) => office.id === profile.office_id)
  }, [offices, profile, isGlobalOperator])
  const hasOperationalOffice = isGlobalOperator || Boolean(profile?.office_id)

  const pushToast = (text: string, type: 'success' | 'error') => {
    const id = ++toastCounter.current
    setToasts(t => [...t, { id, text, type }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500)
  }

  const focusInput = useCallback(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => { focusInput() }, [focusInput])
  useEffect(() => {
    const loadCatalogs = async () => {
      try {
        const [productsData, officesData] = await Promise.all([fetchProducts(), fetchOffices()])
        setProducts(productsData)
        setOffices(officesData.filter((office) => office.is_active))
      } catch {
        // Non blocking for scan flow.
      }
    }
    void loadCatalogs()
  }, [])

  useEffect(() => {
    // Supervisors default office for new stock; admin/superuser pick office; RLS allows admin company-wide.
    if (!profile || isGlobalOperator) return
    setSelectedOfficeId(profile.office_id ?? '')
  }, [profile, isGlobalOperator])

  const currentOperationalStatus = equipment
    ? ((lastMovement?.to_status ?? equipment.status) as EquipmentStatus)
    : null
  const hasDeployTrace = useMemo(
    () => movementHistory.some((move) => move.to_status === 'assigned-client' || move.to_status === 'used-maintenance'),
    [movementHistory],
  )

  const getAllowedMovementTypes = (): MovementType[] => {
    if (!equipment || !currentOperationalStatus) return ['entrada_proveedor']
    switch (currentOperationalStatus) {
      case 'new':
      case 'in-stock':
      case 'used':
        return [
          'asignado_tecnico',
          'asignado_usuario',
          'asignado_uso_interno',
          'transito_garantia',
          'traspaso_salida',
          'salida_venta',
          'salida_desecho',
          'ajuste_inventario',
        ]
      case 'assigned-technician':
        return ['asignado_usuario', 'entrada_recuperado', 'transito_garantia', 'ajuste_inventario']
      case 'assigned-client':
      case 'used-maintenance':
        return ['entrada_recuperado', 'salida_desecho', 'transito_garantia', 'ajuste_inventario']
      case 'maintenance':
        return ['entrada_garantia', 'salida_desecho', 'ajuste_inventario']
      case 'archived':
        return ['entrada_recompra', 'ajuste_inventario']
      case 'returned':
        return ['ajuste_inventario', 'asignado_tecnico', 'transito_garantia']
      case 'defective':
        return ['salida_desecho', 'transito_garantia', 'ajuste_inventario']
      default:
        return ['ajuste_inventario']
    }
  }

  const lookupBarcode = async (code: string) => {
    const trimmed = code.trim()
    if (!trimmed) return
    setLastScannedCode(trimmed)
    setIsFetching(true)
    setFetchError(null)
    setEquipment(null)
    setLastMovement(null)
    setMovementHistory([])
    setSelectedMovementType(null)
    setSelectedResultStatus(null)
    setSelectedDestinationOffice('')
    setSelectedProductId('')
    setSelectedOfficeId('')
    setSelectedClientName('')
    setNote('')
    setNewEquipmentObservation('')
    setIsNewEquipmentFlow(false)
    try {
      const { data, error } = await supabase
        .from('equipment')
        .select('*, product:product_id(id, name, sku), office:office_id(id, code, name)')
        .or(`barcode.eq.${trimmed},serial_number.eq.${trimmed}`)
        .maybeSingle()

      if (error) throw error
      if (!data) {
        setFetchError(`La MAC/serie ${trimmed} no existe. Solo puedes registrar "Entrada - Equipo nuevo".`)
        setIsNewEquipmentFlow(true)
        setSelectedMovementType('entrada_proveedor')
        setSelectedResultStatus('new')
      } else {
        const found = data as EquipmentWithProduct
        setEquipment(found)
        const { data: movementData } = await supabase
          .from('equipment_movements')
          .select('*')
          .eq('equipment_id', found.id)
          .order('moved_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        setLastMovement((movementData as EquipmentMovement | null) ?? null)
        const { data: historyData } = await supabase
          .from('equipment_movements')
          .select('*')
          .eq('equipment_id', found.id)
          .order('moved_at', { ascending: false })
          .limit(100)
        setMovementHistory((historyData as EquipmentMovement[] | null) ?? [])
      }
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : 'Búsqueda fallida')
    } finally {
      setIsFetching(false)
      setBarcode('')
      focusInput()
    }
  }

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      void lookupBarcode(barcode)
    }
  }

  const selectMovementType = (type: MovementType) => {
    setSelectedMovementType(type)
    const def = MOVEMENT_DEFINITIONS[type]
    setSelectedResultStatus(def.fixedToStatus ?? def.selectableStatuses?.[0] ?? null)
    setSelectedDestinationOffice('')
    setSelectedClientName('')
    setNote('')
  }

  const applyNewEquipmentEntry = async () => {
    if (!hasOperationalOffice) {
      pushToast('Tu perfil ADMIN/SUPERVISOR no tiene oficina asignada. Solicita asignación de oficina para operar inventario.', 'error')
      return
    }
    if (!lastScannedCode.trim()) {
      pushToast('Escanea o captura una MAC/serie válida.', 'error')
      return
    }
    const targetOfficeId = isGlobalOperator ? selectedOfficeId : (profile?.office_id ?? '')
    if (!selectedProductId || !targetOfficeId || !selectedResultStatus) {
      pushToast('Selecciona producto, oficina y estado inicial.', 'error')
      return
    }
    setIsApplying(true)
    try {
      const created = await createEquipment({
        product_id: selectedProductId,
        office_id: targetOfficeId,
        serial_number: lastScannedCode.trim(),
        status: selectedResultStatus,
      })
      await updateEquipmentStatus(created.id, selectedResultStatus, selectedResultStatus, {
        notes: `Entrada proveedor · Alta inicial desde escaneo${newEquipmentObservation.trim() ? ` · ${newEquipmentObservation.trim()}` : ''}`,
      })
      pushToast('Equipo creado y registrado en inventario.', 'success')
      await lookupBarcode(lastScannedCode.trim())
    } catch (e) {
      pushToast(e instanceof Error ? e.message : 'No se pudo registrar el equipo', 'error')
    } finally {
      setIsApplying(false)
    }
  }

  const applyMovement = async () => {
    if (!hasOperationalOffice) {
      pushToast('Tu perfil ADMIN/SUPERVISOR no tiene oficina asignada. Solicita asignación de oficina para operar inventario.', 'error')
      return
    }
    if (!equipment || !selectedMovementType || !selectedResultStatus) return
    const definition = MOVEMENT_DEFINITIONS[selectedMovementType]
    if (definition.requiresNote && !note.trim()) {
      pushToast('Este movimiento requiere motivo/nota.', 'error')
      return
    }
    if (selectedMovementType === 'asignado_usuario' && !selectedClientName.trim()) {
      pushToast('Ingresa nombre o referencia del cliente destino.', 'error')
      return
    }
    if (selectedMovementType === 'entrada_recuperado' && !hasDeployTrace) {
      pushToast('No procede reingreso: el equipo no tiene historial previo en cliente/torre.', 'error')
      return
    }
    if (definition.requiresDestinationOffice && !selectedDestinationOffice) {
      pushToast('Selecciona la oficina destino para traspaso.', 'error')
      return
    }
    setIsApplying(true)
    try {
      const fromStatus = (lastMovement?.to_status ?? equipment.status) as EquipmentStatus
      await updateEquipmentStatus(equipment.id, fromStatus, selectedResultStatus, {
        notes: `${definition.notePrefix}${selectedClientName.trim() ? ` · Cliente: ${selectedClientName.trim()}` : ''}${selectedDestinationOffice ? ` · Oficina destino: ${selectedDestinationOffice}` : ''}${note.trim() ? ` · ${note.trim()}` : ''}`.trim(),
        office_id: definition.requiresDestinationOffice ? selectedDestinationOffice : undefined,
        client_id: fromStatus === 'assigned-client' && selectedMovementType !== 'asignado_usuario'
          ? null
          : undefined,
      })
      const fromLabel = EQUIPMENT_STATUS_LABELS[fromStatus]
      const toLabel = EQUIPMENT_STATUS_LABELS[selectedResultStatus]
      pushToast(`✓ ${fromLabel} → ${toLabel}`, 'success')
      await lookupBarcode(equipment.barcode ?? equipment.serial_number ?? '')
      setSelectedMovementType(null)
      setSelectedResultStatus(null)
      focusInput()
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'El movimiento falló'
      const normalized = errorMessage.toLowerCase()
      if (normalized.includes('row-level security') || normalized.includes('policy')) {
        pushToast('Movimiento bloqueado por permisos de oficina. Verifica que operas en tu oficina asignada.', 'error')
      } else {
        pushToast(errorMessage, 'error')
      }
    } finally {
      setIsApplying(false)
    }
  }

  const startCamera = async () => {
    setShowCamera(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play()
      }
    } catch {
      pushToast('Acceso a cámara denegado o no disponible.', 'error')
      setShowCamera(false)
    }
  }

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream
      stream.getTracks().forEach(t => t.stop())
      videoRef.current.srcObject = null
    }
    setShowCamera(false)
  }

  if (!profile) return <p className="text-slate-300">Debes iniciar sesión.</p>
  if (!canAccess) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Escaneo</h2>
        <p className="mt-2 text-slate-400">No tienes acceso al flujo de escaneo.</p>
      </section>
    )
  }

  const allowedMovementTypes = getAllowedMovementTypes()
  const selectedDefinition = selectedMovementType ? MOVEMENT_DEFINITIONS[selectedMovementType] : null

  return (
    <section className="space-y-4">
      {/* Toast layer */}
      <div className="fixed bottom-6 right-4 z-50 flex flex-col gap-2">
        {toasts.map(t => (
          <div key={t.id}
            className={`rounded-lg px-4 py-3 text-sm font-medium text-white shadow-xl transition-all ${t.type === 'success' ? 'bg-emerald-700' : 'bg-red-700'}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="rounded border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold text-slate-100">Escaneo</h2>
            <p className="mt-1 text-sm text-slate-400">Busca por MAC/serie y aplica movimientos válidos según el último estado.</p>
          </div>
          <button
            onClick={showCamera ? stopCamera : () => void startCamera()}
            className="shrink-0 rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700"
          >
            {showCamera ? 'Detener cámara' : '📷 Cámara'}
          </button>
        </div>
      </div>

      {/* Camera preview */}
      {showCamera && (
        <div className="rounded border border-slate-700 bg-slate-900 p-4">
          <p className="mb-2 text-xs text-slate-400">Apunta al código. Cuando se detecte, escribe o pega el resultado abajo.</p>
          <video ref={videoRef} className="w-full max-w-sm rounded" muted playsInline />
        </div>
      )}

      {/* Barcode input */}
      <div className="rounded border border-slate-800 bg-slate-900 p-5">
        <label className="mb-2 block text-sm font-semibold text-slate-300">Código / Serie</label>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={barcode}
            onChange={e => setBarcode(e.target.value)}
            onKeyDown={handleBarcodeKeyDown}
            placeholder="Escanea o escribe código de barras o serie y presiona Enter…"
            autoComplete="off"
            className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
          />
          <button
            onClick={() => void lookupBarcode(barcode)}
            disabled={isFetching || !barcode.trim()}
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isFetching ? '…' : 'Buscar'}
          </button>
        </div>
        {fetchError && <p className="mt-2 text-sm text-red-400">{fetchError}</p>}
      </div>

      {/* New equipment quick entry */}
      {isNewEquipmentFlow && (
        <div className="rounded border border-indigo-700/60 bg-slate-900 p-5">
          <p className="mb-3 text-sm font-semibold text-indigo-300">Alta rápida: Entrada - Equipo nuevo</p>
          <div className="grid gap-3 md:grid-cols-3">
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="">Producto</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
            <select
              value={isGlobalOperator ? selectedOfficeId : (profile?.office_id ?? '')}
              onChange={(e) => setSelectedOfficeId(e.target.value)}
              disabled={!isGlobalOperator}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="">Oficina</option>
              {scopedOffices.map((office) => <option key={office.id} value={office.id}>{office.code} - {office.name}</option>)}
            </select>
            <select
              value={selectedResultStatus ?? 'new'}
              onChange={(e) => setSelectedResultStatus(e.target.value as EquipmentStatus)}
              className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              {LIFE_CYCLE_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>{EQUIPMENT_STATUS_LABELS[status]}</option>
              ))}
            </select>
          </div>
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold text-slate-400">Observaciones de alta (opcional)</label>
            <textarea
              value={newEquipmentObservation}
              onChange={(e) => setNewEquipmentObservation(e.target.value)}
              rows={2}
              placeholder="Ej. Equipo recuperado de cliente, encontrado abandonado, ingreso por recompra..."
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button
              onClick={() => void applyNewEquipmentEntry()}
              disabled={isApplying}
              className="rounded bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {isApplying ? 'Registrando…' : 'Registrar entrada'}
            </button>
            <p className="text-xs text-slate-500">Si no existe MAC/serie, solo se permite alta inicial.</p>
          </div>
          {!hasOperationalOffice ? (
            <p className="mt-2 text-xs text-amber-400">
              Perfil sin oficina asignada: no se puede registrar inventario ni movimientos hasta que se asigne una oficina.
            </p>
          ) : null}
        </div>
      )}

      {/* Equipment card */}
      {equipment && (
        <div className="rounded border border-slate-700 bg-slate-900 p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-lg font-semibold text-slate-100">
                {(equipment.product as any)?.name ?? 'Producto desconocido'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {equipment.barcode ?? '—'} · SN: {equipment.serial_number ?? '—'}
              </p>
              {equipment.office ? (
                <p className="mt-1 text-xs text-slate-300">
                  <span className="font-semibold text-slate-400">Oficina inventario:</span>{' '}
                  {equipment.office.code ?? '—'} — {equipment.office.name ?? '—'}
                </p>
              ) : null}
            </div>
            <div className="space-y-2 text-right">
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold text-white ${EQUIPMENT_STATUS_COLORS[currentOperationalStatus ?? equipment.status]}`}>
                {EQUIPMENT_STATUS_LABELS[currentOperationalStatus ?? equipment.status]}
              </span>
              {lastMovement ? (
                <p className="text-[11px] text-slate-500">
                  Último movimiento: {new Date(lastMovement.moved_at).toLocaleString('es-MX')}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">Sin movimientos previos.</p>
              )}
            </div>
          </div>

          {/* Movement type buttons */}
          {allowedMovementTypes.length === 0 ? (
            <p className="text-sm text-slate-500">No hay movimientos válidos desde este estado.</p>
          ) : (
            <>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tipo de movimiento</p>
              <div className="flex flex-wrap gap-2">
                {allowedMovementTypes.map((movementType) => (
                  <button
                    key={movementType}
                    onClick={() => selectMovementType(movementType)}
                    className={`rounded px-3 py-1.5 text-sm font-medium text-white transition-colors ${
                      selectedMovementType === movementType
                        ? 'bg-indigo-600 ring-2 ring-white ring-offset-1 ring-offset-slate-900'
                        : 'bg-slate-700 hover:bg-slate-600'
                    }`}
                  >
                    {MOVEMENT_DEFINITIONS[movementType].label}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Note + confirm */}
          {selectedDefinition && selectedResultStatus && (
            <div className="mt-4 space-y-3 border-t border-slate-700 pt-4">
              {selectedDefinition.selectableStatuses ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Estado resultante</label>
                  <select
                    value={selectedResultStatus}
                    onChange={(e) => setSelectedResultStatus(e.target.value as EquipmentStatus)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    {selectedDefinition.selectableStatuses.map((status) => (
                      <option key={status} value={status}>{EQUIPMENT_STATUS_LABELS[status]}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              {selectedDefinition.requiresDestinationOffice ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Oficina destino</label>
                  <select
                    value={selectedDestinationOffice}
                    onChange={(e) => setSelectedDestinationOffice(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Selecciona oficina destino</option>
                    {offices.map((office) => (
                      <option key={office.id} value={office.id}>{office.code} - {office.name}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              {selectedMovementType === 'asignado_usuario' ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Cliente destino <span className="text-red-400">*</span>
                  </label>
                  <p className="mb-2 text-[11px] text-slate-500">
                    Obligatorio: este movimiento queda registrado como entrega a cliente (distinto de uso interno / mantenimiento).
                  </p>
                  <input
                    type="text"
                    value={selectedClientName}
                    onChange={(e) => setSelectedClientName(e.target.value)}
                    placeholder="Ej. Juan Perez - Internet Fibra - Calle 10"
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  {selectedDefinition.requiresNote ? 'Motivo (obligatorio)' : 'Nota (opcional)'}
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder={selectedDefinition.requiresNote ? 'Explica el motivo…' : 'Nota opcional…'}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => void applyMovement()}
                  disabled={
                    isApplying
                    || (selectedDefinition.requiresNote && !note.trim())
                    || (selectedMovementType === 'asignado_usuario' && !selectedClientName.trim())
                  }
                  className="rounded bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {isApplying ? 'Aplicando…' : `Confirmar → ${EQUIPMENT_STATUS_LABELS[selectedResultStatus]}`}
                </button>
                <button
                  onClick={() => { setSelectedMovementType(null); setSelectedResultStatus(null); setSelectedDestinationOffice(''); setSelectedClientName(''); setNote('') }}
                  className="text-sm text-slate-500 hover:text-slate-300"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
