import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import bakeryLogo from './assets/bakery-logo.png'
import groceryLogo from './assets/grocery-logo.png'
import pharmacyLogo from './assets/pharmacy-logo.png'
import restaurantLogo from './assets/restaurant-logo.png'
import retailLogo from './assets/retail-logo.png'
import textileLogo from './assets/textile-logo.png'
import {
  completeGrocerySale,
  lineKey,
  linePrice,
  lineSubtotal,
  lineTitle,
  loadGroceryCatalog,
  loadGroceryStores,
  money,
  storesForCategory,
  qtyLabel,
  qtyStep,
  round3,
  saleTotals,
  SHOP_CATEGORIES,
  shopTitle,
  type CartLine,
  type GroceryCategory,
  type LineExtra,
  type GroceryProduct,
  type GroceryStore,
  type PayMethod,
  type ShopCategory,
} from './grocery'
import { loadPeriodSummary } from './data'
import { CustomerBill, loadBill, loadStoreLogo, saleBill, type BillCopy, type BillLayout } from './bill'
import { printBill } from './printBill'
import { productPhoto } from './productPhotos'
import { IceScan } from './IceScan'
import { loadDeskCustomers, loadDeskPromotions, loadOpenShift, openDeskShift, recordCashMove, type DeskCustomer, type DeskPromotion, type DeskShift } from './groceryDesk'
import {
  addLoyaltyPoints,
  earnPoints,
  loadPrinterSettings,
  loadShopSettings,
  loadTables,
  playScanBeep,
  loadTickets,
  loadTillSettings,
  loyaltyBalance,
  modifiersFor,
  redeemDiscount,
  saveTickets,
  shopFlags,
  type KitchenTicket,
  type TillSettings,
} from './shopExtras'
import { saveHeldBills } from './cloudShop'
import { readRememberedStore, writeRememberedStore } from './prefs'
import { periodWindow } from './time'
import './grocery.css'

type HeldBill = { id: string; at: string; cart: CartLine[]; discount: string }

function heldKey(category: ShopCategory): string {
  return `mentura-held-bills-${category}`
}

type Sheet = 'cart' | 'pay' | 'done' | 'recall' | 'shift' | 'cash' | 'modifiers' | null

const STORE_PICK = 'mentura-grocery-store'

