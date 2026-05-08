import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import {
  canAccessServiceOrders,
  canCreateServiceOrder,
  canManageServiceOrders,
  canDeleteServiceOrders,
} from '../../lib/permissions'
import {
  fetchServiceOrders,
  fetchServiceOrderSignatures,
  createServiceOrder,
  updateServiceOrder,
  deleteServiceOrder,
  createServiceOrderSignature,
  uploadSignatureImage,
  uploadServiceOrderEvidenceImages,
  uploadServiceOrderPDF,
} from '../../lib/serviceOrders'
import { fetchAppointments, updateAppointment } from '../../lib/agenda'
import { generateServiceOrderPdf } from '../../lib/serviceOrderPdf'
import type { ServiceOrder, Appointment } from '../../types'
import { Pagination } from '../../components/ui/Pagination'

// ── Form schema ─────────────────────────────────────────────────────────────
const isBlank = (value: unknown) =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

const serviceOrderSchema = z.object({
  appointment_id: z.string().min(1, 'Selecciona una cita'),
  title: z.string().min(3, 'El título debe tener al menos 3 caracteres'),
  description: z.string().optional(),

  // DATOS GENERALES
  service_type: z.enum([
    'instalacion_fibra',
    'instalacion_antena',
    'soporte_fibra',
    'soporte_antena',
    'retiro',
    'cambio_equipo',
    'otro',
  ]).optional(),
  contract_type: z.enum(['comodato', 'venta', 'otro']).optional(),
  installation_date: z.string().optional(),

  // DATOS DEL CLIENTE (supplement)
  client_address: z.string().optional(),
  client_email: z.string().email('Email inválido').optional().or(z.literal('')),

  // DATOS COMERCIALES
  plan_name: z.string().optional(),
  plan_price: z.number().min(0).optional(),
  payment_day_start: z.number().min(1).max(31).optional(),
  payment_day_end: z.number().min(1).max(31).optional(),
  cut_day: z.number().min(1).max(31).optional(),
  suspension_day: z.number().min(1).max(31).optional(),
  suspension_time: z.string().optional(),

  // PAGOS
  payment_installation: z.number().min(0).optional(),
  payment_monthly: z.number().min(0).optional(),
  payment_insurance: z.number().min(0).optional(),
  payment_other_concept: z.string().optional(),
  payment_total: z.number().min(0).optional(),

  // DATOS TÉCNICOS
  ip_address: z.string().optional(),
  replaced_equipment: z.string().optional(),
  onu_model: z.string().optional(),
  onu_serial: z.string().optional(),
  onu_mac: z.string().optional(),
  signal_strength: z.number().optional(),
  cable_drop_meters: z.number().int().min(0).optional(),
  connectors_count: z.number().int().min(0).optional(),
  ssid_main: z.string().optional(),
  ssid_guest: z.string().optional(),
  wifi_password: z.string().optional(),
  nap_box: z.string().optional(),
  fiber_port: z.string().optional(),

  // OBSERVACIONES (work performed)
  work_performed: z.string().optional(),

  // AUTORIZACIONES
  auth_data_sharing: z.boolean().optional(),
  auth_promotions: z.boolean().optional(),
  auth_invoice: z.boolean().optional(),
  auth_rights_letter: z.boolean().optional(),
  auth_contract: z.boolean().optional(),
  authorized_email: z.string().email('Email inválido').optional().or(z.literal('')),
}).superRefine((data, ctx) => {
  const isInstallationService = data.service_type === 'instalacion_fibra' || data.service_type === 'instalacion_antena'

  const baseRequired: (keyof ServiceOrderForm)[] = [
    'appointment_id',
    'title',
    'service_type',
    'installation_date',
  ]
  if (isInstallationService) {
    baseRequired.push(
      'contract_type',
      'plan_name',
      'plan_price',
      'payment_day_start',
      'payment_day_end',
      'cut_day',
      'suspension_day',
      'suspension_time',
      'payment_installation',
      'payment_monthly',
    )
  }

  baseRequired.forEach((field) => {
    if (isBlank(data[field])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: 'Este campo es obligatorio',
      })
    }
  })

  const techRequired: (keyof ServiceOrderForm)[] = [
    'onu_model',
    'onu_serial',
    'onu_mac',
    'signal_strength',
    'cable_drop_meters',
    'connectors_count',
  ]

  techRequired.forEach((field) => {
    if (isBlank(data[field])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: 'Este campo es obligatorio',
      })
    }
  })

  const isFiberService = data.service_type === 'instalacion_fibra' || data.service_type === 'soporte_fibra'
  if (isFiberService) {
    ;(['nap_box', 'fiber_port'] as const).forEach((field) => {
      if (isBlank(data[field])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: 'Este campo es obligatorio para servicios de fibra',
        })
      }
    })
  }

  if (isInstallationService && isBlank(data.client_address)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['client_address'],
      message: 'Domicilio del cliente es obligatorio para instalación',
    })
  }
  if (isInstallationService && isBlank(data.authorized_email)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['authorized_email'],
      message: 'Correo autorizado es obligatorio para instalación',
    })
  }
})

type ServiceOrderForm = z.infer<typeof serviceOrderSchema>

// ── Small helpers ────────────────────────────────────────────────────────────
const SERVICE_TYPE_LABELS: Record<string, string> = {
  instalacion_fibra: 'Instalación Fibra',
  instalacion_antena: 'Instalación Antena',
  soporte_fibra: 'Soporte Fibra',
  soporte_antena: 'Soporte Antena',
  retiro: 'Retiro de Equipo',
  cambio_equipo: 'Cambio de Equipo',
  otro: 'Otro',
}

const STATUS_COLORS: Record<string, string> = {
  draft: 'bg-slate-600',
  'in-progress': 'bg-yellow-600',
  completed: 'bg-emerald-600',
  signed: 'bg-blue-600',
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador',
  'in-progress': 'En proceso',
  completed: 'Completada',
  signed: 'Publicada',
}

const INSURANCE_TERMS_TEXT =
  'En pagos atrasados las fechas de pago no se recorren. Los equipos y materiales instalados son propiedad de la empresa, por lo que en caso de cancelación del servicio serán retirados. En caso de contratar seguro de equipos, las condiciones le serán enviadas por mensaje al número de contacto proporcionado.'

type FormSection = 'generales' | 'cliente' | 'comerciales' | 'pagos' | 'tecnicos' | 'autorizaciones'

const SECTIONS: { id: FormSection; label: string }[] = [
  { id: 'generales', label: 'Generales' },
  { id: 'cliente', label: 'Cliente' },
  { id: 'comerciales', label: 'Comerciales' },
  { id: 'pagos', label: 'Pagos' },
  { id: 'tecnicos', label: 'Técnicos' },
  { id: 'autorizaciones', label: 'Autorizaciones' },
]

