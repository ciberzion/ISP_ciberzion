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

const HEADER_ADDRESS =
  'CARRETERA LIBRE A CHILTEPEC SN, OJO DE AGUA, CP 51674, TEXCALTITLÁN, ESTADO DE MÉXICO, MÉXICO'
const HEADER_CONTACT = 'WhatsApp: 7223226904    Tel: 7222850215'
const HEADER_WWW = 'WWW.CIBERZION.COM'

const LEYENDA_1 =
  '1.- El Suscriptor autoriza que su información sea cedida o transmitida por el proveedor a terceros con fines mercadotécnicos o publicitarios.'
const LEYENDA_2 =
  '2.- El Suscriptor autoriza recibir llamadas del proveedor de promociones de servicios o paquetes.'
const LEYENDA_3 =
  '3.- El suscriptor autoriza se le envíe por correo electrónico: Factura, Carta de Derechos mínimos, Contrato de Adhesión.'
const LEYENDA_SOPORTE =
  'Tiempo de soporte: 4 a 72 horas de respuesta. Horario de oficina: lunes a viernes de 9:00 a 18:00 hrs y sábado de 9:00 a 14:00 hrs.'
const LEYENDA_EQUIPOS =
  'En pagos atrasados las fechas de pago no se recorren. Los equipos y materiales instalados son propiedad de la empresa, por lo que en caso de cancelación del servicio serán retirados. En caso de contratar seguro de equipos, las condiciones le serán enviadas por mensaje al número de contacto proporcionado.'

const LINE_H = 3.5
const CELL_PAD = 1.5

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

