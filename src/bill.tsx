import {
  linePrice,
  lineTitle,
  lineSubtotal,
  qtyLabel,
  type CartLine,
  type GroceryStore,
  type PayMethod,
} from './grocery'
import { saveShopDocument } from './cloudShop'

export const BILL_STYLES = [
  { id: 'classic', label: 'Classic', detail: 'Centered shop bill with solid rules' },
  { id: 'compact', label: 'Compact', detail: 'Tight spacing for a shorter bill' },
  { id: 'invoice', label: 'Invoice', detail: 'Boxed header and invoice labels' },
  { id: 'modern', label: 'Modern', detail: 'Left aligned with item columns' },
  { id: 'elegant', label: 'Elegant', detail: 'Clean rules and formal labels' },
] as const

export type BillStyleId = (typeof BILL_STYLES)[number]['id']

export const BILL_SECTIONS = [
  { id: 'storeHeader', label: 'Store header' },
  { id: 'billInfo', label: 'Bill info' },
  { id: 'items', label: 'Items' },
  { id: 'totals', label: 'Totals' },
  { id: 'payment', label: 'Payment' },
  { id: 'customer', label: 'Customer' },
  { id: 'qr', label: 'QR code' },
  { id: 'footer', label: 'Footer' },
] as const

export type BillSectionId = (typeof BILL_SECTIONS)[number]['id']

export type BillLayout = {
  style: BillStyleId
  sections: BillSectionId[]
  footer: string
  showQr: boolean
  qrLink: string
  hideBrand: boolean
}

export type BillLine = {
  name: string
  qty: string
  listPrice: string
  discPrice: string
  amount: string
}

export type BillCopy = {
  storeName: string
  tagline: string
  address: string
  phone: string
  logoUrl: string
  logoIsCustom: boolean
  orderNumber: string
  date: string
  time: string
  lines: BillLine[]
  subtotal: string
  tax: string
  total: string
  paid: string
  credit: string
  change: string
  customer: string
  cashier: string
  prescription: string
  showChange: boolean
}

const DEFAULT_SECTIONS: BillSectionId[] = BILL_SECTIONS.map((section) => section.id)

export function defaultBillLayout(): BillLayout {
  return {
    style: 'classic',
    sections: [...DEFAULT_SECTIONS],
    footer: 'Thank you for shopping with us!',
    showQr: false,
    qrLink: '',
    hideBrand: false,
  }
}

function billKey(storeId: string) {
  return `mentura-bill-${storeId}`
}

export function loadBill(storeId: string): BillLayout {
  const fallback = defaultBillLayout()
  try {
    const parsed = JSON.parse(localStorage.getItem(billKey(storeId)) || '') as Partial<BillLayout>
    const known = new Set(DEFAULT_SECTIONS)
    const sections: BillSectionId[] = []
    for (const id of parsed.sections ?? []) {
      if (known.has(id) && !sections.includes(id)) sections.push(id)
    }
    for (const id of DEFAULT_SECTIONS) {
      if (!sections.includes(id)) sections.push(id)
    }
    const style = BILL_STYLES.some((item) => item.id === parsed.style) ? parsed.style! : fallback.style
    return {
      style,
      sections,
      footer:
        typeof parsed.footer === 'string' && parsed.footer !== 'Thank you. Come again.'
          ? parsed.footer
          : fallback.footer,
      showQr: Boolean(parsed.showQr),
      qrLink: typeof parsed.qrLink === 'string' ? parsed.qrLink : '',
      hideBrand: Boolean(parsed.hideBrand),
    }
  } catch {
    return fallback
  }
}

export function saveBill(storeId: string, layout: BillLayout) {
  localStorage.setItem(billKey(storeId), JSON.stringify(layout))
  saveShopDocument(storeId, 'bill', layout)
}

function logoKey(storeId: string) {
  return `mentura-logo-${storeId}`
}

