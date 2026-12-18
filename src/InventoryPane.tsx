import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { type GroceryStore } from './grocery'
import { parseQty, qty } from './format'
import {
  COVER_DAYS,
  applyStockMove,
  completeStockTake,
  daysOfCover,
  loadDeskBatches,
  loadDeskMoves,
  loadDeskProducts,
  loadNetSoldSince,
  needsReorder,
  suggestReorder,
  type DeskBatch,
  type DeskMove,
  type DeskProduct,
  type StockMoveKind,
} from './groceryDesk'
import { formatWhen, todayYmd } from './time'

type InvTab = 'stock' | 'reorder' | 'expiry' | 'history' | 'count'

export function InventoryPane({
  client,
  store,
  onChanged,
}: {
  client: SupabaseClient
  store: GroceryStore
  onChanged: () => void
}) {
  const [products, setProducts] = useState<DeskProduct[]>([])
  const [moves, setMoves] = useState<DeskMove[]>([])
  const [batches, setBatches] = useState<DeskBatch[]>([])
  const [sold, setSold] = useState<Record<string, number>>({})
  const [tab, setTab] = useState<InvTab>('stock')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [action, setAction] = useState<{ product: DeskProduct; kind: StockMoveKind; qty?: number } | null>(null)
  const [counts, setCounts] = useState<Record<string, string>>({})

  async function reload() {
    const since = new Date(Date.now() - COVER_DAYS * 24 * 60 * 60 * 1000).toISOString()
    const [nextProducts, nextMoves, nextBatches, nextSold] = await Promise.all([
      loadDeskProducts(client, store.id),
      loadDeskMoves(client, store.id),
      loadDeskBatches(client, store.id),
      loadNetSoldSince(client, store.id, since),
    ])
    setProducts(nextProducts.filter((product) => product.active))
    setMoves(nextMoves)
    setBatches(nextBatches.filter((batch) => batch.qty > 0 && batch.expiryDate))
    setSold(nextSold)
    setCounts(Object.fromEntries(nextProducts.filter((product) => product.active).map((product) => [product.id, String(product.stockQty)])))
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load inventory'))
  }, [client, store.id])

  const needle = query.trim().toLowerCase()
  const visible = products.filter((product) => product.name.toLowerCase().includes(needle) || product.barcode.toLowerCase().includes(needle))
  const names = useMemo(() => new Map(products.map((product) => [product.localId, product.name])), [products])
  const soldOf = (product: DeskProduct) => sold[product.localId] ?? 0
  const toBuy = products
    .filter((product) => needsReorder(product, soldOf(product)))
    .sort((a, b) => coverRank(a, soldOf(a)) - coverRank(b, soldOf(b)))
  const today = todayYmd(store.timezone)
  const soonLimit = addDaysYmd(today, 14)
  const watchLimit = addDaysYmd(today, 30)
  const expiring = batches
    .map((batch) => ({ batch, day: (batch.expiryDate ?? '').slice(0, 10) }))
    .filter((row) => row.day && row.day <= watchLimit)
    .sort((a, b) => a.day.localeCompare(b.day))
  const expiringSoon = expiring.filter((row) => row.day <= soonLimit).length
  const outCount = products.filter((product) => product.stockQty <= 0).length

  const tabs: { id: InvTab; label: string }[] = [
    { id: 'stock', label: 'Stock' },
    { id: 'reorder', label: 'To buy' },
    { id: 'expiry', label: 'Expiring' },
    { id: 'history', label: 'Changes' },
    { id: 'count', label: 'Count' },
  ]

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Inventory</h1>
      </header>
      <div className="products-tabs inv-tabs" role="tablist">
        {tabs.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'on' : ''} onClick={() => { setTab(item.id); setSaved('') }}>
            {item.label}
          </button>
        ))}
      </div>
      {error ? <p className="g-error products-error">{error}</p> : null}
      {saved ? <p className="g-ok products-error">{saved}</p> : null}
      <div className="products-body">
        <div className="report-kpis inv-kpis">
          <article><strong>{toBuy.length}</strong><span>To buy</span></article>
          <article><strong>{outCount}</strong><span>Out of stock</span></article>
          <article><strong>{expiringSoon}</strong><span>Expiring soon</span></article>
        </div>
        {tab === 'stock' || tab === 'reorder' || tab === 'expiry' ? (
          <label className="products-search inv-search">
            <span className="sr">Search stock</span>
            <input value={query} placeholder="Search stock..." onChange={(event) => setQuery(event.target.value)} />
          </label>
        ) : null}
        {tab === 'stock' ? (
          <StockList
            rows={visible}
            soldOf={soldOf}
            onAction={(product, kind) => setAction({ product, kind })}
          />
        ) : null}
        {tab === 'reorder' ? (
          toBuy.length === 0 ? (
            <div className="products-empty"><strong>Nothing to buy</strong><p>Every item has more than a week of stock, and none are under the reorder point.</p></div>
          ) : (
            <>
              <p className="inv-note">Buy when stock hits the reorder point, or when less than a week of sales is left. The amount is your buy quantity, or 14 days of sales.</p>
              <StockList
                rows={toBuy.filter((product) => !needle || product.name.toLowerCase().includes(needle) || product.barcode.toLowerCase().includes(needle))}
                soldOf={soldOf}
                showBuy
                onAction={(product, kind, amount) => setAction({ product, kind, qty: amount })}
              />
            </>
          )
        ) : null}
        {tab === 'expiry' ? (
          <ExpiryList
            rows={expiring.filter((row) => {
              const name = names.get(row.batch.productLocalId) || ''
              return !needle || name.toLowerCase().includes(needle) || row.batch.batchNumber.toLowerCase().includes(needle)
            })}
            names={names}
            today={today}
          />
        ) : null}
        {tab === 'history' ? (
          <ul className="stock-list">
            {moves.length === 0 ? <li><span>No stock changes yet.</span></li> : null}
            {moves.map((move) => (
              <li key={move.id}>
                <div>
                  <strong>{names.get(move.productLocalId) || 'Product'}</strong>
                  <span>{moveLabel(move.type)}{move.note ? ` · ${move.note}` : ''}{move.createdAt ? ` · ${formatWhen(move.createdAt, store.timezone)}` : ''}</span>
                </div>
                <strong>{move.quantity > 0 ? `+${move.quantity}` : move.quantity}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        {tab === 'count' ? (
          <form
            className="desk-form"
            onSubmit={(event) => {
              event.preventDefault()
              let lines: { product: DeskProduct; counted: number }[]
              try {
                lines = products.map((product) => {
                  const raw = (counts[product.id] ?? '').trim()
                  const counted = raw ? parseQty(raw) : 0
                  if (counted == null) throw new Error(`Enter a number for ${product.name}, such as 25`)
                  return { product, counted }
                })
              } catch (err: unknown) {
                setError(err instanceof Error ? err.message : 'Enter counts as numbers')
                return
              }
              completeStockTake(client, store.id, lines)
                .then(() => {
                  setSaved('Stock take saved')
                  onChanged()
                  return reload()
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the stock take'))
            }}
          >
            <p>Count what is on the shelf, then save. This updates how many you have.</p>
            <ul className="stock-list">
              {products.map((product) => (
                <li key={product.id}>
                  <div>
                    <strong>{product.name}</strong>
                    <span>On record {product.stockQty} {product.unit}</span>
                  </div>
                  <input
                    aria-label={`Count ${product.name}`}
                    inputMode="decimal"
                    value={counts[product.id] ?? ''}
                    onChange={(event) => setCounts((current) => ({ ...current, [product.id]: event.target.value }))}
                  />
                </li>
              ))}
            </ul>
            <button type="submit" className="g-pay">Save counts</button>
          </form>
        ) : null}
      </div>
      {action ? (
        <MoveSheet
          product={action.product}
          kind={action.kind}
          initialQty={action.qty}
          onClose={() => setAction(null)}
          onSave={async (qty, note) => {
            await applyStockMove(client, store.id, action.product, action.kind, qty, note)
            setAction(null)
            setSaved('Stock updated')
            onChanged()
            await reload()
          }}
        />
      ) : null}
    </section>
  )
}

function coverRank(product: DeskProduct, soldQty: number): number {
  if (product.stockQty <= 0) return -1
  return daysOfCover(product.stockQty, soldQty) ?? 999
}

function addDaysYmd(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const utc = new Date(Date.UTC(year, (month || 1) - 1, day || 1))
  utc.setUTCDate(utc.getUTCDate() + days)
  return utc.toISOString().slice(0, 10)
}

function formatExpiry(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  if (!year || !month || !date) return day
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, date)))
}

function formatCover(days: number): string {
  if (days < 0.5) return 'under a day left'
  if (days >= 90) return '90+ days left'
  return `about ${Math.round(days)} days left`
}

function moveLabel(type: string): string {
  if (type === 'restock' || type === 'grn') return 'Added'
  if (type === 'sale') return 'Sold'
  if (type === 'damage') return 'Damaged'
  if (type === 'refund') return 'Returned'
  if (type === 'adjustment') return 'Counted'
  if (type === 'purchase_return') return 'Sent back'
  return 'Changed'
}

function StockList({
  rows,
  soldOf,
  showBuy,
  onAction,
}: {
  rows: DeskProduct[]
  soldOf: (product: DeskProduct) => number
  showBuy?: boolean
  onAction: (product: DeskProduct, kind: StockMoveKind, qty?: number) => void
}) {
  if (rows.length === 0) return <div className="products-empty"><strong>No items found</strong><p>Add products before checking stock.</p></div>
  return (
    <ul className="stock-list">
      {rows.map((product) => {
        const out = product.stockQty <= 0
        const low = !out && product.reorderPoint > 0 && product.stockQty <= product.reorderPoint
        const days = daysOfCover(product.stockQty, soldOf(product))
        const buy = showBuy ? suggestReorder(product, soldOf(product)) : 0
        return (
          <li key={product.id} className={out ? 'out' : low || (days != null && days < 7) ? 'low' : ''}>
            <div>
              <strong>{product.name}</strong>
              <span>
                {qty(product.stockQty)} {product.unit} in stock
                {days != null ? ` · ${formatCover(days)}` : ''}
                {out ? ' · Out of stock' : low ? ' · At reorder point' : ''}
              </span>
              {showBuy ? (
                <span>{buy > 0 ? `Buy ${qty(buy)} ${product.unit}` : 'Set a buy quantity on the product'}</span>
              ) : null}
            </div>
            <div className="inv-actions">
              <button type="button" onClick={() => onAction(product, 'restock', buy > 0 ? buy : undefined)}>Add</button>
              <button type="button" onClick={() => onAction(product, 'adjustment')}>Set qty</button>
              <button type="button" onClick={() => onAction(product, 'damage')}>Remove</button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function ExpiryList({
  rows,
  names,
  today,
}: {
  rows: { batch: DeskBatch; day: string }[]
  names: Map<string, string>
  today: string
}) {
  if (rows.length === 0) {
    return <div className="products-empty"><strong>Nothing is expiring</strong><p>No batch on hand expires in the next 30 days. Sell the oldest date first.</p></div>
  }
  return (
    <ul className="stock-list">
      {rows.map((row) => {
        const expired = row.day < today
        return (
          <li key={row.batch.id} className={expired ? 'out' : 'low'}>
            <div>
              <strong>{names.get(row.batch.productLocalId) || 'Product'}</strong>
              <span>
                Batch {row.batch.batchNumber || '—'} · {qty(row.batch.qty)} left · {expired ? 'Expired' : 'Use first'} {formatExpiry(row.day)}
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function MoveSheet({
  product,
  kind,
  initialQty,
  onClose,
  onSave,
}: {
  product: DeskProduct
  kind: StockMoveKind
  initialQty?: number
  onClose: () => void
  onSave: (qty: number, note: string) => Promise<void>
}) {
  const [qty, setQty] = useState(
    kind === 'adjustment' ? String(product.stockQty) : initialQty && initialQty > 0 ? String(initialQty) : '',
  )
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const title = kind === 'restock' ? 'Add stock' : kind === 'damage' ? 'Remove stock' : 'Set quantity'
  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const amount = parseQty(qty)
          if (amount == null) {
            setError('Enter a number, such as 25. Leave the unit out of this box.')
            return
          }
          onSave(amount, note).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not update stock'))
        }}
      >
        <header className="g-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <p>{product.name} · {product.stockQty} {product.unit} in stock</p>
        <label className="desk-field">
          {kind === 'adjustment' ? `How many you counted (${product.unit})` : kind === 'damage' ? `How many to remove (${product.unit})` : `How many to add (${product.unit})`}
          <input inputMode="decimal" placeholder="25" value={qty} onChange={(event) => setQty(event.target.value)} required />
        </label>
        <label className="desk-field">
          Note
          <input value={note} onChange={(event) => setNote(event.target.value)} required={kind !== 'restock'} />
        </label>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay">Save</button>
      </form>
    </div>
  )
}
