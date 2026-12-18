import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { type GroceryStore } from './grocery'
import {
  applyStockMove,
  completeStockTake,
  loadDeskMoves,
  loadDeskProducts,
  type DeskMove,
  type DeskProduct,
  type StockMoveKind,
} from './groceryDesk'
import { formatWhen } from './time'

type InvTab = 'stock' | 'reorder' | 'history' | 'count'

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
  const [tab, setTab] = useState<InvTab>('stock')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [action, setAction] = useState<{ product: DeskProduct; kind: StockMoveKind } | null>(null)
  const [counts, setCounts] = useState<Record<string, string>>({})

  async function reload() {
    const [nextProducts, nextMoves] = await Promise.all([
      loadDeskProducts(client, store.id),
      loadDeskMoves(client, store.id),
    ])
    setProducts(nextProducts.filter((product) => product.active))
    setMoves(nextMoves)
    setCounts(Object.fromEntries(nextProducts.filter((product) => product.active).map((product) => [product.id, String(product.stockQty)])))
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load inventory'))
  }, [client, store.id])

  const needle = query.trim().toLowerCase()
  const visible = products.filter((product) => product.name.toLowerCase().includes(needle) || product.barcode.toLowerCase().includes(needle))
  const names = useMemo(() => new Map(products.map((product) => [product.localId, product.name])), [products])
  const low = products.filter((product) => product.stockQty <= 0 || (product.reorderPoint > 0 && product.stockQty <= product.reorderPoint))
  const outCount = products.filter((product) => product.stockQty <= 0).length

  const tabs: { id: InvTab; label: string }[] = [
    { id: 'stock', label: 'Stock' },
    { id: 'reorder', label: 'Low stock' },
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
          <article><strong>{products.length}</strong><span>Items</span></article>
          <article><strong>{low.length}</strong><span>Low stock</span></article>
          <article><strong>{outCount}</strong><span>Out of stock</span></article>
        </div>
        {tab === 'stock' || tab === 'reorder' ? (
          <label className="products-search inv-search">
            <span className="sr">Search stock</span>
            <input value={query} placeholder="Search stock..." onChange={(event) => setQuery(event.target.value)} />
          </label>
        ) : null}
        {tab === 'stock' ? (
          <StockList
            rows={visible}
            onAction={(product, kind) => setAction({ product, kind })}
          />
        ) : null}
        {tab === 'reorder' ? (
          low.length === 0 ? (
            <div className="products-empty"><strong>Nothing is running low</strong><p>Every item has enough stock.</p></div>
          ) : (
            <StockList rows={low.filter((product) => !needle || product.name.toLowerCase().includes(needle))} onAction={(product, kind) => setAction({ product, kind })} />
          )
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
              const lines = products.map((product) => ({ product, counted: Number(counts[product.id]) || 0 }))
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
  onAction,
}: {
  rows: DeskProduct[]
  onAction: (product: DeskProduct, kind: StockMoveKind) => void
}) {
  if (rows.length === 0) return <div className="products-empty"><strong>No items found</strong><p>Add products before checking stock.</p></div>
  return (
    <ul className="stock-list">
      {rows.map((product) => {
        const out = product.stockQty <= 0
        const low = !out && product.reorderPoint > 0 && product.stockQty <= product.reorderPoint
        return (
          <li key={product.id} className={out ? 'out' : low ? 'low' : ''}>
            <div>
              <strong>{product.name}</strong>
              <span>
                {product.stockQty} {product.unit} in stock
                {out ? ' · Out of stock' : low ? ' · Running low' : ''}
              </span>
            </div>
            <div className="inv-actions">
              <button type="button" onClick={() => onAction(product, 'restock')}>Add</button>
              <button type="button" onClick={() => onAction(product, 'adjustment')}>Set qty</button>
              <button type="button" onClick={() => onAction(product, 'damage')}>Remove</button>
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
  onClose,
  onSave,
}: {
  product: DeskProduct
  kind: StockMoveKind
  onClose: () => void
  onSave: (qty: number, note: string) => Promise<void>
}) {
  const [qty, setQty] = useState(kind === 'adjustment' ? String(product.stockQty) : '')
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
          onSave(Number(qty), note).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not update stock'))
        }}
      >
        <header className="g-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <p>{product.name} · {product.stockQty} {product.unit} in stock</p>
        <label className="desk-field">
          {kind === 'adjustment' ? 'How many you counted' : kind === 'damage' ? 'How many to remove' : 'How many to add'}
          <input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} required />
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