const FIELD_LABELS: Partial<Record<keyof ServiceOrderForm, string>> = {
  appointment_id: 'Cita vinculada',
  title: 'Título de la orden',
  service_type: 'Tipo de servicio',
  contract_type: 'Tipo de contrato',
  installation_date: 'Fecha',
  client_address: 'Domicilio del cliente',
  plan_name: 'Plan contratado',
  plan_price: 'Precio del plan',
  payment_day_start: 'Día de pago (inicio)',
  payment_day_end: 'Día de pago (fin)',
  cut_day: 'Día de corte',
  suspension_day: 'Día de suspensión',
  suspension_time: 'Hora de suspensión',
  payment_installation: 'Pago instalación',
  payment_monthly: 'Mensualidad',
  onu_model: 'Modelo ONU / CPE',
  onu_serial: 'Serie ONU / CPE',
  onu_mac: 'MAC ONU / CPE',
  cable_drop_meters: 'Cable Drop / UTP (metros)',
  connectors_count: 'Conectores',
  ssid_main: 'SSID principal',
  wifi_password: 'Contraseña WiFi',
  nap_box: 'Caja NAP',
  fiber_port: 'Hilo / Puerto',
  authorized_email: 'Correo electrónico autorizado',
}

const REQUIRED_FIELDS_BY_SECTION: Record<FormSection, (keyof ServiceOrderForm)[]> = {
  generales: ['appointment_id', 'title', 'service_type', 'installation_date'],
  cliente: ['client_address'],
  comerciales: ['plan_name', 'plan_price', 'payment_day_start', 'payment_day_end', 'cut_day', 'suspension_day', 'suspension_time'],
  pagos: ['payment_installation', 'payment_monthly'],
  tecnicos: ['onu_model', 'onu_serial', 'onu_mac', 'cable_drop_meters', 'connectors_count', 'ssid_main', 'wifi_password'],
  autorizaciones: ['authorized_email'],
}

// ── Field components ─────────────────────────────────────────────────────────
const Field = ({
  label,
  children,
  error,
  required,
}: {
  label: string
  children: React.ReactNode
  error?: string
  required?: boolean
}) => (
  <label className="block space-y-1 text-sm text-slate-300">
    <span>{label}{required ? <span className="text-red-400"> *</span> : null}</span>
    {children}
    {error && <p className="text-xs text-red-400">{error}</p>}
  </label>
)

const inputCls = 'w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none'
const dateInputCls = `${inputCls} [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100`
const checkCls = 'mr-2 accent-indigo-500'
const FIELD_SECTION_MAP: Partial<Record<keyof ServiceOrderForm, FormSection>> = {
  appointment_id: 'generales',
  title: 'generales',
  description: 'generales',
  service_type: 'generales',
  contract_type: 'generales',
  installation_date: 'generales',
  client_address: 'cliente',
  client_email: 'cliente',
  plan_name: 'comerciales',
  plan_price: 'comerciales',
  payment_day_start: 'comerciales',
  payment_day_end: 'comerciales',
  cut_day: 'comerciales',
  suspension_day: 'comerciales',
  suspension_time: 'comerciales',
  payment_installation: 'pagos',
  payment_monthly: 'pagos',
  payment_insurance: 'pagos',
  payment_other_concept: 'pagos',
  payment_total: 'pagos',
  ip_address: 'tecnicos',
  replaced_equipment: 'tecnicos',
  onu_model: 'tecnicos',
  onu_serial: 'tecnicos',
  onu_mac: 'tecnicos',
  signal_strength: 'tecnicos',
  cable_drop_meters: 'tecnicos',
  connectors_count: 'tecnicos',
  ssid_main: 'tecnicos',
  ssid_guest: 'tecnicos',
  wifi_password: 'tecnicos',
  nap_box: 'tecnicos',
  fiber_port: 'tecnicos',
  work_performed: 'tecnicos',
  auth_data_sharing: 'autorizaciones',
  auth_promotions: 'autorizaciones',
  auth_invoice: 'autorizaciones',
  auth_rights_letter: 'autorizaciones',
  auth_contract: 'autorizaciones',
  authorized_email: 'autorizaciones',
}

