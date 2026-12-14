import { saveShopDocument } from './cloudShop'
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
  saveShopDocument(storeId, 'till', settings)
}

export type PrinterSettings = {
  enabled: boolean
  autoPrint: boolean
  paper: '58' | '80'
  connection: 'device' | 'network' | 'usb'
  printerIp: string
  printerPort: number
  printerName: string
  usbVendorId: number
  usbProductId: number
  cutFeed: number
}

const PRINTER_DEFAULTS: PrinterSettings = {
  enabled: true,
  autoPrint: true,
  paper: '80',
  connection: 'device',
  printerIp: '',
  printerPort: 9100,
  printerName: '',
  usbVendorId: 0,
  usbProductId: 0,
  cutFeed: 0,
}

function printerKey(storeId: string) {
  return `mentura-printer-${storeId}`
}

function usbId(value: unknown) {
  const id = Number(value)
  return Number.isInteger(id) && id >= 0 && id <= 0xffff ? id : 0
}

export function loadPrinterSettings(storeId: string): PrinterSettings {
  try {
    const raw = localStorage.getItem(printerKey(storeId))
    if (!raw) return { ...PRINTER_DEFAULTS }
    const saved = JSON.parse(raw) as Partial<PrinterSettings>
    const paper = saved.paper === '58' ? '58' : '80'
    const connection = saved.connection === 'network' || saved.connection === 'usb' ? saved.connection : 'device'
    const port = Number(saved.printerPort)
    const cutFeed = Math.min(8, Math.max(0, Math.round(Number(saved.cutFeed) || 0)))
    return {
      ...PRINTER_DEFAULTS,
      ...saved,
      paper,
      connection,
      printerIp: String(saved.printerIp ?? ''),
      printerPort: port >= 1 && port <= 65535 ? port : 9100,
      printerName: String(saved.printerName ?? ''),
      usbVendorId: usbId(saved.usbVendorId),
      usbProductId: usbId(saved.usbProductId),
      cutFeed,
      enabled: saved.enabled !== false,
      autoPrint: saved.autoPrint !== false,
    }
  } catch {
    return { ...PRINTER_DEFAULTS }
  }
}

export function savePrinterSettings(storeId: string, settings: PrinterSettings) {
  localStorage.setItem(printerKey(storeId), JSON.stringify(settings))
  saveShopDocument(storeId, 'printer', settings)
  document.documentElement.dataset.paper = settings.paper
  document.documentElement.style.setProperty('--cut-feed', String(settings.cutFeed))
}

export const APP_VERSION = '0.1.0'

export type ShopSettings = {
  darkMode: boolean
  cloudSync: boolean
  cloudBackupAt: string
  scannerMode: 'camera' | 'wedge'
  beepOnScan: boolean
  supervisorPin: string
  aiKey: string
}

const SHOP_DEFAULTS: ShopSettings = {
  darkMode: false,
  cloudSync: false,
  cloudBackupAt: '',
  scannerMode: 'camera',
  beepOnScan: true,
  supervisorPin: '',
  aiKey: '',
}

function shopKey(storeId: string) {
  return `mentura-shop-settings-${storeId}`
}

export function loadShopSettings(storeId: string): ShopSettings {
  try {
    const raw = localStorage.getItem(shopKey(storeId))
    if (!raw) return { ...SHOP_DEFAULTS }
    const saved = JSON.parse(raw) as Partial<ShopSettings>
    return {
      ...SHOP_DEFAULTS,
      ...saved,
      darkMode: Boolean(saved.darkMode),
      cloudSync: Boolean(saved.cloudSync),
      cloudBackupAt: String(saved.cloudBackupAt ?? ''),
      scannerMode: saved.scannerMode === 'wedge' ? 'wedge' : 'camera',
      beepOnScan: saved.beepOnScan !== false,
      supervisorPin: /^\d{4}$/.test(String(saved.supervisorPin ?? '')) ? String(saved.supervisorPin) : '',
      aiKey: String(saved.aiKey ?? ''),
    }
  } catch {
    return { ...SHOP_DEFAULTS }
  }
}

export function saveShopSettings(storeId: string, settings: ShopSettings) {
  localStorage.setItem(shopKey(storeId), JSON.stringify(settings))
  saveShopDocument(storeId, 'settings', settings)
  document.querySelector('.grocery-home')?.setAttribute('data-theme', settings.darkMode ? 'dark' : 'light')
}

export function writeLocalCloudBackup() {
  const raw = localStorage.getItem('mentura-local-pos') ?? '{}'
  localStorage.setItem('mentura-cloud-backup', JSON.stringify({ at: new Date().toISOString(), data: raw }))
}

export function localDatabaseBytes() {
  return new Blob([localStorage.getItem('mentura-local-pos') ?? '']).size
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export type StaffMember = {
  id: string
  name: string
  role: 'Admin' | 'Staff'
  note: string
}

const DEFAULT_STAFF: StaffMember[] = [
  { id: 'admin', name: 'Admin', role: 'Admin', note: 'POS, products, procurement, settings' },
  { id: 'staff', name: 'Staff', role: 'Staff', note: 'POS, orders, customers' },
]

export function loadStaff(storeId: string): StaffMember[] {
  try {
    const raw = localStorage.getItem(`mentura-staff-${storeId}`)
    if (!raw) return DEFAULT_STAFF.map((member) => ({ ...member }))
    const parsed = JSON.parse(raw) as StaffMember[]
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_STAFF.map((member) => ({ ...member }))
    return parsed.filter((member) => member && member.name && (member.role === 'Admin' || member.role === 'Staff'))
  } catch {
    return DEFAULT_STAFF.map((member) => ({ ...member }))
  }
}

export function saveStaff(storeId: string, members: StaffMember[]) {
  localStorage.setItem(`mentura-staff-${storeId}`, JSON.stringify(members))
  saveShopDocument(storeId, 'staff', members)
}

export function playScanBeep() {
  const context = new AudioContext()
  const tone = context.createOscillator()
  const level = context.createGain()
  tone.frequency.value = 880
  level.gain.value = 0.05
  tone.connect(level)
  level.connect(context.destination)
  tone.start()
  tone.stop(context.currentTime + 0.08)
  tone.onended = () => void context.close()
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
  saveShopDocument(storeId, 'modifiers', groups)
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
  saveShopDocument(storeId, 'tables', tables)
}

export type RecipeLine = { productId: string; qty: number }
export type Recipe = { productId: string; name: string; yieldQty: number; lines: RecipeLine[] }

export function loadRecipes(storeId: string): Recipe[] {
  return readList<Recipe>(`mentura-recipes-${storeId}`)
}

export function saveRecipes(storeId: string, recipes: Recipe[]) {
  localStorage.setItem(`mentura-recipes-${storeId}`, JSON.stringify(recipes))
  saveShopDocument(storeId, 'recipes', recipes)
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
  saveShopDocument(storeId, 'prescriptions', rows)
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
  saveShopDocument(storeId, 'tickets', tickets)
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
  saveShopDocument(storeId, 'points', book)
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
