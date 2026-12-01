import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { GroceryStore } from './grocery'
import { applyStockMove, loadDeskProducts, type DeskProduct } from './groceryDesk'
import {
  loadModifiers,
  loadPrescriptions,
  loadRecipes,
  loadTables,
  loadTickets,
  saveModifiers,
  savePrescriptions,
  saveRecipes,
  saveTables,
  saveTickets,
  type DiningTable,
  type KitchenTicket,
  type ModifierGroup,
  type Prescription,
} from './shopExtras'

export function TablesPane({ storeId }: { storeId: string }) {
  const [tables, setTables] = useState<DiningTable[]>(() => loadTables(storeId))
  const [label, setLabel] = useState('')
  const [seats, setSeats] = useState('4')

  function write(next: DiningTable[]) {
    setTables(next)
    saveTables(storeId, next)
  }

  return (
    <section className="products-screen">
      <header className="products-title"><h1>Tables</h1></header>
      <form
        className="products-toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          const name = label.trim()
          if (!name) return
          write([...tables, { id: crypto.randomUUID(), label: name, capacity: Number(seats) || 2, status: 'available' }])
          setLabel('')
        }}
      >
        <input value={label} placeholder="Table name" onChange={(event) => setLabel(event.target.value)} />
        <input className="products-name" inputMode="numeric" value={seats} aria-label="Seats" onChange={(event) => setSeats(event.target.value)} />
        <button type="submit" className="products-add">Add table</button>
      </form>
      <div className="products-body">
        {tables.length === 0 ? (
          <div className="products-empty"><strong>No tables yet</strong><p>Add the tables on the floor.</p></div>
        ) : (
          <ul className="stock-list">
            {tables.map((table) => (
              <li key={table.id} className={table.status === 'occupied' ? 'low' : ''}>
                <div>
                  <strong>{table.label}</strong>
                  <span>{table.capacity} seats · {table.status}</span>
                </div>
                <div className="inv-actions">
                  {(['available', 'occupied', 'reserved'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => write(tables.map((row) => (row.id === table.id ? { ...row, status } : row)))}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export function KitchenPane({ storeId }: { storeId: string }) {
  const [tickets, setTickets] = useState<KitchenTicket[]>(() => loadTickets(storeId))
  const open = tickets.filter((ticket) => ticket.status !== 'served')

  function write(next: KitchenTicket[]) {
    setTickets(next)
    saveTickets(storeId, next)
  }

  return (
    <section className="products-screen">
      <header className="products-title"><h1>Kitchen</h1></header>
      <div className="products-body">
        {open.length === 0 ? (
          <div className="products-empty"><strong>No open tickets</strong><p>Dine-in and takeaway sales appear here.</p></div>
        ) : (
          <ul className="stock-list">
            {open.map((ticket) => (
              <li key={ticket.id}>
                <div>
                  <strong>{ticket.number} · {ticket.table || ticket.orderType}</strong>
                  <span>{ticket.items.map((item) => `${item.qty} ${item.name}`).join(', ')}</span>
                </div>
                <div className="inv-actions">
                  {ticket.status === 'sent' ? (
                    <button type="button" onClick={() => write(tickets.map((row) => (row.id === ticket.id ? { ...row, status: 'preparing' } : row)))}>Preparing</button>
                  ) : (
                    <button type="button" onClick={() => write(tickets.map((row) => (row.id === ticket.id ? { ...row, status: 'served' } : row)))}>Served</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export function PrescriptionsPane({ storeId }: { storeId: string }) {
  const [rows, setRows] = useState<Prescription[]>(() => loadPrescriptions(storeId))
  const [rxNumber, setRxNumber] = useState('')
  const [customer, setCustomer] = useState('')
  const [doctor, setDoctor] = useState('')
  const [notes, setNotes] = useState('')

  function write(next: Prescription[]) {
    setRows(next)
    savePrescriptions(storeId, next)
  }

  return (
    <section className="products-screen">
      <header className="products-title"><h1>Prescriptions</h1></header>
      <form
        className="desk-form products-body"
        onSubmit={(event) => {
          event.preventDefault()
          const number = rxNumber.trim()
          if (!number || !customer.trim()) return
          write([
            {
              id: crypto.randomUUID(),
              rxNumber: number,
              customer: customer.trim(),
              doctor: doctor.trim(),
              notes: notes.trim(),
              status: 'active',
              issued: new Date().toISOString().slice(0, 10),
              expiry: '',
            },
            ...rows,
          ])
          setRxNumber('')
          setCustomer('')
          setDoctor('')
          setNotes('')
        }}
      >
        <label className="desk-field">Rx number<input value={rxNumber} required onChange={(event) => setRxNumber(event.target.value)} /></label>
        <label className="desk-field">Customer<input value={customer} required onChange={(event) => setCustomer(event.target.value)} /></label>
        <label className="desk-field">Doctor<input value={doctor} onChange={(event) => setDoctor(event.target.value)} /></label>
        <label className="desk-field">Notes<input value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <button type="submit" className="g-pay">Save prescription</button>
        <ul className="stock-list">
          {rows.length === 0 ? <li><span>No prescriptions yet.</span></li> : null}
          {rows.map((row) => (
            <li key={row.id} className={row.status === 'filled' ? '' : 'low'}>
              <div>
                <strong>{row.rxNumber} · {row.customer}</strong>
                <span>{row.doctor || 'No doctor'} · {row.status}{row.notes ? ` · ${row.notes}` : ''}</span>
              </div>
              {row.status === 'active' ? (
                <button type="button" onClick={() => write(rows.map((item) => (item.id === row.id ? { ...item, status: 'filled' } : item)))}>Mark filled</button>
              ) : null}
            </li>
          ))}
        </ul>
      </form>
    </section>
  )
}

export function ModifierSheet({
  storeId,
  product,
  onClose,
}: {
  storeId: string
  product: DeskProduct
  onClose: () => void
}) {
  const [groups, setGroups] = useState<ModifierGroup[]>(() => loadModifiers(storeId))
  const [name, setName] = useState('')
  const [option, setOption] = useState('')
  const [price, setPrice] = useState('0')
  const linked = groups.filter((group) => group.productIds.includes(product.id))

  function write(next: ModifierGroup[]) {
    setGroups(next)
    saveModifiers(storeId, next)
  }

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const groupName = name.trim()
          const optionName = option.trim()
          if (!groupName || !optionName) return
          const existing = groups.find((group) => group.name.toLowerCase() === groupName.toLowerCase())
          const choice = { id: crypto.randomUUID(), name: optionName, price: Number(price) || 0 }
          const next = existing
            ? groups.map((group) =>
                group.id === existing.id
                  ? { ...group, options: [...group.options, choice], productIds: group.productIds.includes(product.id) ? group.productIds : [...group.productIds, product.id] }
                  : group,
              )
            : [...groups, { id: crypto.randomUUID(), name: groupName, required: true, options: [choice], productIds: [product.id] }]
          write(next)
          setOption('')
        }}
      >
        <header className="g-sheet-head">
          <h2>Extras · {product.name}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <p>Required choices the till asks for before this item is added.</p>
        <label className="desk-field">Group<input value={name} placeholder="Size, topping, flavour" onChange={(event) => setName(event.target.value)} /></label>
        <label className="desk-field">Option<input value={option} onChange={(event) => setOption(event.target.value)} /></label>
        <label className="desk-field">Extra price<input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <button type="submit" className="g-pay">Add extra</button>
        <ul className="stock-list">
          {linked.length === 0 ? <li><span>No extras on this product.</span></li> : null}
          {linked.map((group) => (
            <li key={group.id}>
              <div>
                <strong>{group.name}</strong>
                <span>{group.options.map((item) => `${item.name}${item.price ? ` +${item.price}` : ''}`).join(', ')}</span>
              </div>
              <button type="button" onClick={() => write(groups.map((row) => (row.id === group.id ? { ...row, productIds: row.productIds.filter((id) => id !== product.id) } : row)))}>Remove</button>
            </li>
          ))}
        </ul>
      </form>
    </div>
  )
}

export function RecipeSheet({
  client,
  store,
  product,
  products,
  onClose,
  onChanged,
}: {
  client: SupabaseClient
  store: GroceryStore
  product: DeskProduct
  products: DeskProduct[]
  onClose: () => void
  onChanged: () => void
}) {
  const existing = loadRecipes(store.id).find((recipe) => recipe.productId === product.id)
  const [yieldQty, setYieldQty] = useState(String(existing?.yieldQty ?? 1))
  const [lines, setLines] = useState(existing?.lines ?? [])
  const [ingredient, setIngredient] = useState('')
  const [qty, setQty] = useState('1')
  const [makeQty, setMakeQty] = useState('1')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  function persist(nextLines: typeof lines, nextYield = Number(yieldQty) || 1) {
    const recipes = loadRecipes(store.id).filter((recipe) => recipe.productId !== product.id)
    const next = [...recipes, { productId: product.id, name: product.name, yieldQty: nextYield, lines: nextLines }]
    saveRecipes(store.id, next)
    setLines(nextLines)
  }

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const item = products.find((row) => row.id === ingredient)
          if (!item) return
          persist([...lines.filter((line) => line.productId !== item.id), { productId: item.id, qty: Number(qty) || 0 }])
          setIngredient('')
        }}
      >
        <header className="g-sheet-head">
          <h2>Recipe · {product.name}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <label className="desk-field">
          Yield
          <input inputMode="decimal" value={yieldQty} onChange={(event) => setYieldQty(event.target.value)} />
        </label>
        <label className="desk-field">
          Ingredient
          <select value={ingredient} onChange={(event) => setIngredient(event.target.value)}>
            <option value="">Choose</option>
            {products.filter((row) => row.id !== product.id).map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="desk-field">Qty per batch<input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
        <button type="submit" className="g-pay ghost">Add ingredient</button>
        <ul className="stock-list">
          {lines.map((line) => {
            const item = products.find((row) => row.id === line.productId)
            return (
              <li key={line.productId}>
                <div><strong>{item?.name || 'Ingredient'}</strong><span>{line.qty} per batch</span></div>
                <button type="button" onClick={() => persist(lines.filter((row) => row.productId !== line.productId))}>Remove</button>
              </li>
            )
          })}
        </ul>
        <label className="desk-field">Batches to produce<input inputMode="decimal" value={makeQty} onChange={(event) => setMakeQty(event.target.value)} /></label>
        {error ? <p className="g-error">{error}</p> : null}
        {saved ? <p className="g-ok">{saved}</p> : null}
        <button
          type="button"
          className="g-pay"
          onClick={() => {
            const batches = Number(makeQty) || 0
            const made = (Number(yieldQty) || 1) * batches
            if (batches <= 0 || lines.length === 0) {
              setError('Add ingredients and a batch quantity')
              return
            }
            const fresh = loadDeskProducts(client, store.id)
            fresh
              .then(async (catalog) => {
                for (const line of lines) {
                  const item = catalog.find((row) => row.id === line.productId)
                  if (!item) continue
                  await applyStockMove(client, store.id, item, 'damage', line.qty * batches, `Recipe ${product.name}`)
                }
                const finished = catalog.find((row) => row.id === product.id)
                if (finished) await applyStockMove(client, store.id, finished, 'restock', made, `Produced ${product.name}`)
                persist(lines)
                setSaved(`Produced ${made} ${product.unit}`)
                onChanged()
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not produce this recipe'))
          }}
        >
          Produce
        </button>
      </form>
    </div>
  )
}
