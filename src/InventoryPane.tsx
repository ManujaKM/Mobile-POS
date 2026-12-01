import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { money, type GroceryStore } from './grocery'
import {
  applyStockMove,
  completeStockTake,
  loadDeskBatches,
  loadDeskMoves,
  loadDeskProducts,
  saveDeskBatch,
  type DeskBatch,
  type DeskMove,
  type DeskProduct,
  type StockMoveKind,
} from './groceryDesk'
import { formatWhen } from './time'

type InvTab = 'stock' | 'reorder' | 'value' | 'batches' | 'history' | 'count'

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
  const [batches, setBatches] = useState<DeskBatch[]>([])
  const [moves, setMoves] = useState<DeskMove[]>([])
  const [tab, setTab] = useState<InvTab>('stock')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [action, setAction] = useState<{ product: DeskProduct; kind: StockMoveKind } | null>(null)
  const [batchFor, setBatchFor] = useState<DeskProduct | null>(null)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const symbol = store.currencySymbol

  async function reload() {
    const [nextProducts, nextBatches, nextMoves] = await Promise.all([
      loadDeskProducts(client, store.id),
      loadDeskBatches(client, store.id),
      loadDeskMoves(client, store.id),
    ])
    setProducts(nextProducts.filter((product) => product.active))
    setBatches(nextBatches)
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
  const stockValue = products.reduce((sum, product) => sum + product.stockQty * product.costPrice, 0)
  const retailValue = products.reduce((sum, product) => sum + product.stockQty * product.price, 0)
  const outCount = products.filter((product) => product.stockQty <= 0).length

  const tabs: { id: InvTab; label: string }[] = [
    { id: 'stock', label: 'Stock' },
    { id: 'reorder', label: 'Reorder' },
    { id: 'value', label: 'Value' },
    { id: 'batches', label: 'Batches' },
    { id: 'history', label: 'History' },
    { id: 'count', label: 'Stock take' },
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
          <article><strong>{low.length}</strong><span>To reorder</span></article>
          <article><strong>{outCount}</strong><span>Out of stock</span></article>
          <article><strong>{money(stockValue, symbol)}</strong><span>Stock value</span></article>
        </div>
        {tab === 'stock' || tab === 'reorder' || tab === 'value' ? (
          <label className="products-search inv-search">
            <span className="sr">Search stock</span>
            <input value={query} placeholder="Search stock..." onChange={(event) => setQuery(event.target.value)} />
          </label>
        ) : null}
        {tab === 'stock' ? (
          <StockList
            rows={visible}
            symbol={symbol}
            onAction={(product, kind) => setAction({ product, kind })}
          />
        ) : null}
        {tab === 'reorder' ? (
          low.length === 0 ? (
            <div className="products-empty"><strong>Nothing to reorder</strong><p>Stock is above every reorder point.</p></div>
          ) : (
            <StockList rows={low.filter((product) => !needle || product.name.toLowerCase().includes(needle))} symbol={symbol} onAction={(product, kind) => setAction({ product, kind })} />
          )
        ) : null}
        {tab === 'value' ? (
          <>
            <div className="report-kpis inv-kpis">
              <article><strong>{money(stockValue, symbol)}</strong><span>At cost</span></article>
              <article><strong>{money(retailValue, symbol)}</strong><span>At selling price</span></article>
            </div>
            <ul className="stock-list">
              {visible.map((product) => (
                <li key={product.id}>
                  <div>
                    <strong>{product.name}</strong>
                    <span>{product.stockQty} {product.unit} · cost {money(product.costPrice, symbol)}</span>
                  </div>
                  <strong>{money(product.stockQty * product.costPrice, symbol)}</strong>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {tab === 'batches' ? (
          <BatchList
            products={products}
            batches={batches}
            names={names}
            onAdd={setBatchFor}
          />
        ) : null}
        {tab === 'history' ? (
          <ul className="stock-list">
            {moves.length === 0 ? <li><span>No stock movements yet.</span></li> : null}
            {moves.map((move) => (
              <li key={move.id}>
                <div>
                  <strong>{names.get(move.productLocalId) || 'Product'}</strong>
                  <span>{move.type} · {move.note || 'No note'} · {move.createdAt ? formatWhen(move.createdAt, store.timezone) : ''}</span>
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
            <p>Count what is on the shelf. Saving updates the stock on hand.</p>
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
            <button type="submit" className="g-pay">Save stock take</button>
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
      {batchFor ? (
        <BatchSheet
          product={batchFor}
          onClose={() => setBatchFor(null)}
          onSave={async (input) => {
            await saveDeskBatch(client, store.id, batchFor, input)
            setBatchFor(null)
            setSaved('Batch received')
            onChanged()
            await reload()
          }}
        />
      ) : null}
    </section>
  )
}

function StockList({
  rows,
  symbol,
  onAction,
}: {
  rows: DeskProduct[]
  symbol: string
  onAction: (product: DeskProduct, kind: StockMoveKind) => void
}) {
  if (rows.length === 0) return <div className="products-empty"><strong>No stock found</strong><p>Add products before counting stock.</p></div>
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
                {product.stockQty} {product.unit}
                {out ? ' · Out' : low ? ' · Low' : ''}
                {product.reorderPoint > 0 ? ` · reorder ${product.reorderPoint}` : ''}
                {' · '}
                {money(product.costPrice, symbol)} cost
              </span>
            </div>
            <div className="inv-actions">
              <button type="button" onClick={() => onAction(product, 'restock')}>Restock</button>
              <button type="button" onClick={() => onAction(product, 'adjustment')}>Adjust</button>
              <button type="button" onClick={() => onAction(product, 'damage')}>Damage</button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function BatchList({
  products,
  batches,
  names,
  onAdd,
}: {
  products: DeskProduct[]
  batches: DeskBatch[]
  names: Map<string, string>
  onAdd: (product: DeskProduct) => void
}) {
  const today = new Date().toISOString().slice(0, 10)
  return (
    <>
      <label className="bill-field">
        Receive a batch
        <select defaultValue="" onChange={(event) => {
          const product = products.find((row) => row.id === event.target.value)
          event.target.value = ''
          if (product) onAdd(product)
        }}>
          <option value="">Choose a product</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>{product.name}</option>
          ))}
        </select>
      </label>
      <ul className="stock-list">
        {batches.length === 0 ? <li><span>No batches yet.</span></li> : null}
        {batches.map((batch) => {
          const expired = Boolean(batch.expiryDate && batch.expiryDate.slice(0, 10) < today)
          return (
            <li key={batch.id} className={expired ? 'out' : ''}>
              <div>
                <strong>{names.get(batch.productLocalId) || 'Product'} · {batch.batchNumber}</strong>
                <span>
                  {batch.qty} on this batch
                  {batch.expiryDate ? ` · expires ${batch.expiryDate.slice(0, 10)}` : ' · no expiry'}
                  {expired ? ' · Expired' : ''}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </>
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
  const title = kind === 'restock' ? 'Restock' : kind === 'damage' ? 'Damage' : 'Adjust stock'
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
        <p>{product.name} · {product.stockQty} {product.unit} on hand</p>
        <label className="desk-field">
          {kind === 'adjustment' ? 'Counted quantity' : 'Quantity'}
          <input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} required />
        </label>
        <label className="desk-field">
          {kind === 'restock' ? 'Note' : 'Reason'}
          <input value={note} onChange={(event) => setNote(event.target.value)} required={kind !== 'restock'} />
        </label>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay">Save</button>
      </form>
    </div>
  )
}

function BatchSheet({
  product,
  onClose,
  onSave,
}: {
  product: DeskProduct
  onClose: () => void
  onSave: (input: { batchNumber: string; qty: number; cost: number; expiry: string }) => Promise<void>
}) {
  const [batchNumber, setBatchNumber] = useState('')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState(String(product.costPrice || ''))
  const [expiry, setExpiry] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          onSave({ batchNumber, qty: Number(qty) || 0, cost: Number(cost) || 0, expiry })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the batch'))
        }}
      >
        <header className="g-sheet-head">
          <h2>Receive batch</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <p>{product.name}</p>
        <label className="desk-field">Batch number<input value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} /></label>
        <label className="desk-field">Quantity<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} required /></label>
        <label className="desk-field">Cost<input inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
        <label className="desk-field">Expiry<input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} /></label>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay">Receive</button>
      </form>
    </div>
  )
}