/** Same visual order as reference PDF (OS000013): YYYY-MM-DD HH:mm:ss local. */
function formatOrderDateTime(createdAt: string): string {
  const d = new Date(createdAt)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function suspensionLine(order: ServiceOrder): string {
  const day = order.suspension_day
  const t = fmt(order.suspension_time, '').trim()
  if (!day && !t) return '—'
  const dayPart = day ? `${day} de cada mes` : ''
  if (dayPart && t) return `${dayPart} ${t}`
  return dayPart || t || '—'
}

function ssidCombined(order: ServiceOrder): string {
  const a = fmt(order.ssid_main, '').trim()
  const b = fmt(order.ssid_guest, '').trim()
  return [a, b].filter(Boolean).join(' ') || '—'
}

async function rasterizeImageToPngDataUrl(
  src: string,
  maxWpx: number,
  maxHpx: number,
): Promise<string | null> {
  if (!src || typeof window === 'undefined') return null
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const nw = img.naturalWidth || img.width
      const nh = img.naturalHeight || img.height
      if (nw < 1 || nh < 1) {
        resolve(null)
        return
      }
      const ratio = Math.min(maxWpx / nw, maxHpx / nh, 1)
      const w = Math.max(1, Math.round(nw * ratio))
      const h = Math.max(1, Math.round(nh * ratio))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(null)
        return
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

async function loadBrandLogoForPdf(): Promise<string | null> {
  if (typeof window === 'undefined') return null
  const base = import.meta.env.BASE_URL || '/'
  const pngUrl = new URL('brand/ciberzion-logo.png', window.location.origin + base).href
  const svgUrl = new URL('brand/ciberzion-logo.svg', window.location.origin + base).href
  const fromPng = await rasterizeImageToPngDataUrl(pngUrl, 640, 240)
  if (fromPng) return fromPng
  return rasterizeImageToPngDataUrl(svgUrl, 640, 240)
}

/**
 * CiberZion orden de servicio — layout aligned with docs/OS000013.pdf
 * (letterhead, bordered table rows, labels and leyendas wording).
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
  const halfW = contentW / 2
  let y = margin

  const logoPng = await loadBrandLogoForPdf()
  /** Logo only on page 1, top-left (not repeated on continuation pages). */
  const logoWmm = 30
  const logoHmm = logoPng ? logoWmm * (120 / 320) : 0

  const drawLogoPageOneTopLeft = () => {
    if (!logoPng) return
    doc.addImage(logoPng, 'PNG', margin, margin, logoWmm, logoHmm)
  }

  const ensureSpace = (requiredHeight: number) => {
    if (y + requiredHeight <= pageH - margin) return
    doc.addPage()
    y = margin
  }

  // ── Page 1: logo top-left, letterhead centered below logo row ─────────────
  drawLogoPageOneTopLeft()
  y = margin + (logoPng ? logoHmm + 5 : 0)
  doc.setTextColor(0, 0, 0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('ORDEN DE SERVICIO', pageW / 2, y, { align: 'center' })
  y += 6
  doc.setFontSize(11)
  doc.text('CIBERZION', pageW / 2, y, { align: 'center' })
  y += 5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  const addrLines = doc.splitTextToSize(HEADER_ADDRESS, contentW)
  doc.text(addrLines, pageW / 2, y, { align: 'center' })
  y += addrLines.length * LINE_H + 1.5
  doc.text(HEADER_CONTACT, pageW / 2, y, { align: 'center' })
  y += 4
  doc.text(HEADER_WWW, pageW / 2, y, { align: 'center' })
  y += 6
  doc.setFontSize(8)

  const drawSectionCaps = (title: string) => {
    ensureSpace(8)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.text(title, margin, y + 3.5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    y += 6
  }

  const drawSectionNatural = (title: string) => {
    ensureSpace(8)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.text(title, margin, y + 3.5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    y += 6
  }

  const measureInlineCell = (label: string, value: string, cellInnerW: number): number => {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    const prefix = `${label}: `
    const pw = doc.getTextWidth(prefix)
    doc.setFont('helvetica', 'normal')
    const vw = Math.max(8, cellInnerW - pw)
    const lines = doc.splitTextToSize(fmt(value, '—'), vw)
    return CELL_PAD * 2 + 3 + lines.length * LINE_H
  }

  const strokeTwoColRow = (rowTop: number, rowH: number) => {
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.2)
    doc.rect(margin, rowTop, contentW, rowH, 'S')
    doc.line(margin + halfW, rowTop, margin + halfW, rowTop + rowH)
  }

  const drawInlineCell = (
    cellLeft: number,
    cellWidth: number,
    rowTop: number,
    label: string,
    value: string,
  ) => {
    const innerLeft = cellLeft + CELL_PAD
    const maxInner = cellWidth - 2 * CELL_PAD
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    const prefix = `${label}: `
    const pw = doc.getTextWidth(prefix)
    doc.setFont('helvetica', 'normal')
    const vw = Math.max(8, maxInner - pw)
    const valueLines = doc.splitTextToSize(fmt(value, '—'), vw)
    let baseline = rowTop + CELL_PAD + 3.5
    doc.setFont('helvetica', 'bold')
    doc.text(prefix, innerLeft, baseline)
    doc.setFont('helvetica', 'normal')
    if (valueLines.length > 0) {
      doc.text(valueLines[0], innerLeft + pw, baseline)
      for (let i = 1; i < valueLines.length; i++) {
        baseline += LINE_H
        doc.text(valueLines[i], innerLeft, baseline)
      }
    }
  }

  const drawTableRowTwo = (
    leftLabel: string,
    leftVal: string,
    rightLabel: string,
    rightVal: string,
  ) => {
    const innerHalf = halfW - 2 * CELL_PAD
    const rowH = Math.max(
      measureInlineCell(leftLabel, leftVal, innerHalf),
      measureInlineCell(rightLabel, rightVal, innerHalf),
    )
    ensureSpace(rowH + 1)
    const rowTop = y
    strokeTwoColRow(rowTop, rowH)
    drawInlineCell(margin, halfW, rowTop, leftLabel, leftVal)
    drawInlineCell(margin + halfW, halfW, rowTop, rightLabel, rightVal)
    y += rowH
  }

  const drawTableRowOne = (label: string, value: string) => {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    const prefix = `${label}: `
    const pw = doc.getTextWidth(prefix)
    doc.setFont('helvetica', 'normal')
    const vw = Math.max(16, contentW - 2 * CELL_PAD - pw)
    const valueLines = doc.splitTextToSize(fmt(value, '—'), vw)
    const rowH = CELL_PAD * 2 + 3 + valueLines.length * LINE_H
    ensureSpace(rowH + 1)
    const rowTop = y
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.2)
    doc.rect(margin, rowTop, contentW, rowH, 'S')
    let baseline = rowTop + CELL_PAD + 3.5
    doc.setFont('helvetica', 'bold')
    doc.text(prefix, margin + CELL_PAD, baseline)
    doc.setFont('helvetica', 'normal')
    if (valueLines.length > 0) {
      doc.text(valueLines[0], margin + CELL_PAD + pw, baseline)
      for (let i = 1; i < valueLines.length; i++) {
        baseline += LINE_H
        doc.text(valueLines[i], margin + CELL_PAD, baseline)
      }
    }
    y += rowH
  }

  const drawParagraph = (text: string, fontSize = 7.5) => {
    doc.setFontSize(fontSize)
    doc.setFont('helvetica', 'normal')
    const lines = doc.splitTextToSize(text, contentW)
    ensureSpace(lines.length * LINE_H + 2)
    doc.text(lines, margin, y)
    y += lines.length * LINE_H + 1.5
    doc.setFontSize(8)
  }

  // ── DATOS GENERALES ────────────────────────────────────────────────────────
  drawSectionCaps('DATOS GENERALES')
  drawTableRowTwo('Folio', fmt(order.folio), 'Fecha y hora', formatOrderDateTime(order.created_at))
  drawTableRowTwo(
    'Tipo de servicio',
    SERVICE_TYPE_LABELS[order.service_type ?? ''] ?? fmt(order.service_type),
    'Técnico',
    technicianName,
  )
  drawTableRowTwo(
    'Fecha de instalación',
    fmt(order.installation_date),
    'Tipo de contrato',
    CONTRACT_TYPE_LABELS[order.contract_type ?? ''] ?? fmt(order.contract_type),
  )

  // ── DATOS DEL CLIENTE (same rows as docs/OS000013.pdf) ─────────────────────
  drawSectionCaps('DATOS DEL CLIENTE')
  drawTableRowTwo('Nombre del cliente', clientName, 'Teléfono', clientPhone)
  drawTableRowOne('Domicilio', fmt(order.client_address))

  // ── DATOS COMERCIALES ───────────────────────────────────────────────────────
  drawSectionCaps('DATOS COMERCIALES')
  drawTableRowTwo('Plan', fmt(order.plan_name), 'Fecha de pago', order.payment_day_start ? `${order.payment_day_start} al ${order.payment_day_end} de cada mes` : '—')
  drawTableRowTwo(
    'Fecha de corte',
    order.cut_day ? `${order.cut_day} de cada mes` : '—',
    'Fecha de suspensión',
    suspensionLine(order),
  )

  // ── PAGOS ───────────────────────────────────────────────────────────────────
  drawSectionCaps('PAGOS')
  drawTableRowTwo('Pago instalación', money(order.payment_installation), 'Pago mensualidad', money(order.payment_monthly))
  drawTableRowTwo('Pago seguro', money(order.payment_insurance), 'Otro concepto', fmt(order.payment_other_concept))
  drawTableRowOne('Total pagado', money(order.payment_total))

  // ── DATOS TÉCNICOS (labels per OS000013) ────────────────────────────────────
  drawSectionCaps('DATOS TÉCNICOS')
  drawTableRowTwo('IP', fmt(order.ip_address), 'Equipo reemplazado', fmt(order.replaced_equipment))
  drawTableRowTwo('Modelo ONU', fmt(order.onu_model), 'Serie ONU', fmt(order.onu_serial))
  drawTableRowTwo('MAC ONU', fmt(order.onu_mac), 'Potencia', fmt(order.signal_strength?.toString()))
  drawTableRowTwo(
    'Cable Drop Metros',
    fmt(order.cable_drop_meters?.toString()),
    'Conectores',
    fmt(order.connectors_count?.toString()),
  )
  drawTableRowTwo('SSID', ssidCombined(order), 'Contraseña SSID', fmt(order.wifi_password))
  drawTableRowTwo('Caja NAP', fmt(order.nap_box), 'Hilo / Puerto', fmt(order.fiber_port))

  // ── Observaciones técnicas ───────────────────────────────────────────────────
  drawSectionNatural('Observaciones técnicas')
  drawParagraph(fmt(order.work_performed) || fmt(order.description))

  // ── AUTORIZACIONES Y LEYENDAS ───────────────────────────────────────────────
  drawSectionCaps('AUTORIZACIONES Y LEYENDAS')
  drawParagraph(LEYENDA_1)
  drawParagraph(LEYENDA_2)
  if (isInstallationService) {
    drawParagraph(LEYENDA_3)
    drawParagraph(
      `Correo electrónico autorizado: ${fmt(order.authorized_email || order.client_email, 'No proporcionado')}.`,
    )
  }
  drawParagraph(LEYENDA_SOPORTE)
  drawParagraph(LEYENDA_EQUIPOS)

  drawTableRowTwo('Autoriza datos', yesNo(order.auth_data_sharing), 'Autoriza promociones', yesNo(order.auth_promotions))
  if (isInstallationService) {
    drawTableRowTwo('Autoriza factura', yesNo(order.auth_invoice), 'Autoriza carta', yesNo(order.auth_rights_letter))
    drawTableRowOne('Autoriza contrato', yesNo(order.auth_contract))
    drawTableRowOne('Estado orden', fmt(order.status))
  } else {
    drawTableRowOne('Estado orden', fmt(order.status))
  }
  drawTableRowTwo(
    'Firma técnico',
    order.technician_signature_url ? 'Registrada' : 'Pendiente',
    'Firma cliente',
    order.client_signature_url ? 'Registrada' : 'Pendiente',
  )
  y += 2

  // ── FIRMAS ─────────────────────────────────────────────────────────────────
  drawSectionCaps('FIRMAS')
  ensureSpace(40)
  const sigY = y + 24
  const clientSignatureDataUrl =
    signatureOverrides?.clientDataUrl ??
    (order.client_signature_url ? await imageUrlToDataUrl(order.client_signature_url) : null)
  const technicianSignatureDataUrl =
    signatureOverrides?.technicianDataUrl ??
    (order.technician_signature_url ? await imageUrlToDataUrl(order.technician_signature_url) : null)
  const signatureImageY = sigY - 16
  const signatureImageHeight = 12
  const signatureImageWidth = halfW - 2 - CELL_PAD * 2
  const col1X = margin
  const col2X = margin + halfW

  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.2)
  doc.rect(margin, signatureImageY - 1, halfW, signatureImageHeight + 14, 'S')
  doc.rect(margin + halfW, signatureImageY - 1, halfW, signatureImageHeight + 14, 'S')

  if (technicianSignatureDataUrl) {
    doc.addImage(
      technicianSignatureDataUrl,
      imageFormatFromDataUrl(technicianSignatureDataUrl),
      col1X + CELL_PAD,
      signatureImageY,
      signatureImageWidth,
      signatureImageHeight,
    )
  }
  if (clientSignatureDataUrl) {
    doc.addImage(
      clientSignatureDataUrl,
      imageFormatFromDataUrl(clientSignatureDataUrl),
      col2X + CELL_PAD,
      signatureImageY,
      signatureImageWidth,
      signatureImageHeight,
    )
  }
  doc.line(col1X, sigY, col1X + halfW, sigY)
  doc.line(col2X, sigY, col2X + halfW, sigY)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.text('Firma del técnico', col1X + CELL_PAD, sigY + 4)
  doc.text('Firma del cliente', col2X + CELL_PAD, sigY + 4)

  const sigBoxTop = signatureImageY - 1
  const sigBoxH = signatureImageHeight + 14
  const sigBoxBottom = sigBoxTop + sigBoxH
  /** Space below signature table bottom border before any following content (blank line). */
  y = sigBoxBottom + 6

  // ── EVIDENCIAS FOTOGRÁFICAS ────────────────────────────────────────────────
  if (order.evidence_photo_urls && order.evidence_photo_urls.length > 0) {
    drawSectionCaps('EVIDENCIAS FOTOGRÁFICAS')
    const photoWidth = (contentW - 4) / 2
    const photoHeight = 40
    for (let i = 0; i < order.evidence_photo_urls.length; i += 2) {
      ensureSpace(photoHeight + 6)
      const leftUrl = order.evidence_photo_urls[i]
      const rightUrl = order.evidence_photo_urls[i + 1]
      const leftData = leftUrl ? await imageUrlToDataUrl(leftUrl) : null
      const rightData = rightUrl ? await imageUrlToDataUrl(rightUrl) : null
      doc.setDrawColor(0, 0, 0)
      doc.setLineWidth(0.2)
      if (leftData) {
        doc.addImage(leftData, imageFormatFromDataUrl(leftData), margin, y, photoWidth, photoHeight)
      } else {
        doc.rect(margin, y, photoWidth, photoHeight, 'S')
      }
      if (rightUrl) {
        if (rightData) {
          doc.addImage(
            rightData,
            imageFormatFromDataUrl(rightData),
            margin + photoWidth + 4,
            y,
            photoWidth,
            photoHeight,
          )
        } else {
          doc.rect(margin + photoWidth + 4, y, photoWidth, photoHeight, 'S')
        }
      }
      y += photoHeight + 4
    }
  }

  const autoDisclaimer =
    'Documento generado automáticamente por la web app de órdenes de servicio.'
  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100, 116, 139)
  const autoLines = doc.splitTextToSize(autoDisclaimer, contentW)
  ensureSpace(autoLines.length * LINE_H + 4)
  autoLines.forEach((line: string, i: number) => {
    doc.text(line, pageW / 2, y + i * LINE_H, { align: 'center' })
  })
  y += autoLines.length * LINE_H
  doc.setTextColor(0, 0, 0)

  return doc.output('blob')
}
