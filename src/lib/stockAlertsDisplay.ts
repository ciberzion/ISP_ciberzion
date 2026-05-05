import type { LowStockAlert } from '../types'

export type StockCategoryId =
  | 'antenas'
  | 'conectividad'
  | 'energia'
  | 'cables'
  | 'red'
  | 'otros'

export const STOCK_CATEGORY_ORDER: StockCategoryId[] = [
  'antenas',
  'conectividad',
  'energia',
  'cables',
  'red',
  'otros',
]

export const STOCK_CATEGORY_LABELS: Record<StockCategoryId, string> = {
  antenas: 'Antenas',
  conectividad: 'Conectividad (módem / ONU / router)',
  energia: 'Energía (SAI / reguladores)',
  cables: 'Cables y carretes',
  red: 'Red (switch / conectores / derivación)',
  otros: 'Otros materiales',
}

const PRIORITY_PRODUCT_KEYWORDS = [
  'antena',
  'modem',
  'módem',
  'ups',
  'sai',
  'onu',
  'bobina',
  'carrete',
  'cable',
  'conector',
  'switch',
  'conmutador',
  'drop',
  'derivacion',
  'derivación',
  'regulador',
]

export function categorizeStockAlert(a: LowStockAlert): StockCategoryId {
  const t = `${a.product_name} ${a.sku}`.toLowerCase()
  if (/antena|litebeam|powerbeam|airfiber|nanobeam|isostation|parabol/i.test(t)) return 'antenas'
  if (/modem|módem|onu|ont|router|lte|cellular/i.test(t)) return 'conectividad'
  if (/ups|sai|regulador|no[\s_-]?break|inversor|bater[ií]a/i.test(t)) return 'energia'
  if (/cable|bobina|carrete|drop|fibra|metro|rollo|utp|coax/i.test(t)) return 'cables'
  if (/switch|conmutador|conector|derivaci|patch|rack/i.test(t)) return 'red'
  return 'otros'
}

export function isPriorityStockAlert(a: LowStockAlert): boolean {
  const t = `${a.product_name} ${a.sku}`.toLowerCase()
  return PRIORITY_PRODUCT_KEYWORDS.some((key) => t.includes(key))
}

export type AlertUrgency = 'critico' | 'bajo' | 'advertencia'

export function getStockAlertUrgency(a: LowStockAlert): AlertUrgency {
  if (a.available_quantity <= 0) return 'critico'
  const tight = Math.max(1, Math.ceil(a.min_quantity * 0.2))
  if (a.shortage <= tight) return 'advertencia'
  return 'bajo'
}

export const URGENCY_META: Record<
  AlertUrgency,
  { label: string; bar: string; text: string; ring: string }
> = {
  critico: {
    label: 'Crítico',
    bar: 'border-red-700 bg-red-950/60',
    text: 'text-red-200',
    ring: 'ring-1 ring-red-600/50',
  },
  bajo: {
    label: 'Bajo mínimo',
    bar: 'border-orange-800 bg-orange-950/40',
    text: 'text-orange-200',
    ring: 'ring-1 ring-orange-700/40',
  },
  advertencia: {
    label: 'Advertencia',
    bar: 'border-amber-800 bg-amber-950/30',
    text: 'text-amber-200',
    ring: 'ring-1 ring-amber-700/35',
  },
}

export function compareStockAlerts(a: LowStockAlert, b: LowStockAlert): number {
  const pa = isPriorityStockAlert(a) ? 1 : 0
  const pb = isPriorityStockAlert(b) ? 1 : 0
  if (pb !== pa) return pb - pa
  const ua = getStockAlertUrgency(a)
  const ub = getStockAlertUrgency(b)
  const order: AlertUrgency[] = ['critico', 'bajo', 'advertencia']
  if (order.indexOf(ua) !== order.indexOf(ub)) return order.indexOf(ua) - order.indexOf(ub)
  return b.shortage - a.shortage
}
