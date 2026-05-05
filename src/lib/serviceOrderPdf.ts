import jsPDF from 'jspdf'
import type { ServiceOrder } from '../types'

const SERVICE_TYPE_LABELS: Record<string, string> = {
  instalacion_fibra: 'Instalación Fibra',
  instalacion_antena: 'Instalación Antena',
  soporte_fibra: 'Soporte Fibra',
  soporte_antena: 'Soporte Antena',
  retiro: 'Retiro de Equipo',
  cambio_equipo: 'Cambio de Equipo',
  otro: 'Otro',
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  comodato: 'Comodato',
  venta: 'Venta',
  otro: 'Otro',
}

function fmt(value: string | number | null | undefined, fallback = ''): string {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function yesNo(value: boolean | null | undefined): string {
  return value ? 'Sí' : 'No'
}

function money(value: number | null | undefined): string {
  return `$${Number(value ?? 0).toFixed(2)}`
}

/**
 * Generates a CiberZion service-order PDF matching the OS-XXXXXX format.
 * Returns a Blob ready for upload to Supabase Storage.
 */
export async function generateServiceOrderPdf(
  order: ServiceOrder,
  clientName: string,
  clientPhone: string,
  technicianName: string,
  signatureOverrides?: {
    clientDataUrl?: string | null
    technicianDataUrl?: string | null
  },
): Promise<Blob> {
  const imageUrlToDataUrl = async (url: string): Promise<string | null> => {
    try {
      const response = await fetch(url)
      if (!response.ok) return null
      const blob = await response.blob()
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onloadend = () => resolve(String(reader.result))
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
    } catch {
      return null
    }
  }
  const imageFormatFromDataUrl = (dataUrl: string): 'PNG' | 'JPEG' =>
    dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG'

  const isInstallationService =
    order.service_type === 'instalacion_fibra' || order.service_type === 'instalacion_antena'

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 14
  const contentW = pageW - margin * 2
  const colGap = 6
  const colW = (contentW - colGap) / 2
  const col1X = margin
  const col2X = margin + colW + colGap
  let y = 14

  const ensureSpace = (requiredHeight: number) => {
    if (y + requiredHeight <= pageH - margin) return
    doc.addPage()
    y = 14
  }

  // ── Header ───────────────────────────────────────────────────────────────
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text('ORDEN DE SERVICIO', pageW / 2, y, { align: 'center' })
  y += 6
  doc.setFontSize(11)
  doc.text('CIBERZION', pageW / 2, y, { align: 'center' })
  y += 5
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.text(
    'CARRETERA LIBRE A CHILTEPEC SN, OJO DE AGUA, CP 51674, TEXCALTITLÁN, ESTADO DE MÉXICO, MÉXICO',
    pageW / 2, y, { align: 'center' },
  )
  y += 4
  doc.text('WhatsApp: 7223226904 | Tel: 7222850215 | www.ciberzion.com', pageW / 2, y, { align: 'center' })
  y += 6

  // ── Section helper ────────────────────────────────────────────────────────
  const drawSectionHeader = (title: string) => {
    ensureSpace(8)
    doc.setFillColor(30, 41, 59) // slate-800
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.rect(margin, y, contentW, 5, 'F')
    doc.text(title, margin + 2, y + 3.5)
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')
    y += 6
  }

  const drawField = (x: number, label: string, value: string) => {
    const labelText = `${label}:`
    const safeValue = fmt(value, '—')
    const maxTextW = colW - 2
    const wrapped = doc.splitTextToSize(safeValue, maxTextW)
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    doc.text(labelText, x, y)
    doc.setFont('helvetica', 'normal')
    doc.text(wrapped, x, y + 3.5)
    return 5 + wrapped.length * 3.5
  }

  const drawTwoCol = (leftLabel: string, leftValue: string, rightLabel: string, rightValue: string) => {
    ensureSpace(16)
    const leftHeight = drawField(col1X, leftLabel, leftValue)
    const rightHeight = drawField(col2X, rightLabel, rightValue)
    y += Math.max(leftHeight, rightHeight) + 1
  }

  const drawOneCol = (label: string, value: string) => {
    ensureSpace(16)
    const labelText = `${label}:`
    const safeValue = fmt(value, '—')
    const wrapped = doc.splitTextToSize(safeValue, contentW)
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    doc.text(labelText, margin, y)
    doc.setFont('helvetica', 'normal')
    doc.text(wrapped, margin, y + 3.5)
    y += 6 + wrapped.length * 3.5
  }

  const drawParagraph = (text: string) => {
    const lines = doc.splitTextToSize(text, contentW)
    ensureSpace(lines.length * 3.5 + 2)
    doc.setFontSize(7.5)
    doc.setFont('helvetica', 'normal')
    doc.text(lines, margin, y)
    y += lines.length * 3.5 + 1.5
  }

  // ── DATOS GENERALES ───────────────────────────────────────────────────────
  drawSectionHeader('DATOS GENERALES')
  drawTwoCol('Folio', fmt(order.folio), 'Fecha y hora', new Date(order.created_at).toLocaleString('es-MX'))
  drawTwoCol(
    'Tipo de servicio',
    SERVICE_TYPE_LABELS[order.service_type ?? ''] ?? fmt(order.service_type),
    'Técnico',
    technicianName,
  )
  drawTwoCol(
    'Fecha de instalación',
    fmt(order.installation_date),
    'Tipo de contrato',
    CONTRACT_TYPE_LABELS[order.contract_type ?? ''] ?? fmt(order.contract_type),
  )

  // ── DATOS DEL CLIENTE ─────────────────────────────────────────────────────
  drawSectionHeader('DATOS DEL CLIENTE')
  drawTwoCol('Nombre del cliente', clientName, 'Teléfono', clientPhone)
  drawTwoCol('Correo', fmt(order.client_email), 'Correo autorizado', fmt(order.authorized_email))
  drawOneCol('Domicilio', fmt(order.client_address))

  // ── DATOS COMERCIALES ─────────────────────────────────────────────────────
  drawSectionHeader('DATOS COMERCIALES')
  drawTwoCol('Plan', fmt(order.plan_name), 'Precio', money(order.plan_price))
  drawTwoCol('Fecha de pago', order.payment_day_start ? `${order.payment_day_start} al ${order.payment_day_end} de cada mes` : '—', 'Fecha de corte', order.cut_day ? `${order.cut_day} de cada mes` : '—')
  drawTwoCol('Fecha de suspensión', order.suspension_day ? `${order.suspension_day} de cada mes` : '—', 'Hora de suspensión', fmt(order.suspension_time))

  // ── PAGOS ─────────────────────────────────────────────────────────────────
  drawSectionHeader('PAGOS')
  drawTwoCol('Pago instalación', money(order.payment_installation), 'Pago mensualidad', money(order.payment_monthly))
  drawTwoCol('Pago seguro', money(order.payment_insurance), 'Otro concepto', fmt(order.payment_other_concept))
  drawOneCol('Total pagado', money(order.payment_total))

  // ── DATOS TÉCNICOS ────────────────────────────────────────────────────────
  drawSectionHeader('DATOS TÉCNICOS')
  drawTwoCol('IP', fmt(order.ip_address), 'Equipo reemplazado', fmt(order.replaced_equipment))
  drawTwoCol('Modelo ONU', fmt(order.onu_model), 'Serie ONU', fmt(order.onu_serial))
  drawTwoCol('MAC ONU', fmt(order.onu_mac), 'Potencia', fmt(order.signal_strength?.toString()))
  drawTwoCol('Cable Drop (m)', fmt(order.cable_drop_meters?.toString()), 'Conectores', fmt(order.connectors_count?.toString()))
  drawTwoCol('SSID principal', fmt(order.ssid_main), 'SSID invitados', fmt(order.ssid_guest))
  drawOneCol('Contraseña WiFi', fmt(order.wifi_password))
  drawTwoCol('Caja NAP', fmt(order.nap_box), 'Hilo / Puerto', fmt(order.fiber_port))

  // ── OBSERVACIONES TÉCNICAS ────────────────────────────────────────────────
  drawSectionHeader('OBSERVACIONES TÉCNICAS')
  drawOneCol('Trabajo realizado', fmt(order.work_performed) || fmt(order.description))

  // ── EVIDENCIAS FOTOGRÁFICAS ───────────────────────────────────────────────
  if (order.evidence_photo_urls && order.evidence_photo_urls.length > 0) {
    drawSectionHeader('EVIDENCIAS FOTOGRÁFICAS')
    const photoWidth = (contentW - 4) / 2
    const photoHeight = 40
    for (let i = 0; i < order.evidence_photo_urls.length; i += 2) {
      ensureSpace(photoHeight + 6)
      const leftUrl = order.evidence_photo_urls[i]
      const rightUrl = order.evidence_photo_urls[i + 1]
      const leftData = leftUrl ? await imageUrlToDataUrl(leftUrl) : null
      const rightData = rightUrl ? await imageUrlToDataUrl(rightUrl) : null
      if (leftData) {
        doc.addImage(leftData, imageFormatFromDataUrl(leftData), margin, y, photoWidth, photoHeight)
      } else {
        doc.rect(margin, y, photoWidth, photoHeight)
      }
      if (rightUrl) {
        if (rightData) {
          doc.addImage(rightData, imageFormatFromDataUrl(rightData), margin + photoWidth + 4, y, photoWidth, photoHeight)
        } else {
          doc.rect(margin + photoWidth + 4, y, photoWidth, photoHeight)
        }
      }
      y += photoHeight + 4
    }
  }

  // ── AUTORIZACIONES Y LEYENDAS ─────────────────────────────────────────────
  drawSectionHeader('AUTORIZACIONES Y LEYENDAS')
  drawParagraph('1.- El suscriptor autoriza que su información sea cedida o transmitida por el proveedor a terceros con fines mercadotécnicos o publicitarios.')
  drawParagraph('2.- El suscriptor autoriza recibir llamadas del proveedor de promociones de servicios o paquetes.')
  if (isInstallationService) {
    drawParagraph('3.- El suscriptor autoriza se le envíe por correo electrónico: Factura, Carta de Derechos mínimos y Contrato de Adhesión.')
    drawParagraph(`Correo electrónico autorizado: ${fmt(order.authorized_email || order.client_email, 'No proporcionado')}.`)
  }
  drawParagraph('Tiempo de soporte: 4 a 72 horas de respuesta. Horario de oficina: lunes a viernes de 9:00 a 18:00 hrs y sábado de 9:00 a 14:00 hrs.')
  drawParagraph('En pagos atrasados las fechas de pago no se recorren. Los equipos y materiales instalados son propiedad de la empresa, por lo que en caso de cancelación del servicio serán retirados. En caso de contratar seguro de equipos, las condiciones le serán enviadas por mensaje al número de contacto proporcionado.')
  drawTwoCol('Autoriza uso de datos', yesNo(order.auth_data_sharing), 'Autoriza promociones', yesNo(order.auth_promotions))
  if (isInstallationService) {
    drawTwoCol('Autoriza factura', yesNo(order.auth_invoice), 'Autoriza carta de derechos', yesNo(order.auth_rights_letter))
    drawTwoCol('Autoriza contrato', yesNo(order.auth_contract), 'Estado orden', fmt(order.status))
  } else {
    drawOneCol('Estado orden', fmt(order.status))
  }
  drawTwoCol('Firma técnico', order.technician_signature_url ? 'Registrada' : 'Pendiente', 'Firma cliente', order.client_signature_url ? 'Registrada' : 'Pendiente')
  y += 2

  // ── FIRMAS ────────────────────────────────────────────────────────────────
  drawSectionHeader('FIRMAS')
  ensureSpace(40)
  const sigY = y + 24
  const clientSignatureDataUrl = signatureOverrides?.clientDataUrl
    ?? (order.client_signature_url ? await imageUrlToDataUrl(order.client_signature_url) : null)
  const technicianSignatureDataUrl = signatureOverrides?.technicianDataUrl
    ?? (order.technician_signature_url ? await imageUrlToDataUrl(order.technician_signature_url) : null)
  const signatureImageY = sigY - 16
  const signatureImageHeight = 12
  const signatureImageWidth = colW - 4

  if (technicianSignatureDataUrl) {
    doc.addImage(technicianSignatureDataUrl, imageFormatFromDataUrl(technicianSignatureDataUrl), col1X + 2, signatureImageY, signatureImageWidth, signatureImageHeight)
  }
  if (clientSignatureDataUrl) {
    doc.addImage(clientSignatureDataUrl, imageFormatFromDataUrl(clientSignatureDataUrl), col2X + 2, signatureImageY, signatureImageWidth, signatureImageHeight)
  }
  doc.line(col1X, sigY, col1X + colW, sigY)
  doc.line(col2X, sigY, col2X + colW, sigY)
  doc.setFontSize(8)
  doc.text('Firma del técnico', col1X, sigY + 4)
  doc.text('Firma del cliente', col2X, sigY + 4)
  y = sigY + 10

  // Footer
  ensureSpace(8)
  doc.setFontSize(7)
  doc.setTextColor(100, 116, 139)
  doc.text('Documento generado automáticamente por la web app de órdenes de servicio.', pageW / 2, y, { align: 'center' })

  return doc.output('blob')
}