// ── Main component ───────────────────────────────────────────────────────────
export const ServiceOrdersPage = () => {
  const { profile } = useCurrentUser()
  const [serviceOrders, setServiceOrders] = useState<ServiceOrder[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [selectedOrder, setSelectedOrder] = useState<ServiceOrder | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [showSignaturePad, setShowSignaturePad] = useState(false)
  const [currentSigner, setCurrentSigner] = useState<'client' | 'technician'>('client')
  const [signatureWorkflowQueue, setSignatureWorkflowQueue] = useState<Array<'client' | 'technician'>>([])
  const [activeSection, setActiveSection] = useState<FormSection>('generales')
  const [sectionErrorMessage, setSectionErrorMessage] = useState<string | null>(null)
  const [orderToDelete, setOrderToDelete] = useState<ServiceOrder | null>(null)
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([])
  const [existingEvidenceUrls, setExistingEvidenceUrls] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 8

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [uploadedClientSignatureDataUrl, setUploadedClientSignatureDataUrl] = useState<string | null>(null)
  const pagedServiceOrders = useMemo(
    () => serviceOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [serviceOrders, page],
  )

  /** Solo citas pendientes para nueva OS. Al editar, se incluye la cita vinculada aunque ya esté completada. */
  const appointmentsForServiceOrderLink = useMemo(() => {
    const isPending = (status: Appointment['status']) =>
      status === 'scheduled' || status === 'in-progress'
    const pendingOnly = appointments.filter((a) => isPending(a.status))
    if (!selectedOrder) return pendingOnly
    const linked = appointments.find((a) => a.id === selectedOrder.appointment_id)
    if (!linked || pendingOnly.some((a) => a.id === linked.id)) return pendingOnly
    return [...pendingOnly, linked].sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
    )
  }, [appointments, selectedOrder])

  const form = useForm<ServiceOrderForm>({
    resolver: zodResolver(serviceOrderSchema),
    defaultValues: {
      appointment_id: '',
      title: '',
      description: '',
      service_type: 'instalacion_fibra',
      contract_type: 'comodato',
      payment_installation: 0,
      payment_monthly: 0,
      payment_insurance: 0,
      payment_total: 0,
      auth_data_sharing: false,
      auth_promotions: false,
      auth_invoice: false,
      auth_rights_letter: false,
      auth_contract: false,
    },
  })

  const selectedAppointmentId = form.watch('appointment_id')
  const selectedServiceType = form.watch('service_type')
  const installationDate = form.watch('installation_date')
  const paymentInstallation = form.watch('payment_installation') ?? 0
  const paymentMonthly = form.watch('payment_monthly') ?? 0
  const paymentInsurance = form.watch('payment_insurance') ?? 0

  // Auto-compute payment total
  useEffect(() => {
    form.setValue('payment_total', paymentInstallation + paymentMonthly + paymentInsurance)
  }, [paymentInstallation, paymentMonthly, paymentInsurance, form])

  // Auto-populate client email from appointment when appointment changes
  useEffect(() => {
    if (!selectedAppointmentId) return
    const appt = appointments.find(a => a.id === selectedAppointmentId)
    if (appt?.client_email) {
      form.setValue('client_email', appt.client_email)
      form.setValue('authorized_email', appt.client_email)
    }
  }, [selectedAppointmentId, appointments, form])

  // Keep authorization fields consistent with service type.
  useEffect(() => {
    if (selectedServiceType === 'soporte_fibra' || selectedServiceType === 'soporte_antena') {
      form.setValue('auth_invoice', false)
      form.setValue('auth_rights_letter', false)
      form.setValue('auth_contract', false)
      form.setValue('authorized_email', '')
    }
  }, [selectedServiceType, form])

  // Auto-fill commercial dates based on installation date calendar.
  useEffect(() => {
    if (!installationDate) return
    const day = new Date(`${installationDate}T00:00:00`).getDate()
    if (Number.isNaN(day)) return

    if (day >= 1 && day <= 10) {
      form.setValue('payment_day_start', 6)
      form.setValue('payment_day_end', 10)
      form.setValue('cut_day', 10)
      form.setValue('suspension_day', 10)
      form.setValue('suspension_time', '20:00')
      return
    }

    if (day >= 11 && day <= 20) {
      form.setValue('payment_day_start', 15)
      form.setValue('payment_day_end', 20)
      form.setValue('cut_day', 20)
      form.setValue('suspension_day', 20)
      form.setValue('suspension_time', '20:00')
      return
    }

    form.setValue('payment_day_start', 25)
    form.setValue('payment_day_end', 30)
    form.setValue('cut_day', 30)
    form.setValue('suspension_day', 30)
    form.setValue('suspension_time', '20:00')
  }, [installationDate, form])

  const loadData = useCallback(async () => {
    if (!profile) return
    setIsLoading(true)
    setError(null)
    try {
      const [orders, appts] = await Promise.all([fetchServiceOrders(), fetchAppointments()])
      setServiceOrders(orders)
      setPage(1)
      setAppointments(appts)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Error al cargar datos')
    } finally {
      setIsLoading(false)
    }
  }, [profile])

  useEffect(() => { void loadData() }, [loadData])

  if (!profile) return <p className="text-slate-300">Debes iniciar sesión.</p>
  if (!canAccessServiceOrders(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Órdenes de Servicio</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para acceder a las órdenes de servicio.</p>
      </section>
    )
  }

  // ── Form submission ──────────────────────────────────────────────────────
  const normalizePayload = (values: ServiceOrderForm) => {
    const isInstallation =
      values.service_type === 'instalacion_fibra' || values.service_type === 'instalacion_antena'

    return {
      ...values,
      contract_type: isInstallation ? values.contract_type : undefined,
      payment_installation: values.payment_installation ?? 0,
      payment_monthly: values.payment_monthly ?? 0,
      payment_insurance: values.payment_insurance ?? 0,
      payment_total: values.payment_total ?? 0,
      auth_data_sharing: values.auth_data_sharing ?? false,
      auth_promotions: values.auth_promotions ?? false,
      auth_invoice: values.auth_invoice ?? false,
      auth_rights_letter: values.auth_rights_letter ?? false,
      auth_contract: values.auth_contract ?? false,
    }
  }

  const syncPdfForOrder = async (
    order: ServiceOrder,
    options?: { openPdf?: boolean; successMessage?: string },
  ): Promise<ServiceOrder> => {
    const appt = appointments.find((a) => a.id === order.appointment_id)
    const clientName = appt?.client_name ?? '—'
    const clientPhone = appt?.client_phone ?? '—'
    const techName = profile.full_name

    const signatures = await fetchServiceOrderSignatures(order.id)
    const latestClientSignature = signatures.find((item) => item.signer_type === 'client')?.signature_data ?? null
    const latestTechnicianSignature = signatures.find((item) => item.signer_type === 'technician')?.signature_data ?? null

    const pdfBlob = await generateServiceOrderPdf(order, clientName, clientPhone, techName, {
      clientDataUrl: latestClientSignature,
      technicianDataUrl: latestTechnicianSignature,
    })
    const fileName = `${order.folio ?? order.id}.pdf`
    const pdfUrl = await uploadServiceOrderPDF(order.id, pdfBlob, fileName)
    const updatedWithPdf = await updateServiceOrder(order.id, { pdf_url: pdfUrl })

    setServiceOrders((prev) => prev.map((item) => (item.id === order.id ? updatedWithPdf : item)))
    if (selectedOrder?.id === order.id) {
      setSelectedOrder(updatedWithPdf)
    }
    if (options?.openPdf) {
      window.open(pdfUrl, '_blank')
    }
    if (options?.successMessage) {
      setMessage(options.successMessage)
    }

    return updatedWithPdf
  }

  const onSubmit = async (values: ServiceOrderForm) => {
    setIsSubmitting(true)
    setError(null)
    setMessage(null)
    try {
      const payload = normalizePayload(values)
      if (selectedOrder) {
        let updated = await updateServiceOrder(selectedOrder.id, payload)
        if (evidenceFiles.length > 0) {
          const uploadedUrls = await uploadServiceOrderEvidenceImages(selectedOrder.id, evidenceFiles)
          updated = await updateServiceOrder(selectedOrder.id, {
            evidence_photo_urls: [...existingEvidenceUrls, ...uploadedUrls],
          })
        }
        setServiceOrders(prev => prev.map(o => o.id === selectedOrder.id ? updated : o))
        setSelectedOrder(updated)
        setExistingEvidenceUrls(updated.evidence_photo_urls ?? [])
        setEvidenceFiles([])
        setMessage('Orden actualizada correctamente. Genera PDF para publicar cambios.')
      } else {
        const created = await createServiceOrder({
          ...payload,
          created_by_profile_id: profile.id,
        })
        let createdWithEvidence = created
        if (evidenceFiles.length > 0) {
          const uploadedUrls = await uploadServiceOrderEvidenceImages(created.id, evidenceFiles)
          createdWithEvidence = await updateServiceOrder(created.id, {
            evidence_photo_urls: uploadedUrls,
          })
        }
        const appt = appointments.find((a) => a.id === created.appointment_id)

        let finalOrder = createdWithEvidence
        try {
          finalOrder = await updateServiceOrder(createdWithEvidence.id, {
            status: 'completed',
          })
          if (appt) {
            await updateAppointment(appt.id, { status: 'completed' })
            setAppointments((prev) =>
              prev.map((item) => (item.id === appt.id ? { ...item, status: 'completed' } : item)),
            )
          }
        } catch (updateError) {
          console.error('No se pudo completar flujo de cierre de cita:', updateError)
        }

        setServiceOrders(prev => [finalOrder, ...prev])
        setPage(1)
        setMessage(`Orden ${finalOrder.folio ?? ''} creada. El PDF se generará al guardar firma.`)
        setShowCreateForm(false)
        form.reset()
        setEvidenceFiles([])
        setExistingEvidenceUrls([])
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Error al guardar')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleEdit = (order: ServiceOrder) => {
    setSelectedOrder(order)
    form.reset({
      appointment_id: order.appointment_id,
      title: order.title,
      description: order.description ?? '',
      service_type: order.service_type ?? undefined,
      contract_type: order.contract_type ?? undefined,
      installation_date: order.installation_date ?? '',
      client_address: order.client_address ?? '',
      client_email: order.client_email ?? '',
      plan_name: order.plan_name ?? '',
      plan_price: order.plan_price ?? undefined,
      payment_day_start: order.payment_day_start ?? undefined,
      payment_day_end: order.payment_day_end ?? undefined,
      cut_day: order.cut_day ?? undefined,
      suspension_day: order.suspension_day ?? undefined,
      suspension_time: order.suspension_time ?? '',
      payment_installation: order.payment_installation,
      payment_monthly: order.payment_monthly,
      payment_insurance: order.payment_insurance,
      payment_other_concept: order.payment_other_concept ?? '',
      payment_total: order.payment_total,
      ip_address: order.ip_address ?? '',
      replaced_equipment: order.replaced_equipment ?? '',
      onu_model: order.onu_model ?? '',
      onu_serial: order.onu_serial ?? '',
      onu_mac: order.onu_mac ?? '',
      signal_strength: order.signal_strength ?? undefined,
      cable_drop_meters: order.cable_drop_meters ?? undefined,
      connectors_count: order.connectors_count ?? undefined,
      ssid_main: order.ssid_main ?? '',
      ssid_guest: order.ssid_guest ?? '',
      wifi_password: order.wifi_password ?? '',
      nap_box: order.nap_box ?? '',
      fiber_port: order.fiber_port ?? '',
      work_performed: order.work_performed ?? '',
      auth_data_sharing: order.auth_data_sharing,
      auth_promotions: order.auth_promotions,
      auth_invoice: order.auth_invoice,
      auth_rights_letter: order.auth_rights_letter,
      auth_contract: order.auth_contract,
      authorized_email: order.authorized_email ?? '',
    })
    setExistingEvidenceUrls(order.evidence_photo_urls ?? [])
    setEvidenceFiles([])
    setShowCreateForm(true)
    setActiveSection('generales')
  }

  const handleComplete = async (order: ServiceOrder) => {
    try {
      const updated = await updateServiceOrder(order.id, { status: 'completed' })
      setServiceOrders(prev => prev.map(o => o.id === order.id ? updated : o))
      setMessage('Orden marcada como completada')
    } catch {
      setError('Error al completar la orden')
    }
  }

  const handlePublish = async (order: ServiceOrder) => {
    if (!order.client_signature_url || !order.technician_signature_url) {
      setError('Para publicar, primero debes capturar firma de cliente y técnico.')
      return
    }
    try {
      const signed = await updateServiceOrder(order.id, { status: 'signed' })
      await syncPdfForOrder(signed, {
        openPdf: true,
        successMessage: 'Orden publicada correctamente. PDF final actualizado.',
      })
    } catch {
      setError('No se pudo publicar la orden')
    }
  }

  const requestDeleteOrder = (order: ServiceOrder) => {
    setOrderToDelete(order)
  }

  const handleDeleteOrder = async () => {
    if (!orderToDelete) return
    try {
      await deleteServiceOrder(orderToDelete.id)
      setServiceOrders((prev) => prev.filter((item) => item.id !== orderToDelete.id))
      setMessage(`Orden eliminada: ${orderToDelete.folio ?? orderToDelete.id}`)
      setOrderToDelete(null)
    } catch {
      setError('No se pudo eliminar la orden')
    }
  }

  const startSignatureWorkflow = (order: ServiceOrder) => {
    const queue: Array<'client' | 'technician'> = []
    if (!order.client_signature_url) queue.push('client')
    if (!order.technician_signature_url) queue.push('technician')
    if (queue.length === 0) {
      setMessage('Ambas firmas ya están registradas.')
      return
    }
    setSelectedOrder(order)
    setSignatureWorkflowQueue(queue)
    setCurrentSigner(queue[0])
    setShowSignaturePad(true)
  }

  const isCanvasBlank = (canvas: HTMLCanvasElement): boolean => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return true
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0) return false
    }
    return true
  }

  const saveSignature = async () => {
    if (!canvasRef.current || !selectedOrder) return
    const canvas = canvasRef.current
    const canvasIsBlank = isCanvasBlank(canvas)
    const signatureData = uploadedClientSignatureDataUrl ?? (canvasIsBlank ? null : canvas.toDataURL('image/png'))
    if (!signatureData) {
      setError('Agrega una firma dibujando en el recuadro o subiendo una imagen.')
      return
    }
    try {
      const signatureUrl = await uploadSignatureImage(selectedOrder.id, signatureData, currentSigner)
      await createServiceOrderSignature({
        service_order_id: selectedOrder.id,
        signer_type: currentSigner,
        signature_data: signatureData,
      })
      const updateField = currentSigner === 'client' ? 'client_signature_url' : 'technician_signature_url'
      const updated = await updateServiceOrder(selectedOrder.id, {
        [updateField]: signatureUrl,
        status: selectedOrder.status === 'draft' ? 'in-progress' : selectedOrder.status,
      })
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
      setUploadedClientSignatureDataUrl(null)
      setServiceOrders(prev => prev.map(o => o.id === selectedOrder.id ? updated : o))
      setSelectedOrder(updated)

      if (signatureWorkflowQueue.length > 1) {
        const nextQueue = signatureWorkflowQueue.slice(1)
        setSignatureWorkflowQueue(nextQueue)
        setCurrentSigner(nextQueue[0])
        setMessage(`Firma de ${currentSigner === 'client' ? 'cliente' : 'técnico'} guardada. Continúa con la siguiente firma.`)
      } else {
        setSignatureWorkflowQueue([])
        setShowSignaturePad(false)
        setMessage(`Flujo de firmas completado. Firma de ${currentSigner === 'client' ? 'cliente' : 'técnico'} guardada.`)
      }
    } catch {
      setError('Error al guardar la firma')
    }
  }

  const generatePDF = async (order: ServiceOrder) => {
    try {
      await syncPdfForOrder(order, { openPdf: true, successMessage: 'PDF generado y subido correctamente' })
    } catch {
      setError('Error al generar el PDF')
    }
  }

  const buildWhatsAppUrl = (order: ServiceOrder) => {
    const appt = appointments.find((a) => a.id === order.appointment_id)
    const rawPhone = appt?.client_phone ?? ''
    const phone = rawPhone.replace(/[^\d]/g, '')
    if (!phone || !order.pdf_url) return null
    const messageText = `Orden de servicio ${order.folio ?? order.id}\nDescarga: ${order.pdf_url}`
    return `https://wa.me/${phone}?text=${encodeURIComponent(messageText)}`
  }

  // ── Drawing ──────────────────────────────────────────────────────────────
  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setIsDrawing(true)
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    canvas.setPointerCapture(e.pointerId)
    const rect = canvas.getBoundingClientRect()
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top)
    setUploadedClientSignatureDataUrl(null)
  }

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rect = canvas.getBoundingClientRect()
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top)
    ctx.stroke()
  }

  const stopDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (canvas?.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId)
    }
    setIsDrawing(false)
  }

  const handleClientSignatureImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = String(reader.result ?? '')
      if (!dataUrl.startsWith('data:image/')) {
        setError('Selecciona una imagen válida para la firma del cliente.')
        return
      }
      setUploadedClientSignatureDataUrl(dataUrl)

      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const img = new Image()
      img.onload = () => {
        const padding = 8
        const maxW = canvas.width - padding * 2
        const maxH = canvas.height - padding * 2
        const ratio = Math.min(maxW / img.width, maxH / img.height)
        const drawW = img.width * ratio
        const drawH = img.height * ratio
        const x = (canvas.width - drawW) / 2
        const y = (canvas.height - drawH) / 2
        ctx.drawImage(img, x, y, drawW, drawH)
      }
      img.src = dataUrl
      setMessage('Imagen de firma cargada. Puedes guardar directamente o ajustar dibujando encima.')
      setError(null)
    }
    reader.readAsDataURL(file)
  }

  // ── Render form sections ──────────────────────────────────────────────────
  const selectedAppt = appointments.find(a => a.id === selectedAppointmentId)
  const isInstallationService = selectedServiceType === 'instalacion_fibra' || selectedServiceType === 'instalacion_antena'
  const isSupportService = selectedServiceType === 'soporte_fibra' || selectedServiceType === 'soporte_antena'
  const isFiberService = selectedServiceType === 'instalacion_fibra' || selectedServiceType === 'soporte_fibra'
  const isAntennaService = selectedServiceType === 'instalacion_antena' || selectedServiceType === 'soporte_antena'

  const getRequiredFieldsForSection = (section: FormSection): (keyof ServiceOrderForm)[] => {
    if (section === 'generales') {
      const dynamicFields = [...REQUIRED_FIELDS_BY_SECTION.generales]
      if (isInstallationService) {
        dynamicFields.push('contract_type')
      }
      return dynamicFields
    }
    if (section === 'cliente') {
      return isInstallationService ? REQUIRED_FIELDS_BY_SECTION.cliente : []
    }
    if (section === 'comerciales') {
      return isInstallationService ? REQUIRED_FIELDS_BY_SECTION.comerciales : []
    }
    if (section === 'pagos') {
      return isInstallationService ? REQUIRED_FIELDS_BY_SECTION.pagos : []
    }
    if (section !== 'tecnicos' && section !== 'autorizaciones') return REQUIRED_FIELDS_BY_SECTION[section]
    if (section === 'tecnicos') {
      const dynamicFields = [...REQUIRED_FIELDS_BY_SECTION.tecnicos]
      if (isFiberService) {
        dynamicFields.push('nap_box', 'fiber_port')
      }
      return dynamicFields
    }
    if (section === 'autorizaciones') {
      return isInstallationService ? REQUIRED_FIELDS_BY_SECTION.autorizaciones : []
    }
    return []
  }

  const validateSection = async (section: FormSection): Promise<boolean> => {
    const fields = getRequiredFieldsForSection(section)
    if (fields.length === 0) return true
    const isValid = await form.trigger(fields)
    if (!isValid) {
      const missingLabels = fields
        .filter((field) => {
          const fieldState = form.getFieldState(field, form.formState)
          return Boolean(fieldState.error)
        })
        .map((field) => FIELD_LABELS[field] ?? String(field))
      setSectionErrorMessage(
        missingLabels.length > 0
          ? `Completa estos campos en "${SECTIONS.find((s) => s.id === section)?.label}": ${missingLabels.join(', ')}.`
          : `Completa los campos obligatorios en "${SECTIONS.find((s) => s.id === section)?.label}".`,
      )
    } else {
      setSectionErrorMessage(null)
    }
    return isValid
  }

  const getSectionErrorCount = (section: FormSection): number => {
    const sectionFields = getRequiredFieldsForSection(section)
    return sectionFields.filter((field) => Boolean(form.formState.errors[field])).length
  }

  const renderSectionContent = () => {
    switch (activeSection) {
      case 'generales':
        return (
          <div className="space-y-4">
            <Field label="Cita vinculada" required error={form.formState.errors.appointment_id?.message}>
              <p className="mb-1 text-xs text-slate-500">
                Solo citas pendientes o en proceso. Las completadas o canceladas no se listan para una orden nueva.
              </p>
              <select className={inputCls} {...form.register('appointment_id')}>
                <option value="">Selecciona una cita</option>
                {appointmentsForServiceOrderLink.map(apt => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title} — {apt.client_name} ({new Date(apt.scheduled_at).toLocaleDateString('es-MX')})
                  </option>
                ))}
              </select>
            </Field>
            {appointments.length === 0 ? (
              <div className="rounded border border-amber-700 bg-amber-900/20 px-3 py-2 text-xs text-amber-200">
                No hay citas disponibles para vincular. Primero crea una cita en Agenda.
                <Link
                  to="/appointments/new"
                  className="ml-2 font-semibold text-amber-100 underline hover:text-white"
                >
                  Crear cita ahora
                </Link>
              </div>
            ) : appointmentsForServiceOrderLink.length === 0 ? (
              <div className="rounded border border-amber-700 bg-amber-900/20 px-3 py-2 text-xs text-amber-200">
                No hay citas pendientes para vincular. Las citas ya completadas o canceladas no aparecen aquí.
                <Link
                  to="/agenda"
                  className="ml-2 font-semibold text-amber-100 underline hover:text-white"
                >
                  Ver agenda
                </Link>
              </div>
            ) : null}

            {selectedAppt && (
              <p className="rounded bg-indigo-900/30 px-3 py-2 text-xs text-indigo-300">
                Cliente: {selectedAppt.client_name} · Tel: {selectedAppt.client_phone ?? '—'}
              </p>
            )}

            <Field label="Título de la orden" required error={form.formState.errors.title?.message}>
              <input className={inputCls} placeholder="Ej. Instalación fibra Jorge Alvarado" {...form.register('title')} />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Tipo de servicio" required>
                <select className={inputCls} {...form.register('service_type')}>
                  <option value="instalacion_fibra">Instalación Fibra</option>
                  <option value="instalacion_antena">Instalación Antena</option>
                  <option value="soporte_fibra">Soporte Fibra</option>
                  <option value="soporte_antena">Soporte Antena</option>
                  <option value="retiro">Retiro de Equipo</option>
                  <option value="cambio_equipo">Cambio de Equipo</option>
                  <option value="otro">Otro</option>
                </select>
              </Field>

              {isInstallationService ? (
                <Field label="Tipo de contrato" required>
                  <select className={inputCls} {...form.register('contract_type')}>
                    <option value="comodato">Comodato</option>
                    <option value="venta">Venta</option>
                    <option value="otro">Otro</option>
                  </select>
                </Field>
              ) : null}
            </div>

            <Field label="Fecha" required>
              <input type="date" className={dateInputCls} {...form.register('installation_date')} />
            </Field>

            <Field label="Descripción / observaciones generales">
              <textarea className={inputCls} rows={3} {...form.register('description')} />
            </Field>
          </div>
        )

      case 'cliente':
        return (
          <div className="space-y-4">
            {selectedAppt && (
              <div className="rounded border border-slate-700 bg-slate-950 p-3 text-sm text-slate-300">
                <p><span className="text-slate-500">Nombre:</span> {selectedAppt.client_name}</p>
                <p><span className="text-slate-500">Teléfono:</span> {selectedAppt.client_phone ?? '—'}</p>
              </div>
            )}

            <Field label="Domicilio del cliente" required={isInstallationService}>
              <input className={inputCls} placeholder="Ej. Leandro Valle S/N" {...form.register('client_address')} />
            </Field>

            <Field label="Correo del cliente" error={form.formState.errors.client_email?.message}>
              <input type="email" className={inputCls} placeholder="correo@ejemplo.com" {...form.register('client_email')} />
            </Field>
          </div>
        )

      case 'comerciales':
        return (
          <div className="space-y-4">
            {isInstallationService ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Plan contratado" required>
                    <input className={inputCls} placeholder="Ej. $390 por 25 mg" {...form.register('plan_name')} />
                  </Field>
                  <Field label="Precio del plan ($)" required>
                    <input type="number" step="0.01" className={inputCls} {...form.register('plan_price', { valueAsNumber: true })} />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Día de pago (inicio)" required>
                    <input type="number" min={1} max={31} className={inputCls} placeholder="25" {...form.register('payment_day_start', { valueAsNumber: true })} />
                  </Field>
                  <Field label="Día de pago (fin)" required>
                    <input type="number" min={1} max={31} className={inputCls} placeholder="30" {...form.register('payment_day_end', { valueAsNumber: true })} />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Día de corte" required>
                    <input type="number" min={1} max={31} className={inputCls} placeholder="30" {...form.register('cut_day', { valueAsNumber: true })} />
                  </Field>
                  <Field label="Día de suspensión" required>
                    <input type="number" min={1} max={31} className={inputCls} placeholder="30" {...form.register('suspension_day', { valueAsNumber: true })} />
                  </Field>
                </div>

                <Field label="Hora de suspensión" required>
                  <input className={inputCls} placeholder="Ej. 20:00" {...form.register('suspension_time')} />
                </Field>
              </>
            ) : (
              <div className="rounded border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-400">
                Para servicios que no son instalación, no se requieren datos comerciales de plan ni fechas de corte/suspensión.
              </div>
            )}
          </div>
        )

      case 'pagos':
        return (
          <div className="space-y-4">
            {isInstallationService ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Pago instalación ($)" required>
                  <input type="number" step="0.01" min={0} className={inputCls} {...form.register('payment_installation', { valueAsNumber: true })} />
                </Field>
                <Field label="Mensualidad ($)" required>
                  <input type="number" step="0.01" min={0} className={inputCls} {...form.register('payment_monthly', { valueAsNumber: true })} />
                </Field>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Mensualidad ($)">
                  <input type="number" step="0.01" min={0} className={inputCls} {...form.register('payment_monthly', { valueAsNumber: true })} />
                </Field>
                <Field label="Otro concepto ($)">
                  <input type="number" step="0.01" min={0} className={inputCls} {...form.register('payment_installation', { valueAsNumber: true })} />
                </Field>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Seguro de equipo ($)">
                <input type="number" step="0.01" min={0} className={inputCls} {...form.register('payment_insurance', { valueAsNumber: true })} />
              </Field>
              <Field label="Descripción del otro concepto">
                <input className={inputCls} placeholder="Ej. Reconfiguración, reconexión, visita extra..." {...form.register('payment_other_concept')} />
              </Field>
            </div>

            {isInstallationService ? (
              <div className="rounded border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-400">
                Si no se cobró otro concepto, deja ese campo en 0 y sin descripción.
              </div>
            ) : (
              <div className="rounded border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-400">
                En soporte, captura mensualidad/seguro y, si aplica, el monto y la descripción del otro concepto.
              </div>
            )}

            {paymentInsurance > 0 ? (
              <div className="rounded border border-amber-700 bg-amber-900/20 p-4 text-sm text-amber-100">
                <p className="font-semibold text-amber-200">Condiciones del seguro de equipo</p>
                <p className="mt-2 leading-relaxed">{INSURANCE_TERMS_TEXT}</p>
              </div>
            ) : null}

            <div className="rounded border border-indigo-800 bg-indigo-900/20 p-4">
              <p className="text-sm text-indigo-300">Total pagado</p>
              <p className="text-2xl font-bold text-indigo-100">
                ${(form.watch('payment_total') ?? 0).toFixed(2)}
              </p>
            </div>
          </div>
        )

      case 'tecnicos':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="IP asignada">
                <input className={inputCls} placeholder="192.168.x.x" {...form.register('ip_address')} />
              </Field>
              <Field label="Equipo reemplazado">
                <input className={inputCls} placeholder="Modelo/serie del equipo anterior" {...form.register('replaced_equipment')} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={isAntennaService ? 'Modelo antena/CPE' : 'Modelo ONU'} required>
                <input className={inputCls} placeholder="Ej. HUAWEI" {...form.register('onu_model')} />
              </Field>
              <Field label="Serie de modem" required>
                <input className={inputCls} {...form.register('onu_serial')} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={isAntennaService ? 'MAC antena/CPE' : 'MAC ONU'} required>
                <input className={inputCls} placeholder="XX:XX:XX:XX:XX:XX" {...form.register('onu_mac')} />
              </Field>
              <Field label="Potencia (dBm)" required>
                <input type="number" step="0.01" className={inputCls} placeholder="Ej. -18.29" {...form.register('signal_strength', { valueAsNumber: true })} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={isAntennaService ? 'Cable UTP (metros)' : 'Cable Drop (metros)'} required>
                <input type="number" min={0} className={inputCls} {...form.register('cable_drop_meters', { valueAsNumber: true })} />
              </Field>
              <Field label="Conectores" required>
                <input type="number" min={0} className={inputCls} {...form.register('connectors_count', { valueAsNumber: true })} />
              </Field>
            </div>

            {(isFiberService || isAntennaService || !selectedServiceType) ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="SSID principal">
                  <input className={inputCls} placeholder="CIBERZION-XXXX" {...form.register('ssid_main')} />
                </Field>
                <Field label="SSID invitados">
                  <input className={inputCls} {...form.register('ssid_guest')} />
                </Field>
              </div>
            ) : null}

            {(isFiberService || isAntennaService || !selectedServiceType) ? (
              <Field label="Contraseña WiFi">
                <input className={inputCls} {...form.register('wifi_password')} />
              </Field>
            ) : null}

            {isFiberService ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Caja NAP" required>
                  <input className={inputCls} placeholder="Ej. NAP.3.T.H3" {...form.register('nap_box')} />
                </Field>
                <Field label="Hilo / Puerto" required>
                  <input className={inputCls} placeholder="Ej. PUERTO 6" {...form.register('fiber_port')} />
                </Field>
              </div>
            ) : null}

            {isAntennaService ? (
              <div className="rounded border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-400">
                Servicio antena: se ocultan campos exclusivos de fibra (NAP y puerto).
              </div>
            ) : null}

            <Field label="Observaciones técnicas">
              <textarea className={inputCls} rows={3} {...form.register('work_performed')} />
            </Field>
          </div>
        )

      case 'autorizaciones':
        return (
          <div className="space-y-5">
            <p className="text-xs leading-relaxed text-slate-400">
              El suscriptor autoriza los siguientes puntos conforme a los términos del contrato de adhesión con CiberZion.
            </p>

            {[
              { key: 'auth_data_sharing' as const, label: 'Autoriza que su información sea cedida o transmitida a terceros con fines mercadotécnicos o publicitarios.' },
              { key: 'auth_promotions' as const, label: 'Autoriza recibir llamadas de promociones de servicios o paquetes.' },
              ...(isInstallationService
                ? [
                    { key: 'auth_invoice' as const, label: 'Autoriza recibir por correo: Factura, Carta de Derechos mínimos, Contrato de Adhesión.' },
                    { key: 'auth_rights_letter' as const, label: 'Autoriza la carta de derechos mínimos del usuario.' },
                    { key: 'auth_contract' as const, label: 'Autoriza el contrato de adhesión.' },
                  ]
                : []),
            ].map(({ key, label }) => (
              <label key={key} className="flex items-start gap-3 cursor-pointer text-sm text-slate-300">
                <input type="checkbox" className={`${checkCls} mt-0.5`} {...form.register(key)} />
                <span>{label}</span>
              </label>
            ))}

            {isInstallationService ? (
              <Field label="Correo electrónico autorizado" required error={form.formState.errors.authorized_email?.message}>
                <input type="email" className={inputCls} placeholder="correo@ejemplo.com" {...form.register('authorized_email')} />
              </Field>
            ) : null}

            {isSupportService ? (
              <div className="rounded border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-400">
                En soporte solo se solicitan autorizaciones de uso de información y llamadas/promociones.
              </div>
            ) : null}
          </div>
        )
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Órdenes de Servicio</h2>
        <p className="mt-2 text-sm text-slate-400">Crea y gestiona órdenes de servicio con formato OS-XXXXXX de CiberZion.</p>
      </div>

      {error && (
        <div className="rounded border border-red-800 bg-red-900/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}
      {sectionErrorMessage && (
        <div className="rounded border border-amber-800 bg-amber-900/30 px-4 py-3 text-sm text-amber-200">
          {sectionErrorMessage}
        </div>
      )}
      {message && (
        <div className="rounded border border-emerald-800 bg-emerald-900/30 px-4 py-3 text-sm text-emerald-300">
          {message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        {/* ── Left: Form ── */}
        <div className="space-y-4">
          {canCreateServiceOrder(profile.role) && (
            <button
              onClick={() => {
                setSelectedOrder(null)
                setShowCreateForm(!showCreateForm)
                form.reset()
                setEvidenceFiles([])
                setExistingEvidenceUrls([])
                setActiveSection('generales')
              }}
              className="w-full rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500"
            >
              {showCreateForm && !selectedOrder ? 'Cancelar' : '+ Nueva Orden de Servicio'}
            </button>
          )}

          {showCreateForm && (
            <form
              className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
              onSubmit={form.handleSubmit(onSubmit, (invalidErrors) => {
                const firstField = Object.keys(invalidErrors)[0] as keyof ServiceOrderForm | undefined
                if (firstField) {
                  const section = FIELD_SECTION_MAP[firstField]
                  if (section) setActiveSection(section)
                }
                setSectionErrorMessage('Hay campos obligatorios pendientes. Revisa los mensajes debajo de cada campo.')
              })}
            >
              <h3 className="text-lg font-semibold text-slate-100">
                {selectedOrder ? `Editando ${selectedOrder.folio ?? 'orden'}` : 'Nueva Orden de Servicio'}
              </h3>

              {/* Section tabs */}
              <div className="flex flex-wrap gap-1">
                {SECTIONS.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(s.id)
                      setSectionErrorMessage(null)
                    }}
                    className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                      activeSection === s.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {s.label}
                    {getSectionErrorCount(s.id) > 0 ? (
                      <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {getSectionErrorCount(s.id)}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              <div className="min-h-[280px]">
                {renderSectionContent()}
              </div>

              <div className="rounded border border-slate-700 bg-slate-950/50 p-3">
                <label className="block space-y-1 text-sm">
                  <span>Evidencias fotográficas (opcional)</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? [])
                      setEvidenceFiles(files)
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
                  />
                </label>
                {existingEvidenceUrls.length > 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    Evidencias ya guardadas: {existingEvidenceUrls.length}
                  </p>
                ) : null}
                {evidenceFiles.length > 0 ? (
                  <p className="mt-1 text-xs text-slate-400">
                    Nuevas fotos a subir: {evidenceFiles.length}
                  </p>
                ) : null}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const idx = SECTIONS.findIndex(s => s.id === activeSection)
                    if (idx > 0) setActiveSection(SECTIONS[idx - 1].id)
                  }}
                  disabled={activeSection === SECTIONS[0].id}
                  className="flex-1 rounded bg-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-600 disabled:opacity-30"
                >
                  ← Anterior
                </button>

                {activeSection !== SECTIONS[SECTIONS.length - 1].id ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const canContinue = await validateSection(activeSection)
                      if (!canContinue) return
                      const idx = SECTIONS.findIndex(s => s.id === activeSection)
                      setActiveSection(SECTIONS[idx + 1].id)
                    }}
                    className="flex-1 rounded bg-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-600"
                  >
                    Siguiente →
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 rounded bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {isSubmitting ? 'Guardando...' : selectedOrder ? 'Actualizar' : 'Crear Orden'}
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Signature pad */}
          {showSignaturePad && (
            <div className="rounded border border-slate-800 bg-slate-900 p-6">
              <h3 className="text-lg font-semibold text-slate-100">
                Firma del {currentSigner === 'client' ? 'cliente' : 'técnico'}
              </h3>
              <p className="mt-1 text-xs text-slate-400">Dibuja la firma con el mouse o dedo</p>
              <canvas
                ref={canvasRef}
                width={380}
                height={180}
                className="mt-4 w-full max-w-[380px] touch-none rounded border border-slate-700 bg-white"
                onPointerDown={startDrawing}
                onPointerMove={draw}
                onPointerUp={stopDrawing}
                onPointerLeave={stopDrawing}
                onPointerCancel={stopDrawing}
              />
              {currentSigner === 'client' ? (
                <label className="mt-3 block text-xs text-slate-300">
                  O subir firma del cliente (imagen)
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleClientSignatureImageUpload}
                    className="mt-1 block w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                  />
                </label>
              ) : null}
              <div className="mt-4 flex gap-2">
                <button
                  onClick={saveSignature}
                  className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
                >
                  Guardar firma
                </button>
                <button
                  onClick={() => {
                    const ctx = canvasRef.current?.getContext('2d')
                    ctx?.clearRect(0, 0, 380, 180)
                    setUploadedClientSignatureDataUrl(null)
                  }}
                  className="rounded bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-600"
                >
                  Limpiar
                </button>
                <button
                  onClick={() => setShowSignaturePad(false)}
                  className="rounded bg-slate-600 px-4 py-2 text-sm font-medium text-white hover:bg-slate-500"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Right: Orders list ── */}
        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-xl font-semibold text-slate-100">Órdenes</h3>

          {isLoading ? (
            <p className="mt-4 text-slate-400">Cargando órdenes…</p>
          ) : serviceOrders.length === 0 ? (
            <p className="mt-4 text-slate-400">Sin órdenes de servicio.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {pagedServiceOrders.map(order => {
                const appt = appointments.find(a => a.id === order.appointment_id)
                const hasBothSignatures = Boolean(order.client_signature_url && order.technician_signature_url)
                const isPublished = order.status === 'signed'
                const publicationStageLabel = isPublished
                  ? 'Publicada'
                  : hasBothSignatures
                    ? 'Lista para publicar'
                    : 'Pendiente de firmas'
                return (
                  <div key={order.id} className="rounded border border-slate-700 bg-slate-950 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {order.folio && (
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-300">
                              {order.folio}
                            </span>
                          )}
                          <span className={`rounded px-2 py-0.5 text-xs font-medium text-white ${STATUS_COLORS[order.status] ?? 'bg-slate-600'}`}>
                            {STATUS_LABELS[order.status] ?? order.status}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${
                              isPublished
                                ? 'bg-blue-900/40 text-blue-200'
                                : hasBothSignatures
                                  ? 'bg-fuchsia-900/40 text-fuchsia-200'
                                  : 'bg-amber-900/40 text-amber-200'
                            }`}
                          >
                            {publicationStageLabel}
                          </span>
                          {order.service_type && (
                            <span className="text-xs text-slate-500">
                              {SERVICE_TYPE_LABELS[order.service_type]}
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 font-semibold text-slate-100 truncate">{order.title}</h4>
                        {appt && (
                          <p className="text-xs text-slate-400">
                            {appt.client_name} · {new Date(appt.scheduled_at).toLocaleDateString('es-MX')}
                          </p>
                        )}
                        {order.payment_total > 0 && (
                          <p className="text-xs text-emerald-400 mt-0.5">Total: ${order.payment_total.toFixed(2)}</p>
                        )}
                      </div>

                      <div className="flex flex-row flex-wrap gap-1.5 sm:w-auto sm:flex-col sm:gap-1.5">
                        {canManageServiceOrders(profile.role) && !isPublished && (
                          <>
                            <button
                              onClick={() => handleEdit(order)}
                              className="rounded bg-blue-700 px-3 py-1 text-xs font-medium text-white hover:bg-blue-600"
                            >
                              Editar
                            </button>
                            {order.status === 'draft' && (
                              <button
                                onClick={() => handleComplete(order)}
                                className="rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-600"
                              >
                                Completar
                              </button>
                            )}
                            {hasBothSignatures ? (
                              <button
                                onClick={() => void handlePublish(order)}
                                className="rounded bg-fuchsia-700 px-3 py-1 text-xs font-medium text-white hover:bg-fuchsia-600"
                              >
                                Publicar
                              </button>
                            ) : (
                              <button
                                onClick={() => generatePDF(order)}
                                className="rounded bg-purple-700 px-3 py-1 text-xs font-medium text-white hover:bg-purple-600"
                              >
                                PDF
                              </button>
                            )}
                          </>
                        )}
                        {canDeleteServiceOrders(profile.role) ? (
                          <button
                            onClick={() => requestDeleteOrder(order)}
                            className="rounded bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-600"
                            title="Eliminar orden"
                          >
                            🗑
                          </button>
                        ) : null}
                        {order.pdf_url && buildWhatsAppUrl(order) ? (
                          <button
                            onClick={() => {
                              const waUrl = buildWhatsAppUrl(order)
                              if (waUrl) window.open(waUrl, '_blank')
                            }}
                            className="rounded bg-green-700 px-3 py-1 text-xs font-medium text-white hover:bg-green-600"
                          >
                            Enviar WhatsApp
                          </button>
                        ) : null}
                        {!isPublished ? (
                          <button
                            onClick={() => startSignatureWorkflow(order)}
                            className="rounded bg-orange-700 px-3 py-1 text-xs font-medium text-white hover:bg-orange-600"
                          >
                            Flujo firmas
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {order.pdf_url && (
                      <div className="mt-2 flex items-center gap-3 border-t border-slate-800 pt-2">
                        <a
                          href={order.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-400 hover:text-blue-300"
                        >
                          Ver PDF →
                        </a>
                        <a
                          href={order.pdf_url}
                          download={`${order.folio ?? order.id}.pdf`}
                          className="text-xs text-emerald-400 hover:text-emerald-300"
                        >
                          Descargar PDF
                        </a>
                      </div>
                    )}
                  </div>
                )
              })}
              <Pagination
                page={page}
                totalItems={serviceOrders.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </div>
      {orderToDelete && canDeleteServiceOrders(profile.role) ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Eliminar orden</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Eliminar la orden <span className="font-semibold text-slate-100">{orderToDelete.folio ?? orderToDelete.id}</span>?
            </p>
            <p className="mt-1 text-xs text-red-300">Esta acción no se puede deshacer.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteOrder()}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