export function GroceryPos({
  client,
  category,
  onSignOut,
  onOpenPortal,
  docked = false,
  reloadToken = 0,
  cashier = 'Cashier',
}: {
  client: SupabaseClient
  category: ShopCategory
  onSignOut: () => void
  onOpenPortal: () => void
  docked?: boolean
  reloadToken?: number
  cashier?: string
}) {
  const [stores, setStores] = useState<GroceryStore[] | null>(null)
  const [storeId, setStoreId] = useState('')
  const [categories, setCategories] = useState<GroceryCategory[]>([])
  const [products, setProducts] = useState<GroceryProduct[]>([])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [discount, setDiscount] = useState('0')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [method, setMethod] = useState<PayMethod>('cash')
  const [tendered, setTendered] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [receipt, setReceipt] = useState<{ copy: BillCopy; layout: BillLayout; stockWarning: string } | null>(null)
  const [held, setHeld] = useState<HeldBill[]>(() => readHeld(category))
  const [customers, setCustomers] = useState<DeskCustomer[]>([])
  const [customerId, setCustomerId] = useState('')
  const [priceFor, setPriceFor] = useState<string | null>(null)
  const [priceDraft, setPriceDraft] = useState('')
  const [ticket, setTicket] = useState(ticketStamp)
  const [shift, setShift] = useState<DeskShift | null>(null)
  const [todaySales, setTodaySales] = useState(0)
  const [openingCash, setOpeningCash] = useState('0')
  const [cashKind, setCashKind] = useState<'paid_in' | 'paid_out'>('paid_in')
  const [cashAmount, setCashAmount] = useState('')
  const [showCustomers, setShowCustomers] = useState(false)
  const [mobileCart, setMobileCart] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [till, setTill] = useState<TillSettings>(() => loadTillSettings(''))
  const [scannerMode, setScannerMode] = useState<'camera' | 'wedge'>('camera')
  const [promos, setPromos] = useState<DeskPromotion[]>([])
  const [orderType, setOrderType] = useState<'dine-in' | 'takeaway' | 'delivery'>('dine-in')
  const [tableLabel, setTableLabel] = useState('')
  const [rxNumber, setRxNumber] = useState('')
  const [redeemPoints, setRedeemPoints] = useState('')
  const [modifierProduct, setModifierProduct] = useState<GroceryProduct | null>(null)
  const [modifierPick, setModifierPick] = useState<Record<string, string>>({})
  const printedBill = useRef('')
  const flags = shopFlags(category)

  useEffect(() => {
    if (!receipt || sheet === 'done' || !storeId) return
    const printer = loadPrinterSettings(storeId)
    document.documentElement.dataset.paper = printer.paper
    const order = receipt.copy.orderNumber
    if (!printer.enabled || !printer.autoPrint || printedBill.current === order) {
      setReceipt(null)
      return
    }
    printedBill.current = order
    let cancel = false
    const timer = window.setTimeout(() => {
      void printBill().finally(() => {
        if (!cancel) setReceipt(null)
      })
    }, 50)
    return () => {
      cancel = true
      window.clearTimeout(timer)
    }
  }, [sheet, receipt, storeId])

  useEffect(() => {
    let active = true
    loadGroceryStores(client)
      .then((rows) => {
        if (!active) return
        const mine = storesForCategory(rows, category)
        setStores(mine)
        const saved = localStorage.getItem(STORE_PICK) || readRememberedStore(true)
        const chosen = mine.find((row) => row.id === saved) ?? (mine.length === 1 ? mine[0] : null)
        if (chosen) setStoreId(chosen.id)
      })
      .catch((err: unknown) => {
        if (!active) return
        setStores([])
        setLoadError(err instanceof Error ? err.message : 'Could not load shops')
      })
    return () => {
      active = false
    }
  }, [client, category])

  useEffect(() => {
    if (!storeId) return
    let active = true
    setLoadError('')
    localStorage.setItem(STORE_PICK, storeId)
    writeRememberedStore(storeId, true)
    loadGroceryCatalog(client, storeId)
      .then((catalog) => {
        if (!active) return
        setCategories(catalog.categories)
        setProducts(catalog.products)
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Could not load products')
      })
    return () => {
      active = false
    }
  }, [client, storeId, reloadToken])

  const store = stores?.find((row) => row.id === storeId) ?? null
  const symbol = store?.currencySymbol || 'Rs'
  const discountValue = Number(discount) || 0
  const serviceExtras = flags.tables && orderType === 'dine-in' ? { servicePercent: till.servicePercent, cover: till.coverCharge } : undefined
  const totals = useMemo(
    () => saleTotals(cart, store?.taxRate ?? 0, discountValue, serviceExtras),
    [cart, store?.taxRate, discountValue, serviceExtras?.servicePercent, serviceExtras?.cover],
  )
  useEffect(() => {
    if (!docked || !store) return
    let active = true
    loadOpenShift(client, store.id)
      .then((row) => {
        if (active) setShift(row)
      })
      .catch(() => {
        if (active) setShift(null)
      })
    loadDeskCustomers(client, store.id)
      .then((rows) => {
        if (active) setCustomers(rows)
      })
      .catch(() => {
        if (active) setCustomers([])
      })
    const range = periodWindow('today', store.timezone, '', '')
    if (range) {
      loadPeriodSummary(client, store.id, range, store.timezone)
        .then((summary) => {
          if (active) setTodaySales(summary.sales)
        })
        .catch(() => undefined)
    }
    return () => {
      active = false
    }
  }, [docked, client, store, receipt])

  const itemCount = cart.reduce((sum, line) => sum + (line.qty > 0 ? 1 : 0), 0)

  useEffect(() => {
    if (sheet !== 'pay') return
    setTendered(totals.total.toFixed(2))
  }, [sheet, totals.total])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      if (categoryId && product.categoryLocalId !== categoryId) return false
      if (!needle) return true
      return product.name.toLowerCase().includes(needle) || product.barcode.toLowerCase().includes(needle)
    })
  }, [products, query, categoryId])

  useEffect(() => {
    if (!storeId) return
    setTill(loadTillSettings(storeId))
    const shop = loadShopSettings(storeId)
    setScannerMode(shop.scannerMode)
    document.documentElement.dataset.paper = loadPrinterSettings(storeId).paper
    loadDeskPromotions(client, storeId).then(setPromos).catch(() => setPromos([]))
  }, [client, storeId])

  function openCheckout() {
    setError('')
    setMobileCart(false)
    setSheet('pay')
    const pick = (rows: DeskCustomer[]) => {
      const selected = rows.find((row) => row.localId === customerId)
      setMethod(selected && selected.creditLimit > 0 ? 'credit' : 'cash')
    }
    if (!store) {
      pick(customers)
      return
    }
    loadDeskCustomers(client, store.id)
      .then((rows) => {
        setCustomers(rows)
        pick(rows)
      })
      .catch(() => {
        setCustomers([])
        setMethod('cash')
      })
  }

  function addLine(product: GroceryProduct, qty: number, extras: LineExtra[] = []) {
    if (qty <= 0) return
    setError('')
    const key = lineKey({ product, qty, extras })
    setCart((current) => {
      const existing = current.find((line) => lineKey(line) === key)
      if (!existing) return [...current, { product, qty: round3(qty), extras }]
      return current.map((line) => (lineKey(line) === key ? { ...line, qty: round3(line.qty + qty) } : line))
    })
  }

  function addProduct(product: GroceryProduct) {
    if (!till.allowNegativeStock && product.stockQty <= 0) {
      setError(`${product.name} is out of stock. Edit it and set the stock before selling.`)
      return
    }
    const groups = flags.modifiers && store ? modifiersFor(store.id, product.id) : []
    if (groups.length > 0) {
      setModifierProduct(product)
      setModifierPick({})
      setSheet('modifiers')
      return
    }
    addLine(product, 1, [])
  }

  function changeQty(key: string, delta: number) {
    setCart((current) =>
      current.flatMap((line) => {
        if (lineKey(line) !== key) return [line]
        const next = round3(line.qty + delta)
        if (next <= 0) return []
        return [{ ...line, qty: next }]
      }),
    )
  }

  function onSearchKey(key: string) {
    if (key !== 'Enter') return
    const code = query.trim().toLowerCase()
    if (!code) return
    const match = products.find((product) => product.barcode.trim().toLowerCase() === code)
    if (!match || (!till.allowNegativeStock && match.stockQty <= 0)) return
    if (storeId && loadShopSettings(storeId).beepOnScan) playScanBeep()
    addProduct(match)
    setQuery('')
  }

  function applyScan(code: string) {
    const needle = code.trim().toLowerCase()
    setScanning(false)
    if (!needle) return
    const match = products.find(
      (product) => product.barcode.trim().toLowerCase() === needle || product.name.trim().toLowerCase() === needle,
    )
    if (!match) {
      setQuery(code.trim())
      setError('No product matches that barcode')
      return
    }
    setQuery('')
    setError('')
    if (storeId && loadShopSettings(storeId).beepOnScan) playScanBeep()
    addProduct(match)
  }

  async function pay() {
    if (!store || busy) return
    if (method === 'credit' && creditOver && creditCustomer) {
      const left = creditLeft ?? 0
      setError(
        left <= 0
          ? `${creditCustomer.name} has reached the credit limit of ${money(creditCustomer.creditLimit, symbol)}.`
          : `${creditCustomer.name} can take ${money(left, symbol)} more on credit. This bill is ${money(totals.total, symbol)}.`,
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      const sold = cart
      const paidMethod = method
      const paidTendered = method === 'cash' ? Number(tendered) : null
      const paidCustomer = customerName || 'Walk-in customer'
      const saleExtras = {
        servicePercent: serviceExtras?.servicePercent ?? 0,
        cover: serviceExtras?.cover ?? 0,
        orderType: flags.tables ? orderType : undefined,
        tableLabel: flags.tables && orderType === 'dine-in' ? tableLabel : undefined,
        prescription: flags.prescriptions ? rxNumber.trim() : undefined,
      }
      const sale = await completeGrocerySale(
        client,
        store.id,
        sold,
        store.taxRate,
        discountValue,
        paidMethod,
        paidTendered,
        customerId || undefined,
        saleExtras,
      )
      if (flags.loyalty && till.loyaltyEnabled && customerId) {
        const spent = Number(redeemPoints) || 0
        if (spent > 0) addLoyaltyPoints(store.id, customerId, -spent)
        addLoyaltyPoints(store.id, customerId, earnPoints(sale.total, till))
      }
      if (flags.kitchen && orderType !== 'delivery') {
        const tickets = loadTickets(store.id)
        const ticket: KitchenTicket = {
          id: crypto.randomUUID(),
          number: sale.orderNumber,
          table: orderType === 'dine-in' ? tableLabel || 'Dine in' : 'Takeaway',
          orderType,
          items: sold.map((line) => ({ name: lineTitle(line), qty: line.qty })),
          status: 'sent',
          createdAt: new Date().toISOString(),
        }
        saveTickets(store.id, [ticket, ...tickets].slice(0, 40))
      }
      const printer = loadPrinterSettings(store.id)
      const copy = saleBill({
        store,
        tagline: localStorage.getItem(`mentura-tagline-${store.id}`) ?? '',
        logoUrl: loadStoreLogo(store.id) || CategoryPickLogos[category],
        logoIsCustom: Boolean(loadStoreLogo(store.id)),
        orderNumber: sale.orderNumber,
        at: new Date(),
        lines: sold,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: sale.total,
        method: paidMethod,
        change: sale.change,
        customer: paidCustomer,
        cashier,
        prescription: flags.prescriptions ? rxNumber.trim() : '',
      })
      setReceipt(printer.enabled && printer.autoPrint ? { stockWarning: sale.stockWarning, layout: loadBill(store.id), copy } : null)
      if (sale.stockWarning) setError(`Sale saved. Stock did not update: ${sale.stockWarning}`)
      if (paidMethod === 'credit') {
        const nextCustomers = await loadDeskCustomers(client, store.id)
        setCustomers(nextCustomers)
      }
      setMobileCart(false)
      setCart([])
      setDiscount('0')
      setTicket(ticketStamp())
      setSheet(null)
      setTendered('')
      setRedeemPoints('')
      setRxNumber('')
      const fresh = await loadGroceryCatalog(client, store.id)
      setProducts(fresh.products)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed')
    } finally {
      setBusy(false)
    }
  }

  if (!stores) {
    return (
      <main className="grocery-gate">
        <p className="grocery-status">Opening the till</p>
      </main>
    )
  }

  if (!store) {
    return (
      <main className="grocery-gate">
        <section>
          <h1>{stores.length === 0 ? 'No shop yet' : 'Choose a shop'}</h1>
          <p>{stores.length === 0 ? 'The shop could not be opened. Sign out and try again.' : 'This till has more than one shop.'}</p>
          {loadError ? <p className="g-error">{loadError}</p> : null}
          {stores.map((row) => (
            <button key={row.id} type="button" className="g-pay" onClick={() => setStoreId(row.id)}>
              {row.name}
            </button>
          ))}
          <button type="button" className="grocery-link" onClick={onSignOut}>
            Sign out
          </button>
        </section>
      </main>
    )
  }

  const cashShort = method === 'cash' && (Number(tendered) || 0) + 0.009 < totals.total
  const creditCustomer = customers.find((row) => row.localId === customerId) ?? null
  const creditLeft = creditCustomer && creditCustomer.creditLimit > 0
    ? Math.max(0, creditCustomer.creditLimit - creditCustomer.creditBalance)
    : null
  const creditOver = method === 'credit' && creditLeft != null && totals.total > creditLeft + 0.009
  const logoUrl = CategoryPickLogos[category]
  const categoryLabel = SHOP_CATEGORIES.find((item) => item.id === category)?.label ?? 'Grocery'

  const customerName = customers.find((row) => row.localId === customerId)?.name
  const orderLines = (
    <ul className="g-lines">
      {cart.map((line) => (
        <li key={lineKey(line)} className="g-line">
          <div>
            <p className="g-line-name">{lineTitle(line)}</p>
            <p className="g-line-meta">{money(lineSubtotal(linePrice(line), line.qty), symbol)}</p>
          </div>
          <div className="g-stepper">
            <button type="button" aria-label={`Decrease ${line.product.name}`} onClick={() => changeQty(lineKey(line), -qtyStep(line.product.unit))}>
              −
            </button>
            <span>{qtyLabel(line.qty)}</span>
            <button type="button" aria-label={`Increase ${line.product.name}`} onClick={() => changeQty(lineKey(line), qtyStep(line.product.unit))}>
              +
            </button>
          </div>
        </li>
      ))}
    </ul>
  )

  function holdBill() {
    if (!store || cart.length === 0) return
    const bill: HeldBill = { id: crypto.randomUUID(), at: new Date().toISOString(), cart, discount }
    const next = [bill, ...held].slice(0, 12)
    setHeld(next)
    writeHeld(store.id, category, next)
    setCart([])
    setDiscount('0')
    setTicket(ticketStamp())
    setSheet(null)
  }

  return (
    <div className={docked ? 'grocery grocery-docked pos-shell' : 'grocery'} data-category={category}>
      {docked ? null : (
      <header className="grocery-top">
        <img className="grocery-logo" src={logoUrl} alt={`POS ${categoryLabel}`} />
        <div className="grocery-shop">
          {stores.length > 1 ? (
            <select
              aria-label="Shop"
              value={store.id}
              onChange={(event) => {
                setStoreId(event.target.value)
                setCart([])
                setCategoryId(null)
                setQuery('')
              }}
            >
              {stores.map((row) => {
                const known = SHOP_CATEGORIES.find((item) => item.id === row.category)
                return (
                  <option key={row.id} value={row.id}>
                    {known ? shopTitle(known.id) : row.name}
                  </option>
                )
              })}
            </select>
          ) : (
            <strong>{shopTitle(category)}</strong>
          )}
          <button type="button" className="grocery-link" onClick={onOpenPortal}>
            Portal
          </button>
          <button type="button" className="grocery-link" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>
      )}

      <div className={docked ? 'pos-split' : 'pos-stack'}>
      <div className="pos-catalog">
      <label className="grocery-search">
        <span className="sr">Search products or scan a barcode</span>
        <input
          value={query}
          placeholder="Search products or scan barcode..."
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => onSearchKey(event.key)}
        />
        {query ? (
          <button type="button" className="ice-clear" onClick={() => setQuery('')}>
            Clear
          </button>
        ) : (
          <span className="scan-mark" aria-hidden="true">⌗</span>
        )}
      </label>
      {scannerMode === 'camera' ? (
        <button type="button" className="ice-scan-open" onClick={() => setScanning(true)}>
          Scan barcode
        </button>
      ) : null}
      {flags.tables ? (
        <div className="grocery-chips">
          {(['dine-in', 'takeaway', 'delivery'] as const).map((type) => (
            <button key={type} type="button" className={orderType === type ? 'on' : ''} onClick={() => setOrderType(type)}>
              {type === 'dine-in' ? 'Dine in' : type === 'takeaway' ? 'Takeaway' : 'Delivery'}
            </button>
          ))}
          {orderType === 'dine-in' ? (
            <select aria-label="Table" value={tableLabel} onChange={(event) => setTableLabel(event.target.value)}>
              <option value="">No table</option>
              {loadTables(store.id).map((table) => (
                <option key={table.id} value={table.label}>{table.label} · {table.status}</option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}

      {categories.length > 0 ? (
        <div className="grocery-chips">
          <button type="button" className={categoryId === null ? 'on' : ''} onClick={() => setCategoryId(null)}>
            All
          </button>
          {categories.map((category) => (
            <button
              key={category.localId}
              type="button"
              className={categoryId === category.localId ? 'on' : ''}
              onClick={() => setCategoryId(categoryId === category.localId ? null : category.localId)}
            >
              {category.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grocery-grid">
        {loadError ? <p className="grocery-banner">{loadError}</p> : null}
        {error && sheet !== 'pay' ? <p className="grocery-banner">{error}</p> : null}
        {visible.length === 0 ? (
          <div className="pos-empty">
            <span className="pos-empty-icon" aria-hidden="true">▢</span>
            <strong>No products found</strong>
            <p>Try a different search or category</p>
          </div>
        ) : null}
        {visible.map((product) => {
          const out = product.stockQty <= 0
          const floor = Math.max(product.reorderPoint, till.lowStockThreshold)
          const low = !out && floor > 0 && product.stockQty <= floor
          const pickedQty = cart.filter((line) => line.product.id === product.id).reduce((sum, line) => sum + line.qty, 0)
          const photo = productPhoto(product.id, product.name)
          return (
            <button
              key={product.id}
              type="button"
              className={pickedQty > 0 ? 'g-card ice-picked' : 'g-card'}
              onClick={() => addProduct(product)}
            >
              <span className="g-art">
                {photo ? <img src={photo} alt="" /> : <BagIcon />}
                {low ? (
                  <span className="g-badge">
                    {flags.minStock ? 'Restock' : 'Low'}: {qtyLabel(product.stockQty)} {product.unit}
                  </span>
                ) : null}
                {pickedQty > 0 ? <span className="ice-picked-qty">{qtyLabel(pickedQty)}</span> : null}
              </span>
              <span className="g-meta">
                <span className="g-name">{product.name}</span>
                <span className="ice-unit">{product.unit} · {out ? 'Out' : `${qtyLabel(product.stockQty)} in stock`}</span>
                <span className="g-price">{money(product.price, symbol)}</span>
              </span>
            </button>
          )
        })}
      </div>
      </div>
      {docked ? (
        <aside className={mobileCart ? 'pos-order ice-cart-open' : 'pos-order'}>
          <header className="pos-order-head">
            <h2>Current Order</h2>
            <p>{ticket}</p>
            <button type="button" className="ice-cart-close" onClick={() => setMobileCart(false)}>
              Close
            </button>
          </header>
          <div className="pos-order-actions">
            <button type="button" disabled={cart.length === 0} onClick={holdBill}>Hold</button>
            <button type="button" disabled={held.length === 0} onClick={() => setSheet('recall')}>Recall</button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => {
                if (cart.length > 0 && !window.confirm('Clear this order?')) return
                setCart([])
                setDiscount('0')
                setTicket(ticketStamp())
              }}
            >
              Clear
            </button>
          </div>
          {shift ? null : (
            <div className="pos-shift-note">
              <p>Open a shift before accepting payment.</p>
              <button type="button" onClick={() => setSheet('shift')}>Open shift</button>
            </div>
          )}
          <div className="pos-cash-links">
            <button type="button" onClick={() => { setCashKind('paid_in'); setSheet('cash') }}>Paid In</button>
            <button type="button" onClick={() => { setCashKind('paid_out'); setSheet('cash') }}>Paid Out</button>
            <button type="button" onClick={() => setSheet('shift')}>Drawer</button>
          </div>
          <div className="pos-order-body">
            {cart.length === 0 ? (
              <div className="pos-empty">
                <span className="pos-empty-icon" aria-hidden="true">🛒</span>
                <strong>Cart is empty</strong>
                <p>Tap products on the left to add them</p>
              </div>
            ) : orderLines}
          </div>
          <div className="pos-totals">
            <p><span>Subtotal</span><strong>{money(totals.subtotal, symbol)}</strong></p>
            <label>
              <span>Discount</span>
              <input aria-label="Discount" inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} />
            </label>
            {promos.some((promo) => promo.active) ? (
              <label>
                <span>Promotion</span>
                <select
                  aria-label="Promotion"
                  defaultValue=""
                  onChange={(event) => {
                    const promo = promos.find((item) => item.id === event.target.value)
                    if (!promo) return
                    setDiscount(String(Math.round(totals.subtotal * (promo.value / 100) * 100) / 100))
                  }}
                >
                  <option value="">None</option>
                  {promos.filter((promo) => promo.active).map((promo) => (
                    <option key={promo.id} value={promo.id}>{promo.name} · {promo.value}%</option>
                  ))}
                </select>
              </label>
            ) : null}
            <p><span>Tax ({Math.round(store.taxRate * 100)}%)</span><strong>{money(totals.tax, symbol)}</strong></p>
            {totals.service > 0 ? <p><span>Service</span><strong>{money(totals.service, symbol)}</strong></p> : null}
            {totals.cover > 0 ? <p><span>Cover</span><strong>{money(totals.cover, symbol)}</strong></p> : null}
            <p className="pos-grand"><span>TOTAL</span><strong>{money(totals.total, symbol)}</strong></p>
          </div>
          <button type="button" className="pos-customer" onClick={() => setShowCustomers((open) => !open)}>
            {customerName || 'Walk-in Customer'}
          </button>
          {showCustomers ? (
            <select aria-label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              <option value="">Walk-in Customer</option>
              {customers.map((customer) => (
                <option key={customer.localId} value={customer.localId}>{customer.name}</option>
              ))}
            </select>
          ) : null}
          {error && sheet !== 'pay' ? <p className="g-error">{error}</p> : null}
          <button
            type="button"
            className="pos-charge"
            disabled={cart.length === 0}
            onClick={openCheckout}
          >
            {cart.length === 0 ? 'Add items to proceed' : `Charge ${money(totals.total, symbol)}`}
          </button>
          <p className="pos-today"><span>Today's Sales</span><strong>{money(todaySales, symbol)}</strong></p>
        </aside>
      ) : null}
      </div>

      {cart.length > 0 && sheet !== 'pay' && sheet !== 'done' ? (
        <button type="button" className="ice-cart-bar" onClick={openCheckout}>
          <span>{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
          <strong>{money(totals.total, symbol)}</strong>
          <em>Checkout</em>
        </button>
      ) : null}

      {sheet ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => { setSheet(null); setReceipt(null) }}>
          <section className="g-sheet" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            {sheet === 'modifiers' && modifierProduct && store ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  const groups = modifiersFor(store.id, modifierProduct.id)
                  const extras: LineExtra[] = []
                  for (const group of groups) {
                    const picked = group.options.find((option) => option.id === modifierPick[group.id])
                    if (group.required && !picked) {
                      setError(`Choose ${group.name}`)
                      return
                    }
                    if (picked) extras.push({ name: picked.name, price: picked.price })
                  }
                  setError('')
                  addLine(modifierProduct, 1, extras)
                  setSheet(null)
                }}
              >
                <header className="g-sheet-head">
                  <h2>{modifierProduct.name}</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(null)}>Close</button>
                </header>
                {modifiersFor(store.id, modifierProduct.id).map((group) => (
                  <label key={group.id}>
                    {group.name}
                    <select value={modifierPick[group.id] ?? ''} onChange={(event) => setModifierPick((current) => ({ ...current, [group.id]: event.target.value }))}>
                      <option value="">Choose</option>
                      {group.options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}{option.price ? ` +${money(option.price, symbol)}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {error ? <p className="g-error">{error}</p> : null}
                <button type="submit" className="g-pay">Add to order</button>
              </form>
            ) : null}

            {sheet === 'cart' ? (
              <>
                <header className="g-sheet-head">
                  <h2>Current order</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(null)}>
                    Close
                  </button>
                </header>
                {cart.length === 0 ? <p className="grocery-empty">The order is empty.</p> : null}
                <ul className="g-lines">
                  {cart.map((line) => (
                    <li key={lineKey(line)} className="g-line">
                      <div>
                        <p className="g-line-name">{lineTitle(line)}</p>
                        <p className="g-line-meta">{money(lineSubtotal(linePrice(line), line.qty), symbol)}</p>
                        {priceFor === lineKey(line) ? (
                          <form
                            className="desk-inline"
                            onSubmit={(event) => {
                              event.preventDefault()
                              const next = Number(priceDraft)
                              setCart((current) =>
                                current.map((row) =>
                                  lineKey(row) === lineKey(line) ? { ...row, price: Number.isFinite(next) ? next : row.price } : row,
                                ),
                              )
                              setPriceFor(null)
                            }}
                          >
                            <input inputMode="decimal" value={priceDraft} onChange={(event) => setPriceDraft(event.target.value)} />
                            <button type="submit" className="g-pay slim">Set</button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="grocery-link"
                            onClick={() => {
                              setPriceFor(lineKey(line))
                              setPriceDraft(String(linePrice(line)))
                            }}
                          >
                            Price {money(linePrice(line), symbol)}
                          </button>
                        )}
                      </div>
                      <div className="g-stepper">
                        <button type="button" aria-label={`Decrease ${line.product.name}`} onClick={() => changeQty(lineKey(line), -qtyStep(line.product.unit))}>
                          −
                        </button>
                        <span>{qtyLabel(line.qty)}</span>
                        <button type="button" aria-label={`Increase ${line.product.name}`} onClick={() => changeQty(lineKey(line), qtyStep(line.product.unit))}>
                          +
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                <footer className="g-foot">
                  <label>
                    Discount
                    <input inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} />
                  </label>
                  <p className="g-tax">Subtotal {money(totals.subtotal, symbol)}</p>
                  {totals.discountAmount > 0 ? <p className="g-tax">Discount {money(totals.discountAmount, symbol)}</p> : null}
                  {totals.tax > 0 ? <p className="g-tax">Tax {money(totals.tax, symbol)}</p> : null}
                  <p className="g-due">
                    Total <strong>{money(totals.total, symbol)}</strong>
                  </p>
                  <div className="desk-inline">
                    <button
                      type="button"
                      className="g-pay ghost"
                      disabled={cart.length === 0}
                      onClick={() => {
                        const bill: HeldBill = {
                          id: crypto.randomUUID(),
                          at: new Date().toISOString(),
                          cart,
                          discount,
                        }
                        const next = [bill, ...held].slice(0, 12)
                        setHeld(next)
                        writeHeld(store.id, category, next)
                        setCart([])
                        setDiscount('0')
                        setSheet(null)
                      }}
                    >
                      Hold
                    </button>
                    <button type="button" className="g-pay ghost" disabled={held.length === 0} onClick={() => setSheet('recall')}>
                      Recall {held.length > 0 ? held.length : ''}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="g-pay"
                    disabled={cart.length === 0}
                    onClick={openCheckout}
                  >
                    Pay {money(totals.total, symbol)}
                  </button>
                </footer>
              </>
            ) : null}

            {sheet === 'pay' ? (
              <>
                <header className="g-sheet-head">
                  <h2>Checkout</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(null)}>
                    Back
                  </button>
                </header>
                <h3 className="bill-items-title">Bill items</h3>
                {cart.length === 0 ? <p className="grocery-empty">No items on this bill.</p> : orderLines}
                <p className="g-due">
                  Charge <strong>{money(totals.total, symbol)}</strong>
                </p>
                <div className="g-methods wrap">
                  {(['cash', 'card', 'upi', 'credit'] as PayMethod[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={item === method ? 'on' : ''}
                      onClick={() => {
                        setMethod(item)
                        if (item === 'credit') {
                          loadDeskCustomers(client, store.id).then(setCustomers).catch(() => setCustomers([]))
                        }
                      }}
                    >
                      {item === 'upi' ? (category === 'icecream' ? 'Transfer' : 'UPI') : item[0].toUpperCase() + item.slice(1)}
                    </button>
                  ))}
                </div>
                <label>
                  Customer
                  <select
                    value={customerId}
                    onChange={(event) => {
                      setCustomerId(event.target.value)
                      if (method === 'credit') {
                        loadDeskCustomers(client, store.id).then(setCustomers).catch(() => setCustomers([]))
                      }
                    }}
                  >
                    <option value="">{method === 'credit' ? 'Choose a customer' : 'Walk-in'}</option>
                    {customers.map((customer) => (
                      <option key={customer.localId} value={customer.localId}>
                        {customer.name}
                        {customer.creditLimit > 0 ? ` (${money(Math.max(0, customer.creditLimit - customer.creditBalance), symbol)} left)` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {method === 'credit' && !creditCustomer ? <p className="g-error">Choose a customer to see the credit left.</p> : null}
                {method === 'credit' && creditCustomer ? (
                  <div className={creditOver ? 'credit-room over' : 'credit-room'}>
                    <p><span>Credit limit</span><strong>{money(creditCustomer.creditLimit, symbol)}</strong></p>
                    <p><span>Already used</span><strong>{money(creditCustomer.creditBalance, symbol)}</strong></p>
                    <p>
                      <span>Remaining</span>
                      <strong>{creditCustomer.creditLimit > 0 ? money(creditLeft ?? 0, symbol) : 'No limit'}</strong>
                    </p>
                    {creditCustomer.creditLimit > 0 && creditOver ? (
                      <p className="g-error">
                        {creditLeft != null && creditLeft <= 0
                          ? `${creditCustomer.name} has no credit left.`
                          : `This bill is ${money(totals.total, symbol)}. Only ${money(creditLeft ?? 0, symbol)} is left.`}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {method === 'upi' && till.upiId ? <p>Pay {category === 'icecream' ? 'transfer' : 'UPI'} to {till.upiId}</p> : null}
                {flags.prescriptions ? (
                  <label>
                    Prescription no.
                    <input value={rxNumber} onChange={(event) => setRxNumber(event.target.value)} />
                  </label>
                ) : null}
                {flags.loyalty && till.loyaltyEnabled && customerId ? (
                  <label>
                    Points to redeem ({loyaltyBalance(store.id, customerId)} available)
                    <input inputMode="numeric" value={redeemPoints} onChange={(event) => setRedeemPoints(event.target.value)} />
                    <button
                      type="button"
                      className="g-pay ghost"
                      onClick={() => {
                        const points = Number(redeemPoints) || 0
                        const off = redeemDiscount(points, loyaltyBalance(store.id, customerId), totals.subtotal, till)
                        setDiscount(String(off))
                      }}
                    >
                      Apply points
                    </button>
                  </label>
                ) : null}
                {method === 'cash' ? (
                  <label>
                    Cash received
                    <input inputMode="decimal" value={tendered} onChange={(event) => setTendered(event.target.value)} />
                  </label>
                ) : null}
                {method === 'cash' && tendered !== '' && !cashShort ? (
                  <p className="g-ok">Change {money(Math.max(0, Number(tendered) - totals.total), symbol)}</p>
                ) : null}
                {error ? <p className="g-error">{error}</p> : null}
                <button
                  type="button"
                  className="g-pay"
                  disabled={busy || cart.length === 0 || cashShort || creditOver || (method === 'credit' && !customerId)}
                  onClick={() => void pay()}
                >
                  {busy ? 'Saving…' : 'Complete sale'}
                </button>
              </>
            ) : null}

            {sheet === 'recall' ? (
              <>
                <header className="g-sheet-head">
                  <h2>Held bills</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(cart.length > 0 ? 'pay' : null)}>
                    Back
                  </button>
                </header>
                <ul className="desk-list">
                  {held.map((bill) => (
                    <li key={bill.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setCart(bill.cart)
                          setDiscount(bill.discount)
                          const next = held.filter((row) => row.id !== bill.id)
                          setHeld(next)
                          writeHeld(store.id, category, next)
                          setSheet('pay')
                        }}
                      >
                        <strong>{bill.cart.length} items</strong>
                        <span>{new Date(bill.at).toLocaleString()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {sheet === 'shift' ? (
              <form
                className="g-weigh"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!store) return
                  setBusy(true)
                  const task = shift
                    ? Promise.resolve()
                    : openDeskShift(client, store.id, Number(openingCash) || 0).then(() => loadOpenShift(client, store.id))
                  task
                    .then((next) => {
                      if (next) setShift(next)
                      setSheet(null)
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open the shift'))
                    .finally(() => setBusy(false))
                }}
              >
                <header className="g-sheet-head">
                  <h2>{shift ? 'Drawer' : 'Open shift'}</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(null)}>Close</button>
                </header>
                {shift ? (
                  <p>The drawer opened with {money(shift.opening, symbol)}.</p>
                ) : (
                  <label>
                    Opening cash
                    <input inputMode="decimal" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} />
                  </label>
                )}
                {error ? <p className="g-error">{error}</p> : null}
                {shift ? null : <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Opening…' : 'Open shift'}</button>}
              </form>
            ) : null}

            {sheet === 'cash' ? (
              <form
                className="g-weigh"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!store || !shift) {
                    setError('Open a shift before moving cash')
                    return
                  }
                  setBusy(true)
                  recordCashMove(client, store.id, shift.id, cashKind, Number(cashAmount) || 0, cashKind === 'paid_in' ? 'Paid in' : 'Paid out')
                    .then(() => {
                      setCashAmount('')
                      setSheet(null)
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the cash movement'))
                    .finally(() => setBusy(false))
                }}
              >
                <header className="g-sheet-head">
                  <h2>{cashKind === 'paid_in' ? 'Paid in' : 'Paid out'}</h2>
                  <button type="button" className="grocery-close" onClick={() => setSheet(null)}>Close</button>
                </header>
                <label>
                  Amount
                  <input inputMode="decimal" value={cashAmount} onChange={(event) => setCashAmount(event.target.value)} />
                </label>
                {error ? <p className="g-error">{error}</p> : null}
                <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
              </form>
            ) : null}

            {sheet === 'done' && receipt ? (
              <div className="g-done">
                <div className="bill-actions">
                  <p className="g-ok">Payment successful</p>
                  {receipt.copy.showChange ? <p className="g-ok">Give change {receipt.copy.change}</p> : null}
                  {receipt.stockWarning ? <p className="g-error">Sale saved. Stock did not update: {receipt.stockWarning}</p> : null}
                  <button
                    type="button"
                    className="g-pay ghost"
                    onClick={() => {
                      if (storeId) document.documentElement.dataset.paper = loadPrinterSettings(storeId).paper
                      window.print()
                    }}
                  >
                    Print receipt
                  </button>
                  <button
                    type="button"
                    className="g-pay"
                    onClick={() => {
                      setReceipt(null)
                      setSheet(null)
                    }}
                  >
                    New sale
                  </button>
                </div>
                <CustomerBill layout={receipt.layout} copy={receipt.copy} />
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
      {receipt && sheet !== 'done'
        ? createPortal(
            <div className="g-done sale-print-host" aria-hidden="true">
              <CustomerBill layout={receipt.layout} copy={receipt.copy} />
            </div>,
            document.body,
          )
        : null}
      {scanning ? <IceScan onCode={applyScan} onClose={() => setScanning(false)} /> : null}
    </div>
  )
}

export const CategoryPickLogos: Record<ShopCategory, string> = {
  grocery: groceryLogo,
  textile: textileLogo,
  pharmacy: pharmacyLogo,
  restaurant: restaurantLogo,
  bakery: bakeryLogo,
  bubbletea: restaurantLogo,
  retail: retailLogo,
  icecream: bakeryLogo,
  hardware: retailLogo,
}

function ticketStamp(): string {
  const now = new Date()
  const part = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}${part(now.getSeconds())}`
}

function readHeld(category: ShopCategory): HeldBill[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(heldKey(category)) || '[]') as HeldBill[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeHeld(storeId: string, category: ShopCategory, bills: HeldBill[]) {
  localStorage.setItem(heldKey(category), JSON.stringify(bills))
  saveHeldBills(storeId, category, bills)
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M6 8h12l-1 12H7L6 8zm3-1a3 3 0 0 1 6 0h2a1 1 0 0 1 1 1.08l-1.2 13.2A2 2 0 0 1 14.82 23H9.18a2 2 0 0 1-1.98-1.72L6 8.08A1 1 0 0 1 7 7h2zm2 0h2a1 1 0 0 0-2 0z"
      />
    </svg>
  )
}
