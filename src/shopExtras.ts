import type { ShopCategory } from './grocery'

export function shopFlags(category: ShopCategory) {
  return {
    recipes: category === 'bakery',
    modifiers: category === 'bakery' || category === 'restaurant' || category === 'icecream',
    tables: category === 'restaurant',
    kitchen: category === 'restaurant',
    prescriptions: category === 'pharmacy',
    loyalty: category === 'textile',
    minStock: category === 'icecream',
  }
}

export type TillSettings = {
  allowNegativeStock: boolean
  lowStockThreshold: number
  upiId: string
  cashVariance: number
  servicePercent: number
  coverCharge: number
  loyaltyEnabled: boolean
  spendPerPoint: number
  pointValue: number
  minRedeem: number
  maxRedeemPercent: number
}

const TILL_DEFAULTS: TillSettings = {
  allowNegativeStock: false,
  lowStockThreshold: 0,
  upiId: '',
  cashVariance: 0,
  servicePercent: 0,
  coverCharge: 0,
  loyaltyEnabled: false,
  spendPerPoint: 100,
  pointValue: 1,
  minRedeem: 10,
  maxRedeemPercent: 50,
}

function tillKey(storeId: string) {
  return `mentura-till-${storeId}`
}

export function loadTillSettings(storeId: string): TillSettings {
  try {
    const raw = localStorage.getItem(tillKey(storeId))
    if (!raw) return { ...TILL_DEFAULTS }
    return { ...TILL_DEFAULTS, ...(JSON.parse(raw) as Partial<TillSettings>), allowNegativeStock: false }
  } catch {
    return { ...TILL_DEFAULTS }
  }
}

export function saveTillSettings(storeId: string, settings: TillSettings) {
  localStorage.setItem(tillKey(storeId), JSON.stringify(settings))
}

export type PrinterSettings = {
  enabled: boolean
  autoPrint: boolean
  paper: '58' | '80'
  connection: 'device' | 'network'
  printerIp: string
  printerPort: number
}

const PRINTER_DEFAULTS: PrinterSettings = {
  enabled: true,
  autoPrint: true,
  paper: '80',
  connection: 'device',
  printerIp: '',
  printerPort: 9100,
}

function printerKey(storeId: string) {
  return `mentura-printer-${storeId}`
}

export function loadPrinterSettings(storeId: string): PrinterSettings {
  try {
    const raw = localStorage.getItem(printerKey(storeId))
    if (!raw) return { ...PRINTER_DEFAULTS }
    const saved = JSON.parse(raw) as Partial<PrinterSettings>
    const paper = saved.paper === '58' ? '58' : '80'
    const connection = saved.connection === 'network' ? 'network' : 'device'
    const port = Number(saved.printerPort)
    return {
      ...PRINTER_DEFAULTS,
      ...saved,
      paper,
      connection,
      printerIp: String(saved.printerIp ?? ''),
      printerPort: port >= 1 && port <= 65535 ? port : 9100,
      enabled: saved.enabled !== false,
      autoPrint: saved.autoPrint !== false,
    }
  } catch {
    return { ...PRINTER_DEFAULTS }
  }
}

export function savePrinterSettings(storeId: string, settings: PrinterSettings) {
  localStorage.setItem(printerKey(storeId), JSON.stringify(settings))
  document.documentElement.dataset.paper = settings.paper
}

export type ModifierOption = { id: string; name: string; price: number }
export type ModifierGroup = {
  id: string
  name: string
  required: boolean
  options: ModifierOption[]
  productIds: string[]
}

export function loadModifiers(storeId: string): ModifierGroup[] {
  return readList<ModifierGroup>(`mentura-modifiers-${storeId}`)
}

export function saveModifiers(storeId: string, groups: ModifierGroup[]) {
  localStorage.setItem(`mentura-modifiers-${storeId}`, JSON.stringify(groups))
}

export function modifiersFor(storeId: string, productId: string): ModifierGroup[] {
  return loadModifiers(storeId).filter((group) => group.productIds.includes(productId) && group.options.length > 0)
}

export type DiningTable = {
  id: string
  label: string
  capacity: number
  status: 'available' | 'occupied' | 'reserved'
}

export function loadTables(storeId: string): DiningTable[] {
  return readList<DiningTable>(`mentura-tables-${storeId}`)
}

export function saveTables(storeId: string, tables: DiningTable[]) {
  localStorage.setItem(`mentura-tables-${storeId}`, JSON.stringify(tables))
}

export type RecipeLine = { productId: string; qty: number }
export type Recipe = { productId: string; name: string; yieldQty: number; lines: RecipeLine[] }

export function loadRecipes(storeId: string): Recipe[] {
  return readList<Recipe>(`mentura-recipes-${storeId}`)
}

export function saveRecipes(storeId: string, recipes: Recipe[]) {
  localStorage.setItem(`mentura-recipes-${storeId}`, JSON.stringify(recipes))
}

export type Prescription = {
  id: string
  rxNumber: string
  customer: string
  doctor: string
  notes: string
  status: 'active' | 'filled'
  issued: string
  expiry: string
}

export function loadPrescriptions(storeId: string): Prescription[] {
  return readList<Prescription>(`mentura-rx-${storeId}`)
}

export function savePrescriptions(storeId: string, rows: Prescription[]) {
  localStorage.setItem(`mentura-rx-${storeId}`, JSON.stringify(rows))
}

export type KitchenTicket = {
  id: string
  number: string
  table: string
  orderType: 'dine-in' | 'takeaway' | 'delivery'
  items: { name: string; qty: number }[]
  status: 'sent' | 'preparing' | 'served'
  createdAt: string
}

export function loadTickets(storeId: string): KitchenTicket[] {
  return readList<KitchenTicket>(`mentura-kot-${storeId}`)
}

export function saveTickets(storeId: string, tickets: KitchenTicket[]) {
  localStorage.setItem(`mentura-kot-${storeId}`, JSON.stringify(tickets))
}

export function earnPoints(total: number, settings: TillSettings): number {
  if (!settings.loyaltyEnabled || total <= 0 || settings.spendPerPoint <= 0) return 0
  return Math.floor(total / settings.spendPerPoint)
}

export function redeemDiscount(points: number, balance: number, subtotal: number, settings: TillSettings): number {
  if (!settings.loyaltyEnabled || points < settings.minRedeem || settings.pointValue <= 0 || subtotal <= 0) return 0
  const used = Math.min(points, balance)
  const raw = used * settings.pointValue
  const cap = subtotal * (settings.maxRedeemPercent / 100)
  return Math.round(Math.min(raw, cap) * 100) / 100
}

type PointBook = Record<string, number>

export function loyaltyBalance(storeId: string, customerLocalId: string): number {
  const book = readBook(storeId)
  return book[customerLocalId] ?? 0
}

export function addLoyaltyPoints(storeId: string, customerLocalId: string, delta: number) {
  if (!customerLocalId || delta === 0) return
  const book = readBook(storeId)
  book[customerLocalId] = Math.max(0, (book[customerLocalId] ?? 0) + delta)
  localStorage.setItem(`mentura-points-${storeId}`, JSON.stringify(book))
}

function readBook(storeId: string): PointBook {
  try {
    const raw = localStorage.getItem(`mentura-points-${storeId}`)
    return raw ? (JSON.parse(raw) as PointBook) : {}
  } catch {
    return {}
  }
}

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as T[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}