export function loadStoreLogo(storeId: string): string {
  return localStorage.getItem(logoKey(storeId)) ?? ''
}

export function saveStoreLogo(storeId: string, dataUrl: string) {
  if (dataUrl) localStorage.setItem(logoKey(storeId), dataUrl)
  else localStorage.removeItem(logoKey(storeId))
  saveShopDocument(storeId, 'logo', dataUrl)
}

export function readLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the logo'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error('Could not read the logo'))
      image.onload = () => {
        const scale = Math.min(1, 480 / Math.max(image.width, 1))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          resolve(String(reader.result ?? ''))
          return
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      }
      image.src = String(reader.result ?? '')
    }
    reader.readAsDataURL(file)
  })
}

export function moveSection(sections: BillSectionId[], id: BillSectionId, direction: -1 | 1): BillSectionId[] {
  const index = sections.indexOf(id)
  const next = index + direction
  if (index < 0 || next < 0 || next >= sections.length) return sections
  const copy = [...sections]
  const [row] = copy.splice(index, 1)
  copy.splice(next, 0, row)
  return copy
}

function amount(value: number): string {
  return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function rs(value: number): string {
  return `Rs. ${amount(value)}`
}

function unitWord(unit: string): string {
  const value = unit.trim().toLowerCase()
  if (!value || value === 'piece' || value === 'pcs' || value === 'pc') return 'Pcs'
  return unit
}

function clock(at: Date, timeZone: string): { date: string; time: string } {
  const zone = timeZone || undefined
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(at)
  return { date, time }
}

export function sampleBill(store: GroceryStore, tagline: string, logoUrl = '', cashier = 'Admin', logoIsCustom = false): BillCopy {
  const stamp = clock(new Date(), store.timezone)
  return {
    storeName: store.name || 'Your shop',
    tagline: tagline || 'Your Retail Store',
    address: store.address || 'Shop address',
    phone: store.phone || '',
    logoUrl,
    logoIsCustom,
    orderNumber: 'TX-1011-E9AFB6',
    date: stamp.date,
    time: stamp.time,
    lines: [
      { name: 'test (50% Off)', qty: '1 Pcs', listPrice: amount(500), discPrice: amount(400), amount: amount(400) },
      { name: 'test 2', qty: '1 Pcs', listPrice: amount(600), discPrice: amount(500), amount: amount(500) },
    ],
    subtotal: rs(900),
    tax: rs(90),
    total: rs(990),
    paid: rs(990),
    credit: rs(0),
    change: rs(0),
    customer: '-',
    cashier,
    prescription: '',
    showChange: false,
  }
}

export function saleBill(input: {
  store: GroceryStore
  tagline: string
  logoUrl: string
  logoIsCustom: boolean
  orderNumber: string
  at: Date
  lines: CartLine[]
  subtotal: number
  tax: number
  total: number
  method: PayMethod
  change: number
  customer: string
  cashier: string
  prescription?: string
}): BillCopy {
  const stamp = clock(input.at, input.store.timezone)
  const paid = input.method === 'credit' ? 0 : input.total
  const credit = input.method === 'credit' ? input.total : 0
  return {
    storeName: input.store.name || 'Your shop',
    tagline: input.tagline,
    address: input.store.address,
    phone: input.store.phone,
    logoUrl: input.logoUrl,
    logoIsCustom: input.logoIsCustom,
    orderNumber: input.orderNumber,
    date: stamp.date,
    time: stamp.time,
    lines: input.lines.map((line) => ({
      name: lineTitle(line),
      qty: `${qtyLabel(line.qty)} ${unitWord(line.product.unit)}`,
      listPrice: amount(line.product.price),
      discPrice: amount(linePrice(line)),
      amount: amount(lineSubtotal(linePrice(line), line.qty)),
    })),
    subtotal: rs(input.subtotal),
    tax: rs(input.tax),
    total: rs(input.total),
    paid: rs(paid),
    credit: rs(credit),
    change: rs(input.change),
    customer: input.customer && input.customer !== 'Walk-in customer' ? input.customer : '-',
    cashier: input.cashier || 'Cashier',
    prescription: input.prescription?.trim() ?? '',
    showChange: input.change > 0,
  }
}

export function CustomerBill({ layout, copy }: { layout: BillLayout; copy: BillCopy }) {
  return (
    <article className={`customer-bill style-${layout.style}`}>
      {layout.sections.map((id) => (
        <BillBlock key={id} id={id} layout={layout} copy={copy} />
      ))}
      {layout.hideBrand ? null : <p className="bill-brand">System By: Mentura Global (Pvt) Ltd 071 145 0490</p>}
    </article>
  )
}

function BillBlock({ id, layout, copy }: { id: BillSectionId; layout: BillLayout; copy: BillCopy }) {
  if (id === 'storeHeader') {
    return (
      <header className="bill-shop">
        {copy.logoUrl ? <img className="bill-logo" src={copy.logoUrl} alt="" /> : null}
        {copy.logoIsCustom ? null : <strong>{copy.storeName}</strong>}
        {copy.tagline ? <span>{copy.tagline}</span> : null}
        {copy.address ? <span>{copy.address}</span> : null}
        {copy.phone ? <span>Tel : {copy.phone}</span> : null}
      </header>
    )
  }
  if (id === 'billInfo') {
    return (
      <section className="bill-meta">
        <p className="bill-when"><span>Date: {copy.date}</span><span>Time: {copy.time}</span></p>
        <p>Invoice: {copy.orderNumber}</p>
        {copy.prescription ? <p>Prescription: {copy.prescription}</p> : null}
        <p>Customer: {copy.customer}</p>
        <p>Cashier: {copy.cashier}</p>
      </section>
    )
  }
  if (id === 'items') {
    return (
      <table className="bill-table">
        <thead>
          <tr>
            <th>Price</th>
            <th>Disc. Price</th>
            <th>Qty</th>
            <th>Total</th>
          </tr>
        </thead>
        {copy.lines.map((line, index) => (
          <tbody key={`${line.name}-${index}`}>
            <tr className="bill-item-name">
              <td colSpan={4}>{index + 1}. {line.name}</td>
            </tr>
            <tr>
              <td>{line.listPrice}</td>
              <td>{line.discPrice}</td>
              <td>{line.qty}</td>
              <td>{line.amount}</td>
            </tr>
          </tbody>
        ))}
      </table>
    )
  }
  if (id === 'totals') {
    return (
      <section className="bill-sums">
        <p><span>Sub Total :</span><strong>{copy.subtotal}</strong></p>
        <p><span>Tax :</span><strong>{copy.tax}</strong></p>
        <p className="bill-net"><span>Net Total :</span><strong>{copy.total}</strong></p>
      </section>
    )
  }
  if (id === 'payment') {
    return (
      <section className="bill-sums">
        <p><span>Paid :</span><strong>{copy.paid}</strong></p>
        <p><span>Credit :</span><strong>{copy.credit}</strong></p>
        {copy.showChange ? <p><span>Change :</span><strong>{copy.change}</strong></p> : null}
      </section>
    )
  }
  if (id === 'customer') {
    if (layout.sections.includes('billInfo')) return null
    return (
      <section className="bill-meta">
        <p>Customer: {copy.customer}</p>
        <p>Cashier: {copy.cashier}</p>
      </section>
    )
  }
  if (id === 'qr') {
    if (!layout.showQr || !layout.qrLink.trim()) return null
    return (
      <section className="bill-qr">
        <span aria-hidden="true">QR</span>
        <a href={layout.qrLink}>{layout.qrLink}</a>
      </section>
    )
  }
  if (!layout.footer.trim()) return null
  return <p className="bill-footer">{layout.footer}</p>
}
