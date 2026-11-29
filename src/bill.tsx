import {
  linePrice,
  lineSubtotal,
  money,
  qtyLabel,
  type CartLine,
  type GroceryStore,
  type PayMethod,
} from './grocery'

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
}

export type BillLine = {
  name: string
  qty: string
  rate: string
  amount: string
}

export type BillCopy = {
  storeName: string
  tagline: string
  address: string
  phone: string
  orderNumber: string
  when: string
  lines: BillLine[]
  subtotal: string
  discount: string
  taxLabel: string
  tax: string
  total: string
  method: string
  tendered: string
  change: string
  customer: string
  showDiscount: boolean
  showTax: boolean
  showTendered: boolean
  showChange: boolean
}

const DEFAULT_SECTIONS: BillSectionId[] = BILL_SECTIONS.map((section) => section.id)

export function defaultBillLayout(): BillLayout {
  return {
    style: 'classic',
    sections: [...DEFAULT_SECTIONS],
    footer: 'Thank you. Come again.',
    showQr: false,
    qrLink: '',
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
      footer: typeof parsed.footer === 'string' ? parsed.footer : fallback.footer,
      showQr: Boolean(parsed.showQr),
      qrLink: typeof parsed.qrLink === 'string' ? parsed.qrLink : '',
    }
  } catch {
    return fallback
  }
}

export function saveBill(storeId: string, layout: BillLayout) {
  localStorage.setItem(billKey(storeId), JSON.stringify(layout))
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

export function sampleBill(store: GroceryStore, tagline: string): BillCopy {
  const symbol = store.currencySymbol || 'Rs'
  const rate = store.taxRate
  const subtotal = 500
  const tax = Math.round(subtotal * rate * 100) / 100
  return {
    storeName: store.name || 'Your shop',
    tagline,
    address: store.address,
    phone: store.phone,
    orderNumber: 'SAMPLE-1001',
    when: new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
    lines: [
      { name: 'Sample item', qty: '1', rate: money(250, symbol), amount: money(250, symbol) },
      { name: 'Second item', qty: '2', rate: money(125, symbol), amount: money(250, symbol) },
    ],
    subtotal: money(subtotal, symbol),
    discount: money(0, symbol),
    taxLabel: `Tax (${Math.round(rate * 100)}%)`,
    tax: money(tax, symbol),
    total: money(subtotal + tax, symbol),
    method: 'Cash',
    tendered: money(subtotal + tax, symbol),
    change: money(0, symbol),
    customer: 'Walk-in customer',
    showDiscount: false,
    showTax: tax > 0,
    showTendered: true,
    showChange: false,
  }
}

export function saleBill(input: {
  store: GroceryStore
  tagline: string
  orderNumber: string
  at: Date
  lines: CartLine[]
  subtotal: number
  discount: number
  tax: number
  total: number
  method: PayMethod
  methodLabel: string
  tendered: number | null
  change: number
  customer: string
}): BillCopy {
  const symbol = input.store.currencySymbol || 'Rs'
  const when = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: input.store.timezone || undefined,
  }).format(input.at)
  return {
    storeName: input.store.name || 'Your shop',
    tagline: input.tagline,
    address: input.store.address,
    phone: input.store.phone,
    orderNumber: input.orderNumber,
    when,
    lines: input.lines.map((line) => ({
      name: line.product.name,
      qty: qtyLabel(line.qty),
      rate: money(linePrice(line), symbol),
      amount: money(lineSubtotal(linePrice(line), line.qty), symbol),
    })),
    subtotal: money(input.subtotal, symbol),
    discount: money(input.discount, symbol),
    taxLabel: `Tax (${Math.round(input.store.taxRate * 100)}%)`,
    tax: money(input.tax, symbol),
    total: money(input.total, symbol),
    method: input.methodLabel,
    tendered: money(input.tendered ?? input.total, symbol),
    change: money(input.change, symbol),
    customer: input.customer || 'Walk-in customer',
    showDiscount: input.discount > 0,
    showTax: input.tax > 0,
    showTendered: input.method === 'cash',
    showChange: input.change > 0,
  }
}

export function CustomerBill({ layout, copy }: { layout: BillLayout; copy: BillCopy }) {
  return (
    <article className={`customer-bill style-${layout.style}`}>
      {layout.sections.map((id) => (
        <BillBlock key={id} id={id} layout={layout} copy={copy} />
      ))}
      <p className="bill-brand">Mentura POS</p>
    </article>
  )
}

function BillBlock({ id, layout, copy }: { id: BillSectionId; layout: BillLayout; copy: BillCopy }) {
  if (id === 'storeHeader') {
    return (
      <header className="bill-shop">
        {layout.style === 'invoice' ? <p className="bill-kicker">Tax invoice</p> : null}
        <strong>{copy.storeName}</strong>
        {copy.tagline ? <span>{copy.tagline}</span> : null}
        {copy.address ? <span>{copy.address}</span> : null}
        {copy.phone ? <span>{copy.phone}</span> : null}
      </header>
    )
  }
  if (id === 'billInfo') {
    return (
      <section className="bill-info">
        <p><span>Bill</span><strong>{copy.orderNumber}</strong></p>
        <p><span>Date</span><strong>{copy.when}</strong></p>
      </section>
    )
  }
  if (id === 'items') {
    return (
      <section className="bill-items">
        <p className="bill-cols"><span>Item</span><span>Qty</span><span>Amount</span></p>
        <ul>
          {copy.lines.map((line, index) => (
            <li key={`${line.name}-${index}`}>
              <span>
                <strong>{line.name}</strong>
                <em>{line.qty} × {line.rate}</em>
              </span>
              <span>{line.amount}</span>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  if (id === 'totals') {
    return (
      <section className="bill-totals">
        <p><span>Subtotal</span><strong>{copy.subtotal}</strong></p>
        {copy.showDiscount ? <p><span>Discount</span><strong>{copy.discount}</strong></p> : null}
        {copy.showTax ? <p><span>{copy.taxLabel}</span><strong>{copy.tax}</strong></p> : null}
        <p className="bill-total"><span>Total</span><strong>{copy.total}</strong></p>
      </section>
    )
  }
  if (id === 'payment') {
    return (
      <section className="bill-pay">
        <p><span>Paid by</span><strong>{copy.method}</strong></p>
        {copy.showTendered ? <p><span>Received</span><strong>{copy.tendered}</strong></p> : null}
        {copy.showChange ? <p><span>Change</span><strong>{copy.change}</strong></p> : null}
      </section>
    )
  }
  if (id === 'customer') {
    return (
      <section className="bill-customer">
        <p><span>Customer</span><strong>{copy.customer}</strong></p>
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
