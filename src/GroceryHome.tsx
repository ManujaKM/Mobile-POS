import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  loadCreditCustomers,
  loadLowStock,
  loadPeriodSummary,
  loadVoids,
  type CreditCustomer,
  type LowStockRow,
  type PeriodSummary,
  type VoidRow,
} from './data'
import { hydrateShopCloud, saveShopDocument } from './cloudShop'
import { syncLocalPos } from './client'
import { CategoryPickLogos, GroceryPos } from './GroceryPos'
import { InventoryPane } from './InventoryPane'
import { KitchenPane, ModifierSheet, PrescriptionsPane, RecipeSheet, TablesPane } from './ShopPanes'
import { APP_VERSION, formatBytes, loadPrinterSettings, loadShopSettings, loadStaff, loadTillSettings, localDatabaseBytes, loyaltyBalance, savePrinterSettings, saveShopSettings, saveStaff, saveTillSettings, shopFlags, writeLocalCloudBackup, type PrinterSettings, type ShopSettings, type StaffMember, type TillSettings } from './shopExtras'
import {
  adjustDeskStock,
  closeDeskShift,
  collectDeskCredit,
  loadDeskCustomers,
  loadDeskGrns,
  loadDeskOrders,
  loadDeskOrderItems,
  loadDeskProducts,
  loadDeskPromotions,
  loadDeskPurchases,
  loadReturnedGrnIds,
  loadDeskSuppliers,
  loadOpenShift,
  openDeskShift,
  receiveDeskGrn,
  refundDeskOrder,
  returnDeskGrn,
  saveDeskCategory,
  saveDeskCustomer,
  updateDeskCustomer,
  saveDeskProduct,
  saveDeskPromotion,
  suggestReorder,
  saveDeskPurchase,
  saveDeskSupplier,
  saveStoreProfile,
  setProductActive,
  type BuyItem,
  type DeskCustomer,
  type DeskGrn,
  type DeskOrder,
  type DeskOrderItem,
  type DeskProduct,
  type DeskPromotion,
  type DeskPurchase,
  type DeskShift,
  type DeskSupplier,
} from './groceryDesk'
import { loadGroceryCatalog, loadGroceryStores, money, SHOP_CATEGORIES, storesForCategory, type GroceryCategory, type GroceryStore, type ShopCategory } from './grocery'
import {
  BILL_SECTIONS,
  BILL_STYLES,
  CustomerBill,
  defaultBillLayout,
  loadBill,
  loadStoreLogo,
  moveSection,
  readLogoFile,
  sampleBill,
  saveBill,
  saveStoreLogo,
  type BillLayout,
} from './bill'
import { printBill } from './printBill'
import { productPhoto, readProductPhoto, saveProductPhoto } from './productPhotos'
import { PrinterPicker } from './PrinterPicker'
import { readRememberedStore, writeRememberedStore } from './prefs'
import { formatWhen, periodWindow, todayYmd } from './time'
import './grocery.css'

type Section = 'pos' | 'products' | 'inventory' | 'buying' | 'orders' | 'customers' | 'reports' | 'assistant' | 'contact' | 'settings' | 'kitchen' | 'tables' | 'prescriptions'

const STORE_PICK = 'mentura-grocery-store'

const THEME: Record<ShopCategory, string> = {
  grocery: '#2e7d32',
  textile: '#3949ab',
  pharmacy: '#0d6e6e',
  restaurant: '#9e2a2b',
  bakery: '#9e2a2b',
  bubbletea: '#00838f',
  retail: '#1a56a8',
  icecream: '#F36B00',
  hardware: '#455a64',
}

function catalogName(category: ShopCategory): string {
  if (category === 'textile') return 'Fabrics'
  if (category === 'pharmacy') return 'Medicines'
  if (category === 'restaurant' || category === 'bakery' || category === 'bubbletea' || category === 'icecream') return 'Menu'
  return 'Products'
}

function catalogIcon(category: ShopCategory): 'products' | 'fabrics' | 'medicines' | 'menu' {
  if (category === 'textile') return 'fabrics'
  if (category === 'pharmacy') return 'medicines'
  if (category === 'restaurant' || category === 'bakery' || category === 'bubbletea' || category === 'icecream') return 'menu'
  return 'products'
}

export function GroceryHome({
  client,
  onSignOut,
  onOpenPortal,
  category = 'grocery',
  accountName = '',
}: {
  client: SupabaseClient
  onSignOut: () => void
  onOpenPortal: () => void
  category?: ShopCategory
  accountName?: string
}) {
  const [section, setSection] = useState<Section>('pos')
  const [store, setStore] = useState<GroceryStore | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    const previous = meta?.getAttribute('content')
    meta?.setAttribute('content', THEME[category])
    return () => {
      if (previous) meta?.setAttribute('content', previous)
    }
  }, [category])

  useEffect(() => {
    let active = true
    syncLocalPos(client)
      .catch(() => undefined)
      .then(() => (active ? loadGroceryStores(client) : null))
      .then(async (rows) => {
        if (!rows) return
        if (!active) return
        const saved = localStorage.getItem(STORE_PICK) || readRememberedStore(true)
        const mine = storesForCategory(rows, category)
        const chosen = mine.find((row) => row.id === saved) ?? mine[0] ?? null
        if (chosen) await hydrateShopCloud(chosen.id, category)
        if (!active) return
        setStore(chosen)
        if (chosen) {
          localStorage.setItem(STORE_PICK, chosen.id)
          writeRememberedStore(chosen.id, true)
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not open the shop')
      })
    return () => {
      active = false
    }
  }, [client, category, revision])

  useEffect(() => {
    if (!store) return
    document.querySelector('.grocery-home')?.setAttribute('data-theme', loadShopSettings(store.id).darkMode ? 'dark' : 'light')
  }, [store])

  useEffect(() => {
    if (!moreOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  function open(next: Section) {
    setMoreOpen(false)
    setSection(next)
  }

  const catalog = catalogName(category)
  const logo = CategoryPickLogos[category]
  const sectionLabel = SHOP_CATEGORIES.find((item) => item.id === category)?.label ?? 'Shop'

  return (
    <div className="grocery-home" data-category={category}>
      <aside className="grocery-side">
        <div className="grocery-side-logo">
          <img src={logo} alt="Mentura POS" />
        </div>
        <nav className="grocery-nav" aria-label={`${sectionLabel} sections`}>
          <NavButton current={section} id="pos" label="POS" icon="pos" onOpen={open} />
          <NavButton current={section} id="products" label={catalog} icon={catalogIcon(category)} onOpen={open} />
          <NavButton current={section} id="inventory" label="Inventory" icon="inventory" onOpen={open} />
          {shopFlags(category).kitchen ? <NavButton current={section} id="kitchen" label="Kitchen" icon="kitchen" onOpen={open} /> : null}
          {shopFlags(category).tables ? <NavButton current={section} id="tables" label="Tables" icon="tables" onOpen={open} /> : null}
          {shopFlags(category).prescriptions ? <NavButton current={section} id="prescriptions" label="Prescriptions" icon="medicines" onOpen={open} /> : null}
          {category === 'restaurant' ? null : (
            <NavButton current={section} id="buying" label="Procurement" icon="buy" onOpen={open} />
          )}
          <NavButton current={section} id="orders" label="Orders" icon="orders" onOpen={open} />
          <NavButton current={section} id="customers" label="Customers" icon="customers" onOpen={open} />
          <NavButton current={section} id="reports" label="Reports" icon="reports" onOpen={open} />
          <NavButton current={section} id="assistant" label="AI Assistant" icon="assistant" onOpen={open} />
          <NavButton current={section} id="contact" label="Contact Us" icon="contact" onOpen={open} />
          <NavButton current={section} id="settings" label="Settings" icon="settings" onOpen={open} />
        </nav>
        <button type="button" className="grocery-switch" onClick={onSignOut}>
          <NavGlyph name="switch" />
          <span>
            <strong>{accountName || 'Shop'}</strong>
            Sign out
          </span>
        </button>
      </aside>
      <div className="grocery-home-main">
        <header className="ice-top">
          <img src={logo} alt="Mentura POS" />
          <div>
            <strong>{store?.name || sectionLabel}</strong>
            <span>{accountName || 'Cashier'}</span>
          </div>
          <span className="ice-avatar" title={accountName || 'Cashier'}>
            {(accountName || sectionLabel).slice(0, 1).toUpperCase()}
          </span>
          <button
            type="button"
            className="ice-menu"
            aria-label={moreOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M4 7h16v2H4V7zm0 4h16v2H4v-2zm0 4h16v2H4v-2z" />
            </svg>
          </button>
        </header>
      <div className="grocery-home-body">
        {section === 'pos' ? (
          <GroceryPos
            client={client}
            category={category}
            onSignOut={onSignOut}
            onOpenPortal={onOpenPortal}
            docked
            reloadToken={revision}
            cashier={accountName || 'Cashier'}
          />
        ) : null}
        {section !== 'pos' && !store ? <p className="grocery-empty">{error || 'Opening the shop…'}</p> : null}
        {section === 'products' && store ? (
          <ProductsPane
            client={client}
            store={store}
            catalog={catalog}
            icon={catalogIcon(category)}
            onChanged={() => setRevision((value) => value + 1)}
            onOpenInventory={() => open('inventory')}
            category={category}
          />
        ) : null}
        {section === 'inventory' && store ? (
          <InventoryPane client={client} store={store} onChanged={() => setRevision((value) => value + 1)} />
        ) : null}
        {section === 'kitchen' && store && shopFlags(category).kitchen ? <KitchenPane storeId={store.id} /> : null}
        {section === 'tables' && store && shopFlags(category).tables ? <TablesPane storeId={store.id} /> : null}
        {section === 'prescriptions' && store && shopFlags(category).prescriptions ? <PrescriptionsPane storeId={store.id} /> : null}
        {section === 'buying' && store && category !== 'restaurant' ? (
          <BuyingPane client={client} store={store} onChanged={() => setRevision((value) => value + 1)} />
        ) : null}
        {section === 'orders' && store ? (
          <OrdersPane client={client} store={store} onChanged={() => setRevision((value) => value + 1)} />
        ) : null}
        {section === 'customers' && store ? <CustomersPane client={client} store={store} category={category} /> : null}
        {section === 'reports' && store ? <ReportsPane client={client} store={store} /> : null}
        {section === 'assistant' && store ? <AssistantPane client={client} store={store} /> : null}
        {section === 'contact' ? <ContactPane /> : null}
        {section === 'settings' && store ? (
          <SettingsPane
            client={client}
            store={store}
            logoFallback={logo}
            cashier={accountName || 'Cashier'}
            category={category}
            onChanged={() => setRevision((value) => value + 1)}
            onSignOut={onSignOut}
          />
        ) : null}
      </div>
      </div>
        <nav className="ice-tabs" aria-label={`${sectionLabel} sections`}>
          <button type="button" className={section === 'pos' ? 'on' : ''} onClick={() => open('pos')}>
            <NavGlyph name="pos" />
            POS
          </button>
          <button type="button" className={section === 'orders' ? 'on' : ''} onClick={() => open('orders')}>
            <NavGlyph name="orders" />
            Orders
          </button>
          <button type="button" className={section === 'products' ? 'on' : ''} onClick={() => open('products')}>
            <NavGlyph name={catalogIcon(category)} />
            {catalog}
          </button>
          <button type="button" className={section === 'reports' ? 'on' : ''} onClick={() => open('reports')}>
            <NavGlyph name="reports" />
            Reports
          </button>
          <button type="button" className={moreOpen ? 'on' : ''} onClick={() => setMoreOpen((open) => !open)}>
            <NavGlyph name="settings" />
            More
          </button>
        </nav>
      {moreOpen ? (
        <>
        <button type="button" className="ice-more-scrim" aria-label="Back" onClick={() => setMoreOpen(false)} />
        <div className="ice-more" role="dialog" aria-modal="true" aria-label="More sections">
          <button type="button" className="ice-more-back" onClick={() => setMoreOpen(false)}>Back</button>
          <button type="button" onClick={() => open('inventory')}>Inventory</button>
          {shopFlags(category).kitchen ? <button type="button" onClick={() => open('kitchen')}>Kitchen</button> : null}
          {shopFlags(category).tables ? <button type="button" onClick={() => open('tables')}>Tables</button> : null}
          {shopFlags(category).prescriptions ? <button type="button" onClick={() => open('prescriptions')}>Prescriptions</button> : null}
          <button type="button" onClick={() => open('customers')}>Customers</button>
          {category === 'restaurant' ? null : (
            <>
              <button type="button" onClick={() => open('buying')}>Procurement</button>
              <button type="button" onClick={() => open('buying')}>Suppliers</button>
            </>
          )}
          <button type="button" onClick={() => open('assistant')}>AI Assistant</button>
          <button type="button" onClick={() => open('settings')}>Settings</button>
          <button type="button" onClick={() => open('contact')}>Contact Us</button>
          <button type="button" className="ice-more-out" onClick={onSignOut}>Sign out</button>
        </div>
        </>
      ) : null}
    </div>
  )
}

function NavButton({
  current,
  id,
  label,
  icon,
  onOpen,
}: {
  current: Section
  id: Section
  label: string
  icon: string
  onOpen: (section: Section) => void
}) {
  return (
    <button type="button" className={current === id ? 'on' : ''} onClick={() => onOpen(id)}>
      <NavGlyph name={icon} />
      {label}
    </button>
  )
}

function NavGlyph({ name }: { name: string }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true as const }
  if (name === 'pos') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v8H2V6a2 2 0 0 1 2-2zm-2 12h20v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2zm4 1h2v2H6v-2z" />
      </svg>
    )
  }
  if (name === 'products') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 7h16v12H4V7zm2-3h12l1 2H5l1-2zm2 6v2h8V10H8z" />
      </svg>
    )
  }
  if (name === 'inventory') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 2h7v5h-7v-5z" />
      </svg>
    )
  }
  if (name === 'kitchen') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 3h2v8a3 3 0 1 1-2 0V3zm5 2h2v6h3v2h-5V5zm5 0h2v14h-2V5z" />
      </svg>
    )
  }
  if (name === 'tables') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 10h16v2H4v-2zm2 3h2v6H6v-6zm10 0h2v6h-2v-6zM7 4h10v4H7V4z" />
      </svg>
    )
  }
  if (name === 'fabrics') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M12 3 8 8h3v11h2V8h3L12 3zm-6 9v2h4v6H6v2h12v-2h-4v-6h4v-2H6z" />
      </svg>
    )
  }
  if (name === 'medicines') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7V3z" />
      </svg>
    )
  }
  if (name === 'menu') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 3h2v8a2 2 0 1 1-2 0V3zm5 0h2v18h-2V3zm5 4h2v6a2 2 0 1 1-2 0V7z" />
      </svg>
    )
  }
  if (name === 'buy') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M7 4h10l1 3h3v2h-1.2l-1.4 9H5.6L4.2 9H3V7h3L7 4zm1.2 2-.7 2h9l-.7-2H8.2zM7 11v6h10v-6H7z" />
      </svg>
    )
  }
  if (name === 'orders') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 11h8v2H8v-2zm0 4h8v2H8v-2z" />
      </svg>
    )
  }
  if (name === 'customers') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M9 11a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zm6 1a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 2.7-5 7-5s7 1.7 7 5v1H2v-1zm14 .5c.1-2.2 1.2-3.7 3.2-4.4 1.6.6 2.8 1.8 2.8 3.9V21h-6v-.5z" />
      </svg>
    )
  }
  if (name === 'reports') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 19h16v2H4v-2zM6 10h3v7H6v-7zm5-6h3v13h-3V4zm5 4h3v9h-3V8z" />
      </svg>
    )
  }
  if (name === 'assistant') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="m12 2 1.6 4.8L18.5 8.5 13.6 10 12 15l-1.6-5L6.5 8.5 11 6.8 12 2zm6 10 .8 2.4 2.4.8-2.4.8L18 18l-.8-2.4-2.4-.8 2.4-.8L18 12zM6 14l.9 2.6L9.5 17.5 6.9 18.4 6 21l-.9-2.6L2.5 17.5l2.6-.9L6 14z" />
      </svg>
    )
  }
  if (name === 'contact') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M12 2a8 8 0 0 0-8 8v1H3v5h3v-6a6 6 0 1 1 12 0v6h3v-5h-1v-1a8 8 0 0 0-8-8zm-5 11v5a2 2 0 0 0 2 2h1v-7H7zm8 7h1a2 2 0 0 0 2-2v-5h-3v7z" />
      </svg>
    )
  }
  if (name === 'switch') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M10 7V4L4 10l6 6v-3h8v-6H10zm4 10v3l6-6-6-6v3H6v6h8z" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path fill="currentColor" d="M19.4 13a7.8 7.8 0 0 0 .1-1 7.8 7.8 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.3 2.9a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.8 7.8 0 0 0-.1 1 7.8 7.8 0 0 0 .1 1l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.3-2.9a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4-2-1.7zM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5z" />
    </svg>
  )
}

const ASSISTANT_PROMPTS = [
  'What were my best-selling products last month?',
  'How much revenue did I make this week?',
  'Which products are running low on stock?',
  'Who are my most loyal customers?',
  "What's my average profit margin?",
  'Which day of the week has highest sales?',
]

type ChatLine = {
  id: string
  role: 'user' | 'assistant'
  text: string
  suggestions: string[]
}

function AssistantPane({ client, store }: { client: SupabaseClient; store: GroceryStore }) {
  const [messages, setMessages] = useState<ChatLine[]>([])
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)
  const [note, setNote] = useState('')
  const thread = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = thread.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages, thinking])

  async function send(text: string) {
    const question = text.trim()
    if (!question || thinking) return
    setDraft('')
    setNote('')
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'user', text: question, suggestions: [] }])
    setThinking(true)
    try {
      const reply = await answerShop(client, store, question)
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: 'assistant', text: reply.text, suggestions: reply.suggestions },
      ])
    } catch (err: unknown) {
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Could not answer that just now.',
          suggestions: [],
        },
      ])
    } finally {
      setThinking(false)
    }
  }

  return (
    <section className="products-screen assistant-screen">
      <header className="products-title split">
        <h1>AI Assistant</h1>
        {messages.length > 0 ? (
          <button type="button" className="chat-clear" onClick={() => setMessages([])}>
            Clear chat
          </button>
        ) : null}
      </header>
      <div className="assistant-thread" ref={thread}>
        {messages.length === 0 ? (
          <div className="assistant-empty">
            <span className="assistant-spark" aria-hidden="true">✦</span>
            <strong>AI Assistant</strong>
            <p>Ask anything about your store. Try one of these:</p>
            <div className="assistant-prompts">
              {ASSISTANT_PROMPTS.map((prompt) => (
                <button key={prompt} type="button" onClick={() => send(prompt)}>
                  <span aria-hidden="true">💬</span>
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat-list">
            {messages.map((message) =>
              message.role === 'user' ? (
                <p key={message.id} className="chat-user">{message.text}</p>
              ) : (
                <div key={message.id} className="chat-bot">
                  <span className="chat-avatar" aria-hidden="true">✦</span>
                  <div>
                    <p>{message.text}</p>
                    {message.suggestions.length > 0 ? (
                      <div className="chat-suggestions">
                        {message.suggestions.map((suggestion) => (
                          <button key={suggestion} type="button" onClick={() => send(suggestion)}>{suggestion}</button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ),
            )}
            {thinking ? (
              <div className="chat-bot">
                <span className="chat-avatar" aria-hidden="true">✦</span>
                <p className="chat-thinking" aria-label="Thinking">Thinking</p>
              </div>
            ) : null}
          </div>
        )}
      </div>
      {note ? <p className="chat-note">{note}</p> : null}
      <form
        className="chat-bar"
        onSubmit={(event) => {
          event.preventDefault()
          send(draft).catch(() => setNote('Could not send that question'))
        }}
      >
        <button type="button" className="icon-btn" aria-label="Voice input" onClick={() => setNote('Voice coming soon')}>
          Mic
        </button>
        <input
          value={draft}
          placeholder="Ask about your store…"
          disabled={thinking}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="chat-send" disabled={thinking || draft.trim().length === 0} aria-label="Send">
          Send
        </button>
      </form>
    </section>
  )
}

async function answerShop(
  client: SupabaseClient,
  store: GroceryStore,
  question: string,
): Promise<{ text: string; suggestions: string[] }> {
  const asked = question.trim().toLowerCase()
  const symbol = store.currencySymbol
  const suggestions = ASSISTANT_PROMPTS.filter((prompt) => prompt.toLowerCase() !== asked).slice(0, 3)
  if (asked.includes('low') || asked.includes('stock') || asked.includes('reorder')) {
    const low = await loadLowStock(client, store.id)
    return {
      text: low.length === 0
        ? 'No products are at or below the reorder point.'
        : `${low.length} products need attention: ${low.slice(0, 6).map((row) => `${row.name} (${row.stock_qty} ${row.unit})`).join(', ')}.`,
      suggestions,
    }
  }
  if (asked.includes('loyal') || asked.includes('customer')) {
    const customers = await loadDeskCustomers(client, store.id)
    const ranked = customers.filter((customer) => customer.totalSpent > 0).sort((a, b) => b.totalSpent - a.totalSpent)
    return {
      text: ranked.length === 0
        ? 'No customers with recorded purchases yet.'
        : `Most loyal customers by spend: ${ranked.slice(0, 5).map((customer) => `${customer.name} (${money(customer.totalSpent, symbol)})`).join(', ')}.`,
      suggestions,
    }
  }
  if (asked.includes('best') || (asked.includes('product') && asked.includes('month'))) {
    const range = lastMonthRange(store.timezone)
    if (!range) return { text: 'I could not read last month.', suggestions }
    const summary = await loadPeriodSummary(client, store.id, range, store.timezone)
    return {
      text: summary.topItems.length === 0
        ? 'No product sales last month.'
        : `Best sellers last month: ${summary.topItems.slice(0, 5).map((item) => `${item.name} (${item.quantity} sold, ${money(item.total, symbol)})`).join(', ')}.`,
      suggestions,
    }
  }
  if (asked.includes('margin') || asked.includes('profit')) {
    const range = periodWindow('month', store.timezone, '', '')
    if (!range) return { text: 'I could not read this month.', suggestions }
    const summary = await loadPeriodSummary(client, store.id, range, store.timezone)
    if (summary.sales <= 0) return { text: 'No completed sales this month, so there is no profit margin yet.', suggestions }
    const margin = (summary.profit / summary.sales) * 100
    return {
      text: `This month, profit is ${money(summary.profit, symbol)} on ${money(summary.sales, symbol)} in sales. That is a ${margin.toFixed(1)}% margin.`,
      suggestions,
    }
  }
  if (asked.includes('day of the week') || asked.includes('which day') || asked.includes('highest sales')) {
    const range = periodWindow('month', store.timezone, '', '')
    if (!range) return { text: 'I could not read this month.', suggestions }
    const summary = await loadPeriodSummary(client, store.id, range, store.timezone)
    const totals = new Map<string, number>()
    for (const day of summary.days) {
      const name = weekdayOf(day.key)
      totals.set(name, (totals.get(name) ?? 0) + day.total)
    }
    let best = ''
    let amount = 0
    for (const [name, total] of totals) {
      if (total > amount) {
        best = name
        amount = total
      }
    }
    return {
      text: amount <= 0
        ? 'No sales this month, so no weekday stands out yet.'
        : `${best} has the highest sales this month, at ${money(amount, symbol)}.`,
      suggestions,
    }
  }
  const aboutWeek = asked.includes('week') || asked.includes('revenue')
  const range = aboutWeek
    ? periodWindow('week', store.timezone, '', '')
    : periodWindow('today', store.timezone, '', '')
  if (!range) return { text: 'I could not read that period.', suggestions }
  const summary = await loadPeriodSummary(client, store.id, range, store.timezone)
  const label = aboutWeek ? 'This week' : 'Today'
  const intro = aboutWeek || asked.includes('today') || asked.includes('sales') ? '' : 'I answer from your shop records. '
  const orders = summary.completedCount === 1 ? '1 completed order' : `${summary.completedCount} completed orders`
  return {
    text: `${intro}${label}'s revenue is ${money(summary.sales, symbol)} from ${orders}. Profit is ${money(summary.profit, symbol)}.`,
    suggestions,
  }
}

function lastMonthRange(zone: string) {
  const today = todayYmd(zone)
  const [year, month] = today.split('-').map(Number)
  const startYear = month === 1 ? (year || 1970) - 1 : year
  const startMonth = month === 1 ? 12 : (month || 1) - 1
  const start = `${startYear}-${String(startMonth).padStart(2, '0')}-01`
  const end = shiftYmd(`${year}-${String(month).padStart(2, '0')}-01`, -1)
  return periodWindow('custom', zone, start, end)
}

function weekdayOf(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  return names[new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1)).getUTCDay()] ?? 'Sunday'
}

function ContactPane() {
  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Contact Us</h1>
      </header>
      <div className="products-body contact-page">
        <article className="contact-hero">
          <strong>Mentura Global Pvt Ltd</strong>
          <span className="contact-badge">24/7 Customer Support</span>
          <p>Your dedicated POS partner — reach us anytime for help, training, or new feature requests.</p>
        </article>
        <a className="contact-whatsapp" href="https://wa.me/94711450490" target="_blank" rel="noreferrer">
          <span>
            <strong>WhatsApp — Instant support</strong>
            <span>+94 71 145 0490</span>
            <small>Fastest way to reach us. Tap to chat now.</small>
          </span>
          <span aria-hidden="true">›</span>
        </a>
        <h2>Get in touch</h2>
        <a className="contact-row" href="mailto:contact@menturaglobal.com">
          <span>Email</span>
          <strong>contact@menturaglobal.com</strong>
        </a>
        <a className="contact-row" href="tel:+94711450490">
          <span>Phone</span>
          <strong>+94 71 145 0490</strong>
        </a>
        <a className="contact-row" href="https://www.menturaglobal.com" target="_blank" rel="noreferrer">
          <span>Website</span>
          <strong>www.menturaglobal.com</strong>
        </a>
        <h2>How we can help</h2>
        <article className="contact-help">
          <strong>24/7 customer support</strong>
          <p>Mentura Global Pvt Ltd team is available around the clock for urgent POS issues and guidance.</p>
        </article>
        <article className="contact-help">
          <strong>On-site agent support</strong>
          <p>A Mentura agent can visit your shop for setup, training, and hands-on help.</p>
        </article>
      </div>
    </section>
  )
}

function ProductsPane({
  client,
  store,
  catalog,
  icon,
  onChanged,
  onOpenInventory,
  category,
}: {
  client: SupabaseClient
  store: GroceryStore
  catalog: string
  icon: 'products' | 'fabrics' | 'medicines' | 'menu'
  onChanged: () => void
  onOpenInventory: () => void
  category: ShopCategory
}) {
  const [products, setProducts] = useState<DeskProduct[]>([])
  const [categories, setCategories] = useState<GroceryCategory[]>([])
  const [tab, setTab] = useState<'products' | 'categories'>('products')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<DeskProduct | 'new' | null>(null)
  const [categoryName, setCategoryName] = useState('')
  const [extrasFor, setExtrasFor] = useState<DeskProduct | null>(null)
  const [recipeFor, setRecipeFor] = useState<DeskProduct | null>(null)
  const flags = shopFlags(category)
  const symbol = store.currencySymbol

  async function reload() {
    const [rows, catalog] = await Promise.all([
      loadDeskProducts(client, store.id),
      loadGroceryCatalog(client, store.id),
    ])
    setProducts(rows)
    setCategories(catalog.categories)
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load products'))
  }, [client, store.id])

  const needle = query.trim().toLowerCase()
  const visible = products.filter((product) => {
    if (tab === 'products' && !product.active) return false
    return product.name.toLowerCase().includes(needle) || product.barcode.toLowerCase().includes(needle)
  })
  const categoryMatches = categories.filter((category) => category.name.toLowerCase().includes(needle))

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>{catalog}</h1>
      </header>
      <div className="products-tabs" role="tablist">
        <button type="button" className={tab === 'products' ? 'on' : ''} onClick={() => { setTab('products'); setQuery('') }}>
          <TabGlyph name={icon} />
          {catalog}
        </button>
        <button type="button" className={tab === 'categories' ? 'on' : ''} onClick={() => { setTab('categories'); setQuery('') }}>
          <TabGlyph name="categories" />
          Categories
        </button>
        <button type="button" onClick={onOpenInventory}>
          <TabGlyph name="inventory" />
          Inventory
        </button>
      </div>
      {error ? <p className="g-error products-error">{error}</p> : null}
      {tab === 'products' ? (
        <>
          <div className="products-toolbar">
            <label className="products-search">
              <span className="sr">Search products or scan a barcode</span>
              <input
                value={query}
                placeholder={`Search ${catalog.toLowerCase()} or scan barcode...`}
                onChange={(event) => setQuery(event.target.value)}
              />
              <span className="scan-mark" aria-hidden="true">▦</span>
            </label>
            <span className="products-count">{visible.length} products</span>
            <button type="button" className="products-add" onClick={() => setEditing('new')}>+ Add product</button>
          </div>
          <div className="products-body">
            {products.filter((product) => product.active).length === 0 && !needle ? (
              <div className="products-empty">
                <span className="pos-empty-icon" aria-hidden="true">▢</span>
                <strong>No products yet</strong>
                <p>Add your first product to start selling.</p>
                <button type="button" className="products-add wide" onClick={() => setEditing('new')}>+ Add Product</button>
              </div>
            ) : visible.length === 0 ? (
              <div className="products-empty">
                <strong>No products found</strong>
                <p>Try a different search or barcode.</p>
              </div>
            ) : (
              <div className="products-grid">
                {visible.map((product) => {
                  const photo = productPhoto(product.id, product.name)
                  return (
                  <button key={product.id} type="button" className="products-card" onClick={() => setEditing(product)}>
                    <span className="products-art" aria-hidden="true">
                      {photo ? <img src={photo} alt="" /> : '👜'}
                    </span>
                    <strong>{product.name}</strong>
                    <span className="products-price">{money(product.price, symbol)}</span>
                    <span className="products-stock">Stock: {product.stockQty} {product.unit}</span>
                  </button>
                  )
                })}
              </div>
            )}
          </div>
          <button type="button" className="products-fab" onClick={() => setEditing('new')}>+ Add Product</button>
        </>
      ) : null}
      {tab === 'categories' ? (
        <>
          <form
            className="products-toolbar"
            onSubmit={(event) => {
              event.preventDefault()
              saveDeskCategory(client, store.id, categoryName)
                .then(() => {
                  setCategoryName('')
                  onChanged()
                  return reload()
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add the category'))
            }}
          >
            <label className="products-search">
              <span className="sr">Search categories</span>
              <input value={query} placeholder="Search categories..." onChange={(event) => setQuery(event.target.value)} />
            </label>
            <input className="products-name" value={categoryName} placeholder="New category" onChange={(event) => setCategoryName(event.target.value)} />
            <button type="submit" className="products-add">+ Add category</button>
          </form>
          <div className="products-body">
            {categoryMatches.length === 0 ? (
              <div className="products-empty">
                <strong>No categories yet</strong>
                <p>Add a category to group products.</p>
              </div>
            ) : (
              <div className="products-grid">
                {categoryMatches.map((category) => {
                  const count = products.filter((product) => product.categoryLocalId === category.localId && product.active).length
                  return (
                    <article key={category.localId} className="products-card static">
                      <strong>{category.name}</strong>
                      <span className="products-stock">{count} products</span>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </>
      ) : null}
      {editing ? (
        <ProductForm
          store={store}
          categories={categories}
          product={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            const id = await saveDeskProduct(client, store.id, input)
            if (input.photo !== undefined) saveProductPhoto(id, input.photo)
            if (editing !== 'new') {
              /* keep id */
            }
            setEditing(null)
            onChanged()
            await reload()
          }}
          onExtras={editing !== 'new' && flags.modifiers ? () => setExtrasFor(editing) : undefined}
          onRecipe={editing !== 'new' && flags.recipes ? () => setRecipeFor(editing) : undefined}
          onHide={
            editing === 'new'
              ? undefined
              : async () => {
                  await setProductActive(client, store.id, editing.id, !editing.active)
                  setEditing(null)
                  onChanged()
                  await reload()
                }
          }
          onStock={
            editing === 'new'
              ? undefined
              : async (qty) => {
                  await adjustDeskStock(client, store.id, editing, qty, 'Counted on the till')
                  onChanged()
                  await reload()
                }
          }
        />
      ) : null}
      {extrasFor ? <ModifierSheet storeId={store.id} product={extrasFor} onClose={() => setExtrasFor(null)} /> : null}
      {recipeFor ? (
        <RecipeSheet
          client={client}
          store={store}
          product={recipeFor}
          products={products}
          onClose={() => setRecipeFor(null)}
          onChanged={onChanged}
        />
      ) : null}
    </section>
  )
}

function TabGlyph({ name }: { name: 'products' | 'fabrics' | 'medicines' | 'menu' | 'categories' | 'inventory' }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true as const }
  if (name === 'categories') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 3h7v4h-7v-4z" />
      </svg>
    )
  }
  if (name === 'inventory') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M3 10 12 4l9 6v9H3v-9zm2 1.2V17h14v-5.8l-7-4.6-7 4.6z" />
      </svg>
    )
  }
  if (name === 'fabrics') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M12 3 8 8h3v11h2V8h3L12 3zm-6 9v2h4v6H6v2h12v-2h-4v-6h4v-2H6z" />
      </svg>
    )
  }
  if (name === 'medicines') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7V3z" />
      </svg>
    )
  }
  if (name === 'menu') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 3h2v8a2 2 0 1 1-2 0V3zm5 0h2v18h-2V3zm5 4h2v6a2 2 0 1 1-2 0V7z" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path fill="currentColor" d="M4 7h16v12H4V7zm2-3h12l1 2H5l1-2z" />
    </svg>
  )
}

function StudioGlyph({ name }: { name: 'truck' | 'po' | 'grn' | 'calendar' | 'receipt' | 'people' | 'person' | 'wallet' }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true as const }
  if (name === 'truck') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M3 6h11v9H3V6zm12 2h3.2L21 11.2V15h-6V8zM7 18a2 2 0 1 0 0.01 0H7zm10 0a2 2 0 1 0 0.01 0H17z" />
      </svg>
    )
  }
  if (name === 'po') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 3h9l4 4v14H6V3zm8 1.5V8h3.5L14 4.5zM8 12h8v1.5H8V12zm0 3h8v1.5H8V15z" />
      </svg>
    )
  }
  if (name === 'grn') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M7 3h7l4 4v14H7V3zm6 1.6V8h3.4L13 4.6zM9 12h6v1.4H9V12zm0 3h6v1.4H9V15z" />
      </svg>
    )
  }
  if (name === 'calendar') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M7 2h2v2h6V2h2v2h3v16H4V4h3V2zm11 8H6v8h12v-8z" />
      </svg>
    )
  }
  if (name === 'receipt') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3zm2 4v1.5h8V7H8zm0 3.5V12h8v-1.5H8zm0 3.5v1.5h5V14H8z" />
      </svg>
    )
  }
  if (name === 'people') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm6.2 0a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM3.5 18.5c.4-2.6 2.6-4 5.5-4s5.1 1.4 5.5 4v1H3.5v-1zm11.2-.4c.2.5.3.9.3 1.4v1h5.5v-.8c-.3-2-2-3.2-4.2-3.2-.6 0-1.1.1-1.6.2z" />
      </svg>
    )
  }
  if (name === 'person') {
    return (
      <svg {...common}>
        <path fill="currentColor" d="M12 12a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 12 12zm-5.5 7.2c.5-2.8 2.7-4.2 5.5-4.2s5 1.4 5.5 4.2v.8h-11v-.8z" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path fill="currentColor" d="M3 7h18v10H3V7zm2 2v6h14V9H5zm11.2 1.2h2.3v1.6h-2.3V10.2z" />
    </svg>
  )
}

function ProductForm({
  store,
  categories,
  product,
  onClose,
  onSave,
  onHide,
  onStock,
  onExtras,
  onRecipe,
}: {
  store: GroceryStore
  categories: GroceryCategory[]
  product: DeskProduct | null
  onClose: () => void
  onSave: (input: {
    id?: string
    name: string
    barcode: string
    categoryLocalId: string
    price: number
    costPrice: number
    stockQty: number
    reorderPoint: number
    reorderQty: number
    unit: string
    photo?: string
  }) => Promise<void>
  onHide?: () => Promise<void>
  onStock?: (qty: number) => Promise<void>
  onExtras?: () => void
  onRecipe?: () => void
}) {
  const [name, setName] = useState(product?.name ?? '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [categoryLocalId, setCategoryLocalId] = useState(product?.categoryLocalId ?? categories[0]?.localId ?? '')
  const [price, setPrice] = useState(String(product?.price ?? ''))
  const [cost, setCost] = useState(String(product?.costPrice ?? ''))
  const [stock, setStock] = useState(String(product?.stockQty ?? '20'))
  const [reorder, setReorder] = useState(String(product?.reorderPoint ?? '0'))
  const [reorderQty, setReorderQty] = useState(String(product?.reorderQty ?? '0'))
  const [unit, setUnit] = useState(product?.unit ?? 'piece')
  const [photo, setPhoto] = useState<string | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const currentPhoto = photo !== undefined ? photo : product ? productPhoto(product.id, product.name) ?? '' : ''

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          onSave({
            id: product?.id,
            name,
            barcode,
            categoryLocalId,
            price: Number(price) || 0,
            costPrice: Number(cost) || 0,
            stockQty: Number(stock) || 0,
            reorderPoint: Number(reorder) || 0,
            reorderQty: Number(reorderQty) || 0,
            unit,
            photo,
          })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : 'Could not save the product')
              setBusy(false)
            })
        }}
      >
        <header className="g-sheet-head">
          <h2>{product ? product.name : 'New product'}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <div className="product-photo-field">
          <span>Photo</span>
          {currentPhoto ? <img src={currentPhoto} alt="" /> : <span className="products-art" aria-hidden="true">👜</span>}
          <label className="settings-outline">
            {currentPhoto ? 'Change photo' : 'Add photo'}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                setBusy(true)
                readProductPhoto(file)
                  .then((dataUrl) => {
                    setPhoto(dataUrl)
                    setError('')
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not read the photo'))
                  .finally(() => setBusy(false))
              }}
            />
          </label>
          {currentPhoto ? (
            <button type="button" className="grocery-link" onClick={() => setPhoto('')}>
              Remove photo
            </button>
          ) : null}
        </div>
        <label>Name<input value={name} required onChange={(event) => setName(event.target.value)} /></label>
        <label>Barcode<input value={barcode} onChange={(event) => setBarcode(event.target.value)} /></label>
        <label>
          Category
          <select value={categoryLocalId} onChange={(event) => setCategoryLocalId(event.target.value)}>
            <option value="">None</option>
            {categories.map((category) => (
              <option key={category.localId} value={category.localId}>{category.name}</option>
            ))}
          </select>
        </label>
        <label>Price ({store.currencySymbol})<input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <label>Cost<input inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
        <label>Unit<input value={unit} onChange={(event) => setUnit(event.target.value)} /></label>
        <label>
          {product ? 'Stock on hand' : 'Opening stock'}
          <input inputMode="decimal" value={stock} onChange={(event) => setStock(event.target.value)} />
        </label>
        <label>Reorder point<input inputMode="decimal" value={reorder} onChange={(event) => setReorder(event.target.value)} /></label>
        <label>Buy quantity<input inputMode="decimal" value={reorderQty} onChange={(event) => setReorderQty(event.target.value)} /></label>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
        {product && onStock ? (
          <button
            type="button"
            className="g-pay ghost"
            onClick={() => {
              const next = window.prompt('Counted quantity', String(product.stockQty))
              if (next == null) return
              setBusy(true)
              onStock(Number(next) || 0).catch((err: unknown) => {
                setError(err instanceof Error ? err.message : 'Could not update stock')
                setBusy(false)
              })
            }}
          >
            Count stock
          </button>
        ) : null}
        {product && onExtras ? (
          <button type="button" className="g-pay ghost" onClick={onExtras}>Extras</button>
        ) : null}
        {product && onRecipe ? (
          <button type="button" className="g-pay ghost" onClick={onRecipe}>Recipe</button>
        ) : null}
        {product && onHide ? (
          <button type="button" className="grocery-link" onClick={() => void onHide()}>
            {product.active ? 'Hide product' : 'Show product'}
          </button>
        ) : null}
      </form>
    </div>
  )
}

function BuyingPane({
  client,
  store,
  onChanged,
}: {
  client: SupabaseClient
  store: GroceryStore
  onChanged: () => void
}) {
  const [tab, setTab] = useState<'suppliers' | 'orders' | 'grn'>('suppliers')
  const [suppliers, setSuppliers] = useState<DeskSupplier[]>([])
  const [orders, setOrders] = useState<DeskPurchase[]>([])
  const [grns, setGrns] = useState<DeskGrn[]>([])
  const [products, setProducts] = useState<DeskProduct[]>([])
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [lines, setLines] = useState<BuyItem[]>([])
  const [query, setQuery] = useState('')
  const [addingSupplier, setAddingSupplier] = useState(false)
  const [selectedSupplier, setSelectedSupplier] = useState<DeskSupplier | null>(null)
  const [addingOrder, setAddingOrder] = useState(false)
  const [receiving, setReceiving] = useState<DeskPurchase | 'new' | null>(null)
  const [returning, setReturning] = useState<DeskGrn | null>(null)
  const [returnedIds, setReturnedIds] = useState<string[]>([])

  async function reload() {
    const [nextSuppliers, nextOrders, nextGrns, nextProducts, nextReturned] = await Promise.all([
      loadDeskSuppliers(client, store.id),
      loadDeskPurchases(client, store.id),
      loadDeskGrns(client, store.id),
      loadDeskProducts(client, store.id),
      loadReturnedGrnIds(client, store.id),
    ])
    setSuppliers(nextSuppliers)
    setOrders(nextOrders)
    setGrns(nextGrns)
    setProducts(nextProducts.filter((product) => product.active))
    setReturnedIds(nextReturned)
    setSupplierId((current) => current || nextSuppliers[0]?.localId || '')
    setProductId((current) => current || nextProducts[0]?.localId || '')
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load buying'))
  }, [client, store.id])

  const names = new Map(suppliers.map((supplier) => [supplier.localId, supplier.name]))
  const needle = query.trim().toLowerCase()
  const visibleSuppliers = suppliers.filter((supplier) =>
    supplier.name.toLowerCase().includes(needle) || supplier.phone.toLowerCase().includes(needle),
  )
  const visibleOrders = orders.filter((order) => {
    const label = `${order.number} ${names.get(order.supplierLocalId) ?? ''} ${order.status}`.toLowerCase()
    return label.includes(needle)
  })
  const visibleGrns = grns.filter((grn) => {
    const po = orders.find((order) => order.id === grn.poId)
    const label = `${grn.number} ${names.get(grn.supplierLocalId) ?? ''} ${po?.number ?? ''} ${grn.notes}`.toLowerCase()
    return label.includes(needle)
  })

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Procurement</h1>
      </header>
      <div className="products-tabs" role="tablist">
        <button type="button" className={tab === 'suppliers' ? 'on' : ''} onClick={() => { setTab('suppliers'); setQuery('') }}>
          <StudioGlyph name="truck" />
          Suppliers
        </button>
        <button type="button" className={tab === 'orders' ? 'on' : ''} onClick={() => { setTab('orders'); setQuery('') }}>
          <StudioGlyph name="po" />
          Purchase Orders
        </button>
        <button type="button" className={tab === 'grn' ? 'on' : ''} onClick={() => { setTab('grn'); setQuery('') }}>
          <StudioGlyph name="grn" />
          GRN
        </button>
      </div>
      {error ? <p className="g-error products-error">{error}</p> : null}
      {tab === 'suppliers' ? (
        <>
          <div className="products-toolbar">
            <label className="products-search">
              <span className="sr">Search suppliers</span>
              <input value={query} placeholder="Search suppliers..." onChange={(event) => setQuery(event.target.value)} />
            </label>
            <button type="button" className="products-add" onClick={() => setAddingSupplier(true)}>+ Add supplier</button>
          </div>
          <div className="products-body">
            {visibleSuppliers.length === 0 ? (
              <div className="products-empty">
                <strong>{needle ? 'No suppliers found' : 'No suppliers yet'}</strong>
              </div>
            ) : (
              <ul className="studio-list">
                {visibleSuppliers.map((supplier) => (
                  <li key={supplier.localId}>
                    <button type="button" onClick={() => setSelectedSupplier(supplier)}>
                      <strong>{supplier.name}</strong>
                      <span>{supplier.phone || 'No phone'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
      {tab === 'orders' ? (
        <>
          <div className="products-toolbar">
            <label className="products-search">
              <span className="sr">Search purchase orders</span>
              <input value={query} placeholder="Search purchase orders..." onChange={(event) => setQuery(event.target.value)} />
            </label>
            <button type="button" className="products-add" onClick={() => setAddingOrder(true)}>+ New order</button>
          </div>
          <div className="products-body">
            {visibleOrders.length === 0 ? (
              <div className="products-empty">
                <strong>{needle ? 'No purchase orders found' : 'No purchase orders yet'}</strong>
              </div>
            ) : (
              <ul className="studio-list">
                {visibleOrders.map((order) => (
                  <li key={order.id}>
                    <div>
                      <strong>{order.number}</strong>
                      <span>{names.get(order.supplierLocalId) ?? 'Supplier'} · {order.status} · {money(order.total, store.currencySymbol)}</span>
                    </div>
                    {order.status !== 'received' ? (
                      <button type="button" onClick={() => setReceiving(order)}>Receive</button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
      {tab === 'grn' ? (
        <>
          <div className="products-toolbar">
            <label className="products-search">
              <span className="sr">Search goods receipts</span>
              <input value={query} placeholder="Search GRN..." onChange={(event) => setQuery(event.target.value)} />
            </label>
            <button type="button" className="products-add" onClick={() => setReceiving('new')}>Receive stock</button>
          </div>
          <div className="products-body">
            {visibleGrns.length === 0 ? (
              <div className="products-empty">
                <strong>{needle ? 'No receipts found' : 'No goods receipts yet'}</strong>
                <p>Receive stock from a supplier. The quantities are added to the shelf.</p>
              </div>
            ) : (
              <ul className="studio-list">
                {visibleGrns.map((grn) => {
                  const po = orders.find((order) => order.id === grn.poId)
                  const when = grn.receivedAt && !Number.isNaN(new Date(grn.receivedAt).getTime()) ? formatWhen(grn.receivedAt, store.timezone) : ''
                  return (
                    <li key={grn.id}>
                      <div>
                        <strong>{grn.number || 'GRN'}</strong>
                        <span>
                          {names.get(grn.supplierLocalId) ?? 'Supplier'}
                          {when ? ` · ${when}` : ''}
                          {po ? ` · ${po.number}` : ''}
                          {' · '}
                          {money(grn.total, store.currencySymbol)}
                        </span>
                        <span>{grn.items.map((item) => `${item.qty} ${item.name || 'item'}`).join(', ') || 'No lines'}</span>
                      </div>
                      {returnedIds.includes(grn.id) ? (
                        <span>Returned</span>
                      ) : (
                        <button type="button" onClick={() => setReturning(grn)}>Return</button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      ) : null}
      {selectedSupplier ? (
        <SupplierSheet
          supplier={selectedSupplier}
          orders={orders.filter((order) => order.supplierLocalId === selectedSupplier.localId)}
          grns={grns.filter((grn) => grn.supplierLocalId === selectedSupplier.localId)}
          symbol={store.currencySymbol}
          onClose={() => setSelectedSupplier(null)}
          onSave={async (input) => {
            await saveDeskSupplier(client, store.id, { ...input, localId: selectedSupplier.localId })
            setSelectedSupplier(null)
            await reload()
          }}
        />
      ) : null}
      {receiving ? (
        <GrnSheet
          store={store}
          suppliers={suppliers}
          products={products}
          order={receiving === 'new' ? null : receiving}
          onClose={() => setReceiving(null)}
          onSave={async (input) => {
            await receiveDeskGrn(client, store.id, input)
            setReceiving(null)
            setTab('grn')
            setError('')
            onChanged()
            await reload()
          }}
        />
      ) : null}
      {returning ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setReturning(null)}>
          <ReturnSheet
            grn={returning}
            symbol={store.currencySymbol}
            onClose={() => setReturning(null)}
            onSave={async (reason) => {
              await returnDeskGrn(client, store.id, returning, reason)
              setReturning(null)
              onChanged()
              await reload()
            }}
          />
        </div>
      ) : null}
      {addingSupplier ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setAddingSupplier(false)}>
          <form
            className="g-sheet"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault()
              saveDeskSupplier(client, store.id, { name, contact: '', phone })
                .then(() => {
                  setName('')
                  setPhone('')
                  setAddingSupplier(false)
                  return reload()
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add the supplier'))
            }}
          >
            <header className="g-sheet-head">
              <h2>Add supplier</h2>
              <button type="button" className="grocery-close" onClick={() => setAddingSupplier(false)}>Close</button>
            </header>
            <label className="desk-field">Supplier name<input value={name} required onChange={(event) => setName(event.target.value)} /></label>
            <label className="desk-field">Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <button type="submit" className="g-pay">Save supplier</button>
          </form>
        </div>
      ) : null}
      {addingOrder ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setAddingOrder(false)}>
          <section className="g-sheet" onClick={(event) => event.stopPropagation()}>
            <header className="g-sheet-head">
              <h2>New purchase order</h2>
              <button type="button" className="grocery-close" onClick={() => setAddingOrder(false)}>Close</button>
            </header>
            <label className="desk-field">
              Supplier
              <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                {suppliers.map((supplier) => (
                  <option key={supplier.localId} value={supplier.localId}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <div className="desk-inline">
              <select value={productId} onChange={(event) => setProductId(event.target.value)}>
                {products.map((product) => (
                  <option key={product.localId} value={product.localId}>{product.name}</option>
                ))}
              </select>
              <input inputMode="decimal" value={qty} onChange={(event) => setQty(event.target.value)} />
              <button
                type="button"
                className="g-pay slim"
                onClick={() => {
                  const product = products.find((row) => row.localId === productId)
                  if (!product) return
                  setLines((current) => [...current, { productLocalId: product.localId, name: product.name, qty: Number(qty) || 1, cost: product.costPrice || product.price }])
                }}
              >
                Add line
              </button>
            </div>
            <ul className="desk-list">
              {lines.map((line, index) => (
                <li key={`${line.productLocalId}-${index}`}><strong>{line.name}</strong><span>{line.qty} × {money(line.cost, store.currencySymbol)}</span></li>
              ))}
            </ul>
            <button
              type="button"
              className="g-pay"
              onClick={() => {
                saveDeskPurchase(client, store.id, supplierId, lines)
                  .then(() => {
                    setLines([])
                    setAddingOrder(false)
                    return reload()
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the order'))
              }}
            >
              Save purchase order
            </button>
          </section>
        </div>
      ) : null}
    </section>
  )
}

function SupplierSheet({
  supplier,
  orders,
  grns,
  symbol,
  onClose,
  onSave,
}: {
  supplier: DeskSupplier
  orders: DeskPurchase[]
  grns: DeskGrn[]
  symbol: string
  onClose: () => void
  onSave: (input: { name: string; contact: string; phone: string; email: string; address: string; terms: string; leadDays: number }) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(supplier.name)
  const [contact, setContact] = useState(supplier.contact)
  const [phone, setPhone] = useState(supplier.phone)
  const [email, setEmail] = useState(supplier.email)
  const [address, setAddress] = useState(supplier.address)
  const [terms, setTerms] = useState(supplier.terms)
  const [leadDays, setLeadDays] = useState(supplier.leadDays ? String(supplier.leadDays) : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const facts = [
    ['Phone', supplier.phone],
    ['Contact', supplier.contact],
    ['Email', supplier.email],
    ['Address', supplier.address],
    ['Payment terms', supplier.terms],
    ['Lead time', supplier.leadDays ? `${supplier.leadDays} days` : ''],
  ]

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          onSave({ name, contact, phone, email, address, terms, leadDays: Number(leadDays) || 0 })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : 'Could not save the supplier')
              setBusy(false)
            })
        }}
      >
        <header className="g-sheet-head">
          <h2>{supplier.name}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        {editing ? (
          <>
            <label className="desk-field">Supplier name<input value={name} required onChange={(event) => setName(event.target.value)} /></label>
            <label className="desk-field">Contact person<input value={contact} onChange={(event) => setContact(event.target.value)} /></label>
            <label className="desk-field">Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label className="desk-field">Email<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="desk-field">Address<input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
            <label className="desk-field">Payment terms<input value={terms} placeholder="Net 30" onChange={(event) => setTerms(event.target.value)} /></label>
            <label className="desk-field">Lead time (days)<input inputMode="numeric" value={leadDays} onChange={(event) => setLeadDays(event.target.value)} /></label>
            {error ? <p className="g-error">{error}</p> : null}
            <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Saving…' : 'Save supplier'}</button>
          </>
        ) : (
          <>
            <ul className="stock-list">
              {facts.map(([label, value]) => (
                <li key={label}>
                  <div>
                    <strong>{label}</strong>
                    <span>{value || 'Not set'}</span>
                  </div>
                </li>
              ))}
            </ul>
            <h3>Purchase orders</h3>
            {orders.length === 0 ? <p>No purchase orders for {supplier.name}.</p> : (
              <ul className="desk-list">
                {orders.map((order) => (
                  <li key={order.id}><strong>{order.number}</strong><span>{order.status} · {money(order.total, symbol)}</span></li>
                ))}
              </ul>
            )}
            <h3>Goods receipts</h3>
            {grns.length === 0 ? <p>No goods receipts for {supplier.name}.</p> : (
              <ul className="desk-list">
                {grns.map((grn) => (
                  <li key={grn.id}><strong>{grn.number}</strong><span>{money(grn.total, symbol)} · {grn.items.length} {grn.items.length === 1 ? 'line' : 'lines'}</span></li>
                ))}
              </ul>
            )}
            <button type="button" className="g-pay" onClick={() => setEditing(true)}>Edit supplier</button>
          </>
        )}
      </form>
    </div>
  )
}

function GrnSheet({
  store,
  suppliers,
  products,
  order,
  onClose,
  onSave,
}: {
  store: GroceryStore
  suppliers: DeskSupplier[]
  products: DeskProduct[]
  order: DeskPurchase | null
  onClose: () => void
  onSave: (input: { supplierLocalId: string; poId?: string; items: BuyItem[]; notes: string }) => Promise<void>
}) {
  const [supplierId, setSupplierId] = useState(order?.supplierLocalId || suppliers[0]?.localId || '')
  const [lines, setLines] = useState<BuyItem[]>(
    order?.items.map((item) => ({ ...item, batch: item.batch ?? '', expiry: item.expiry ?? '' })) ?? [],
  )
  const [productId, setProductId] = useState(products[0]?.localId ?? '')
  const [notes, setNotes] = useState(order ? order.number : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const symbol = store.currencySymbol
  const total = lines.reduce((sum, line) => sum + line.qty * line.cost, 0)

  function addProduct() {
    const product = products.find((row) => row.localId === productId)
    if (!product) return
    setLines((current) => [
      ...current,
      { productLocalId: product.localId, name: product.name, qty: 1, cost: product.costPrice, batch: '', expiry: '' },
    ])
  }

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          onSave({ supplierLocalId: supplierId, poId: order?.id, items: lines, notes })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : 'Could not receive the goods')
              setBusy(false)
            })
        }}
      >
        <header className="g-sheet-head">
          <h2>{order ? `Receive ${order.number}` : 'Receive stock'}</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <label className="desk-field">
          Supplier
          <select value={supplierId} disabled={Boolean(order)} onChange={(event) => setSupplierId(event.target.value)}>
            {suppliers.length === 0 ? <option value="">No suppliers yet</option> : null}
            {suppliers.map((supplier) => (
              <option key={supplier.localId} value={supplier.localId}>{supplier.name}</option>
            ))}
          </select>
        </label>
        {order ? null : (
          <div className="desk-inline">
            <select value={productId} onChange={(event) => setProductId(event.target.value)}>
              {products.map((product) => (
                <option key={product.localId} value={product.localId}>{product.name}</option>
              ))}
            </select>
            <button type="button" className="g-pay slim" onClick={addProduct}>Add product</button>
          </div>
        )}
        {lines.length === 0 ? <p>Add the products that arrived.</p> : null}
        <ul className="stock-list">
          {lines.map((line, index) => (
            <li key={`${line.productLocalId}-${index}`}>
              <div>
                <strong>{line.name || 'Product'}</strong>
                <span>Line {money(line.qty * line.cost, symbol)}</span>
              </div>
              <div className="grn-line">
                <input aria-label={`Received ${line.name}`} inputMode="decimal" value={String(line.qty)} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, qty: Number(event.target.value) || 0 } : row))} />
                <input aria-label={`Cost ${line.name}`} inputMode="decimal" value={String(line.cost)} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, cost: Number(event.target.value) || 0 } : row))} />
                <input aria-label={`Batch ${line.name}`} placeholder="Batch" value={line.batch ?? ''} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, batch: event.target.value } : row))} />
                <input aria-label={`Expiry ${line.name}`} type="date" value={(line.expiry ?? '').slice(0, 10)} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, expiry: event.target.value } : row))} />
                {order ? null : (
                  <button type="button" onClick={() => setLines((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <label className="desk-field">Notes<input value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <p className="g-due">Total cost <strong>{money(total, symbol)}</strong></p>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Saving…' : 'Confirm GRN'}</button>
      </form>
    </div>
  )
}

function ReturnSheet({
  grn,
  symbol,
  onClose,
  onSave,
}: {
  grn: DeskGrn
  symbol: string
  onClose: () => void
  onSave: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('Returned to supplier')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="g-sheet"
      onClick={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault()
        setBusy(true)
        onSave(reason).catch((err: unknown) => {
          setError(err instanceof Error ? err.message : 'Could not return the goods')
          setBusy(false)
        })
      }}
    >
      <header className="g-sheet-head">
        <h2>Return {grn.number}</h2>
        <button type="button" className="grocery-close" onClick={onClose}>Close</button>
      </header>
      <p>{grn.items.map((item) => `${item.qty} ${item.name}`).join(', ')} · {money(grn.total, symbol)}</p>
      <label className="desk-field">Reason<input value={reason} required onChange={(event) => setReason(event.target.value)} /></label>
      {error ? <p className="g-error">{error}</p> : null}
      <button type="submit" className="g-pay" disabled={busy}>{busy ? 'Saving…' : 'Confirm return'}</button>
    </form>
  )
}

function OrdersPane({
  client,
  store,
  onChanged,
}: {
  client: SupabaseClient
  store: GroceryStore
  onChanged: () => void
}) {
  const [orders, setOrders] = useState<DeskOrder[]>([])
  const [selected, setSelected] = useState<DeskOrder | null>(null)
  const [items, setItems] = useState<DeskOrderItem[]>([])
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today')
  const [payFilter, setPayFilter] = useState('all')
  const today = todayYmd(store.timezone)
  const [customStart, setCustomStart] = useState(today)
  const [customEnd, setCustomEnd] = useState(today)

  function reload() {
    return loadDeskOrders(client, store.id).then(setOrders)
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load orders'))
  }, [client, store.id])

  const needle = query.trim().toLowerCase()
  const range =
    kind === 'yesterday'
      ? periodWindow('custom', store.timezone, shiftYmd(today, -1), shiftYmd(today, -1))
      : kind === 'week'
        ? periodWindow('week', store.timezone, '', '')
        : kind === 'month'
          ? periodWindow('month', store.timezone, '', '')
          : kind === 'custom'
            ? periodWindow('custom', store.timezone, customStart, customEnd)
            : periodWindow('today', store.timezone, '', '')
  const visible = orders.filter((order) => {
    const text = `${order.number} ${order.method} ${order.status}`.toLowerCase()
    if (payFilter !== 'all' && order.method !== payFilter) return false
    if (needle && !text.includes(needle)) return false
    if (!range) return false
    const at = new Date(order.completedAt).getTime()
    if (Number.isNaN(at)) return false
    return at >= new Date(range.start).getTime() && at < new Date(range.end).getTime()
  })
  const ranges: { id: typeof kind; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'week', label: 'This Week' },
    { id: 'month', label: 'This Month' },
    { id: 'custom', label: 'Custom' },
  ]

  return (
    <section className="products-screen">
      <header className="products-title split">
        <h1>Orders</h1>
        <button type="button" className="icon-btn" aria-label="Custom date" onClick={() => setKind('custom')}>
          <StudioGlyph name="calendar" />
        </button>
      </header>
      {error ? <p className="g-error products-error">{error}</p> : null}
      <div className="date-row">
        <span className="date-label">Date</span>
        {ranges.map((item) => (
          <button key={item.id} type="button" className={kind === item.id ? 'date-chip on' : 'date-chip'} onClick={() => setKind(item.id)}>
            {kind === item.id ? '✓ ' : ''}{item.label}
          </button>
        ))}
      </div>
      {kind === 'custom' ? (
        <div className="date-custom">
          <label>From<input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label>
          <label>To<input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label>
        </div>
      ) : null}
      <div className="products-toolbar">
        <label className="products-search">
          <span className="sr">Search orders</span>
          <input value={query} placeholder="Search orders..." onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
      <div className="date-row">
        <span className="date-label">Payment</span>
        {['all', 'cash', 'card', 'upi', 'credit'].map((method) => (
          <button key={method} type="button" className={payFilter === method ? 'date-chip on' : 'date-chip'} onClick={() => setPayFilter(method)}>
            {method === 'all' ? 'All payments' : method.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="products-body">
        {visible.length === 0 ? (
          <div className="products-empty">
            <StudioGlyph name="receipt" />
            <strong>{needle ? 'No orders found' : 'No orders in this period'}</strong>
            <p>{needle ? 'Try a different search.' : 'Try a different date range.'}</p>
          </div>
        ) : (
          <ul className="studio-list">
            {visible.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(order)
                    loadDeskOrderItems(client, order.id)
                      .then(setItems)
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the bill'))
                  }}
                >
                  <strong>{order.number}</strong>
                  <span>
                    {formatWhen(order.completedAt, store.timezone)} · {order.status} · {order.method || 'cash'} · {money(order.total, store.currencySymbol)}
                    {order.refunded > 0 ? ` · ${order.refunded >= order.total ? 'FULL REFUND' : 'PARTIAL REFUND'}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setSelected(null)}>
          <section className="g-sheet" onClick={(event) => event.stopPropagation()}>
            <header className="g-sheet-head">
              <h2>{selected.number}</h2>
              <button type="button" className="grocery-close" onClick={() => setSelected(null)}>Close</button>
            </header>
            <ul className="desk-list">
              {items.map((item) => (
                <li key={`${item.name}-${item.qty}`}><strong>{item.name}</strong><span>{item.qty} × {money(item.price, store.currencySymbol)}</span></li>
              ))}
            </ul>
            <p>Tax {money(selected.tax, store.currencySymbol)} · Discount {money(selected.discount, store.currencySymbol)}</p>
            {selected.refunded === 0 ? (
              <button
                type="button"
                className="g-pay"
                onClick={() => {
                  refundDeskOrder(client, store.id, selected)
                    .then(() => {
                      setSelected(null)
                      onChanged()
                      return reload()
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not refund the bill'))
                }}
              >
                Refund bill
              </button>
            ) : (
              <p className="g-ok">Refunded {money(selected.refunded, store.currencySymbol)}</p>
            )}
          </section>
        </div>
      ) : null}
    </section>
  )
}

function shiftYmd(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const date = new Date(Date.UTC(year || 1970, (month || 1) - 1, (day || 1) + days))
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, '0')
  const nextDay = String(date.getUTCDate()).padStart(2, '0')
  return `${date.getUTCFullYear()}-${nextMonth}-${nextDay}`
}

function CustomersPane({ client, store, category }: { client: SupabaseClient; store: GroceryStore; category: ShopCategory }) {
  const [customers, setCustomers] = useState<DeskCustomer[]>([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [limit, setLimit] = useState('0')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [creditOnly, setCreditOnly] = useState(false)
  const [editing, setEditing] = useState<DeskCustomer | 'new' | null>(null)

  function reload() {
    return loadDeskCustomers(client, store.id).then(setCustomers)
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load customers'))
  }, [client, store.id])

  function openCustomer(customer: DeskCustomer | 'new') {
    if (customer === 'new') {
      setName('')
      setPhone('')
      setLimit('0')
    } else {
      setName(customer.name)
      setPhone(customer.phone)
      setLimit(String(customer.creditLimit))
    }
    setEditing(customer)
    setError('')
  }

  const needle = query.trim().toLowerCase()
  const visible = customers.filter((customer) => {
    if (creditOnly && customer.creditBalance <= 0) return false
    return customer.name.toLowerCase().includes(needle) || customer.phone.toLowerCase().includes(needle)
  })

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Customers</h1>
      </header>
      {error ? <p className="g-error products-error">{error}</p> : null}
      <div className="products-toolbar">
        <label className="products-search">
          <span className="sr">Search by name or phone</span>
          <input value={query} placeholder="Search by name or phone..." onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button type="button" className="products-add" onClick={() => openCustomer('new')}>
          <StudioGlyph name="person" />
          + Add customer
        </button>
      </div>
      <div className="studio-segment" role="tablist">
        <button type="button" className={creditOnly ? '' : 'on'} onClick={() => setCreditOnly(false)}>
          {creditOnly ? '' : '✓ '}All
        </button>
        <button type="button" className={creditOnly ? 'on' : ''} onClick={() => setCreditOnly(true)}>
          {creditOnly ? '✓ ' : <StudioGlyph name="wallet" />}
          Credit
        </button>
      </div>
      <div className="products-body">
        {visible.length === 0 ? (
          <div className="products-empty">
            <StudioGlyph name="people" />
            <strong>{needle || creditOnly ? 'No customers found' : 'No customers yet'}</strong>
            <p>{needle || creditOnly ? 'Try another search or the All list.' : 'Add your first customer to start tracking purchases.'}</p>
            {needle || creditOnly ? null : (
              <button type="button" className="products-add wide" onClick={() => openCustomer('new')}>+ Add customer</button>
            )}
          </div>
        ) : (
          <ul className="studio-list">
            {visible.map((customer) => (
              <li key={customer.id}>
                <button type="button" className="studio-open" onClick={() => openCustomer(customer)}>
                  <span>
                    <strong>{customer.name}</strong>
                    <span>
                      {customer.phone || 'No phone'} · spent {money(customer.totalSpent, store.currencySymbol)} · credit{' '}
                      {money(customer.creditBalance, store.currencySymbol)}
                      {shopFlags(category).loyalty ? ` · ${loyaltyBalance(store.id, customer.localId)} points` : ''}
                    </span>
                  </span>
                  <em>Edit</em>
                </button>
                {customer.creditBalance > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const amount = window.prompt('Amount collected', String(customer.creditBalance))
                      if (amount == null) return
                      collectDeskCredit(client, store.id, customer, Number(amount) || 0, 'cash')
                        .then(reload)
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not collect the payment'))
                    }}
                  >
                    Collect
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setEditing(null)}>
          <form
            className="g-sheet"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault()
              const input = { name, phone, creditLimit: Number(limit) || 0 }
              const save = editing === 'new'
                ? saveDeskCustomer(client, store.id, { ...input, email: '' })
                : updateDeskCustomer(client, store.id, editing, input)
              save
                .then(() => {
                  setName('')
                  setPhone('')
                  setLimit('0')
                  setEditing(null)
                  return reload()
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : editing === 'new' ? 'Could not add the customer' : 'Could not save the customer'))
            }}
          >
            <header className="g-sheet-head">
              <h2>{editing === 'new' ? 'Add customer' : 'Edit customer'}</h2>
              <button type="button" className="grocery-close" onClick={() => setEditing(null)}>Close</button>
            </header>
            {error ? <p className="g-error">{error}</p> : null}
            <label className="desk-field">Name<input value={name} required onChange={(event) => setName(event.target.value)} /></label>
            <label className="desk-field">Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label className="desk-field">Credit limit<input inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} /></label>
            <button type="submit" className="g-pay">Save customer</button>
          </form>
        </div>
      ) : null}
    </section>
  )
}

function ReportsPane({ client, store }: { client: SupabaseClient; store: GroceryStore }) {
  const [tab, setTab] = useState<'sales' | 'stock' | 'voids' | 'tax' | 'credit'>('sales')
  const [insight, setInsight] = useState<'overview' | 'profit' | 'forecast' | 'reorder' | 'customers'>('overview')
  const [summary, setSummary] = useState<PeriodSummary | null>(null)
  const [low, setLow] = useState<LowStockRow[]>([])
  const [voids, setVoids] = useState<VoidRow[]>([])
  const [credit, setCredit] = useState<CreditCustomer[]>([])
  const [reorder, setReorder] = useState<DeskProduct[]>([])
  const [error, setError] = useState('')
  const [kind, setKind] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today')
  const today = todayYmd(store.timezone)
  const [customStart, setCustomStart] = useState(today)
  const [customEnd, setCustomEnd] = useState(today)
  const range =
    kind === 'yesterday'
      ? periodWindow('custom', store.timezone, shiftYmd(today, -1), shiftYmd(today, -1))
      : kind === 'week'
        ? periodWindow('week', store.timezone, '', '')
        : kind === 'month'
          ? periodWindow('month', store.timezone, '', '')
          : kind === 'custom'
            ? periodWindow('custom', store.timezone, customStart, customEnd)
            : periodWindow('today', store.timezone, '', '')

  useEffect(() => {
    if (!range) return
    Promise.all([
      loadPeriodSummary(client, store.id, range, store.timezone),
      loadLowStock(client, store.id),
      loadVoids(client, store.id, range),
      loadCreditCustomers(client, store.id),
      loadDeskProducts(client, store.id),
    ])
      .then(([nextSummary, nextLow, nextVoids, nextCredit, products]) => {
        setError('')
        setSummary(nextSummary)
        setLow(nextLow)
        setVoids(nextVoids)
        setCredit(nextCredit)
        setReorder(products.filter((product) => product.active && product.reorderPoint > 0 && product.stockQty <= product.reorderPoint))
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load reports'))
  }, [client, store.id, range?.start, range?.end, store.timezone])

  const sales = summary?.sales ?? 0
  const orders = summary?.completedCount ?? 0
  const average = orders > 0 ? sales / orders : 0
  const paid = summary
    ? summary.payments.cash + summary.payments.card + summary.payments.upi + summary.payments.credit + summary.payments.other
    : 0
  const ranges: { id: typeof kind; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'week', label: 'This Week' },
    { id: 'month', label: 'This Month' },
    { id: 'custom', label: 'Custom' },
  ]
  const insights: { id: typeof insight; label: string }[] = [
    { id: 'overview', label: 'AI Insights' },
    { id: 'profit', label: 'Profit Intelligence' },
    { id: 'forecast', label: 'Sales Forecast' },
    { id: 'reorder', label: 'AI Reorder' },
    { id: 'customers', label: 'Customer Insights' },
  ]

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Reports</h1>
      </header>
      <div className="products-tabs" role="tablist">
        {(['sales', 'stock', 'voids', 'tax', 'credit'] as const).map((item) => (
          <button key={item} type="button" className={tab === item ? 'on' : ''} onClick={() => setTab(item)}>
            {item === 'sales' ? 'Sales' : item === 'stock' ? 'Inventory' : item === 'voids' ? 'Voids' : item === 'tax' ? 'Tax' : 'Credit'}
          </button>
        ))}
      </div>
      {error ? <p className="g-error products-error">{error}</p> : null}
      {tab === 'sales' ? (
        <div className="insight-row">
          {insights.map((item) => (
            <button key={item.id} type="button" className={insight === item.id ? 'insight-chip on' : 'insight-chip'} onClick={() => setInsight(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
      {tab === 'sales' || tab === 'voids' || tab === 'tax' ? (
        <>
          <div className="date-row">
            {ranges.map((item) => (
              <button key={item.id} type="button" className={kind === item.id ? 'date-chip on' : 'date-chip'} onClick={() => setKind(item.id)}>
                {kind === item.id ? '✓ ' : ''}{item.label}
              </button>
            ))}
          </div>
          {kind === 'custom' ? (
            <div className="date-custom">
              <label>From<input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label>
              <label>To<input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="products-body">
        {tab === 'sales' && insight === 'overview' ? (
          <>
            <div className="report-kpis">
              <article><strong>{money(sales, store.currencySymbol)}</strong><span>Total Revenue</span></article>
              <article><strong>{orders}</strong><span>Total Orders</span></article>
              <article><strong>{money(average, store.currencySymbol)}</strong><span>Avg Order Value</span></article>
              <article><strong>{money(summary?.tax ?? 0, store.currencySymbol)}</strong><span>Total Tax</span></article>
            </div>
            <h2>Daily Sales</h2>
            {orders === 0 ? (
              <div className="report-empty">
                <strong>No sales data</strong>
                <p>No completed orders in this period.</p>
              </div>
            ) : (
              <ul className="report-bars">
                {(summary?.days ?? []).filter((day) => day.total > 0).map((day) => (
                  <li key={day.key}>
                    <span>{day.label}</span>
                    <span className="bar"><i style={{ width: `${Math.max(8, (day.total / Math.max(...(summary?.days ?? []).map((row) => row.total), 1)) * 100)}%` }} /></span>
                    <strong>{money(day.total, store.currencySymbol)}</strong>
                  </li>
                ))}
              </ul>
            )}
            <h2>Payment Methods</h2>
            {paid === 0 ? (
              <div className="report-empty">
                <strong>No payment data</strong>
                <p>No completed orders in this period.</p>
              </div>
            ) : (
              <ul className="studio-list">
                <li><strong>Cash</strong><span>{money(summary?.payments.cash ?? 0, store.currencySymbol)}</span></li>
                <li><strong>Card</strong><span>{money(summary?.payments.card ?? 0, store.currencySymbol)}</span></li>
                <li><strong>UPI</strong><span>{money(summary?.payments.upi ?? 0, store.currencySymbol)}</span></li>
                <li><strong>Credit</strong><span>{money(summary?.payments.credit ?? 0, store.currencySymbol)}</span></li>
              </ul>
            )}
            <h2>Top Products</h2>
            {(summary?.topItems.length ?? 0) === 0 ? (
              <div className="report-empty">
                <strong>No product sales</strong>
                <p>No completed orders in this period.</p>
              </div>
            ) : (
              <ul className="studio-list">
                {summary?.topItems.map((item) => (
                  <li key={item.name}>
                    <strong>{item.name}</strong>
                    <span>{item.quantity} sold · {money(item.total, store.currencySymbol)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
        {tab === 'sales' && insight === 'profit' ? (
          <div className="report-kpis">
            <article><strong>{money(summary?.profit ?? 0, store.currencySymbol)}</strong><span>Profit</span></article>
            <article><strong>{money(summary?.cost ?? 0, store.currencySymbol)}</strong><span>Cost</span></article>
            <article><strong>{money(summary?.discount ?? 0, store.currencySymbol)}</strong><span>Discount</span></article>
            <article><strong>{money(sales, store.currencySymbol)}</strong><span>Revenue</span></article>
          </div>
        ) : null}
        {tab === 'sales' && insight === 'forecast' ? (
          <div className="report-empty">
            <strong>{orders === 0 ? 'No sales data' : money(average, store.currencySymbol)}</strong>
            <p>{orders === 0 ? 'No completed orders in this period.' : 'Average sale in this period. Use a longer date range for a steadier read.'}</p>
          </div>
        ) : null}
        {tab === 'sales' && insight === 'reorder' ? (
          <ul className="studio-list">
            {reorder.length === 0 ? <li><span>Nothing to reorder.</span></li> : null}
            {reorder.map((product) => (
              <li key={product.id}>
                <div>
                  <strong>{product.name}</strong>
                  <span>On hand {product.stockQty}. Buy {suggestReorder(product, 0)} {product.unit}.</span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {tab === 'sales' && insight === 'customers' ? (
          <ul className="studio-list">
            {credit.length === 0 ? <li><span>No customer credit balances.</span></li> : null}
            {credit.map((row) => (
              <li key={row.id}><strong>{row.name}</strong><span>{money(row.credit_balance, store.currencySymbol)}</span></li>
            ))}
          </ul>
        ) : null}
        {tab === 'stock' ? (
          <ul className="studio-list">
            {low.length === 0 ? <li><span>Stock is above the reorder points.</span></li> : null}
            {low.map((row) => (
              <li key={row.id}><strong>{row.name}</strong><span>{row.stock_qty} {row.unit}</span></li>
            ))}
          </ul>
        ) : null}
        {tab === 'voids' ? (
          voids.length === 0 ? (
            <div className="report-empty">
              <strong>No voids in this period</strong>
              <p>Refunds and voids will show here.</p>
            </div>
          ) : (
            <ul className="studio-list">
              {voids.map((row) => (
                <li key={row.id}><strong>{row.product_name}</strong><span>{row.type} · {row.quantity}</span></li>
              ))}
            </ul>
          )
        ) : null}
        {tab === 'tax' ? (
          <div className="report-kpis">
            <article><strong>{money(summary?.tax ?? 0, store.currencySymbol)}</strong><span>Tax collected</span></article>
            <article><strong>{Math.round(store.taxRate * 10000) / 100}%</strong><span>Store tax rate</span></article>
          </div>
        ) : null}
        {tab === 'credit' ? (
          <ul className="studio-list">
            {credit.length === 0 ? <li><span>No credit balances.</span></li> : null}
            {credit.map((row) => (
              <li key={row.id}><strong>{row.name}</strong><span>{money(row.credit_balance, store.currencySymbol)}</span></li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}

function SettingsPane({
  client,
  store,
  logoFallback,
  cashier,
  category,
  onChanged,
  onSignOut,
}: {
  client: SupabaseClient
  store: GroceryStore
  logoFallback: string
  cashier: string
  category: ShopCategory
  onChanged: () => void
  onSignOut: () => void
}) {
  const [name, setName] = useState(store.name)
  const [address, setAddress] = useState(store.address)
  const [phone, setPhone] = useState(store.phone)
  const [currency, setCurrency] = useState(store.currencySymbol)
  const [tax, setTax] = useState(String(Math.round(store.taxRate * 10000) / 100))
  const [promos, setPromos] = useState<DeskPromotion[]>([])
  const [shift, setShift] = useState<DeskShift | null>(null)
  const [promoName, setPromoName] = useState('')
  const [promoValue, setPromoValue] = useState('10')
  const [opening, setOpening] = useState('0')
  const [counted, setCounted] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [syncedAt, setSyncedAt] = useState(() => new Date().toISOString())
  const [tagline, setTagline] = useState(() => localStorage.getItem(`mentura-tagline-${store.id}`) ?? '')
  const [bill, setBill] = useState<BillLayout>(() => loadBill(store.id))
  const [logoUrl, setLogoUrl] = useState(() => loadStoreLogo(store.id))
  const [billOpen, setBillOpen] = useState(false)
  const [editing, setEditing] = useState<null | 'name' | 'tagline' | 'address' | 'phone' | 'currency' | 'tax' | 'footer' | 'upi' | 'low' | 'variance' | 'pin' | 'printerName' | 'aiKey' | 'staff'>(null)
  const [draft, setDraft] = useState('')
  const [staffRole, setStaffRole] = useState<'Admin' | 'Staff'>('Staff')
  const [till, setTill] = useState<TillSettings>(() => loadTillSettings(store.id))
  const [printer, setPrinter] = useState<PrinterSettings>(() => loadPrinterSettings(store.id))
  const [shop, setShop] = useState<ShopSettings>(() => loadShopSettings(store.id))
  const [staff, setStaff] = useState<StaffMember[]>(() => loadStaff(store.id))
  const [dbSize, setDbSize] = useState(() => formatBytes(localDatabaseBytes()))
  const [testingPrint, setTestingPrint] = useState(false)
  const flags = shopFlags(category)

  useEffect(() => {
    if (!testingPrint) return
    document.documentElement.dataset.paper = printer.paper
    let cancel = false
    const timer = window.setTimeout(() => {
      void printBill().finally(() => {
        if (!cancel) setTestingPrint(false)
      })
    }, 200)
    return () => {
      cancel = true
      window.clearTimeout(timer)
    }
  }, [testingPrint, printer.paper])

  function updatePrinter(next: PrinterSettings) {
    setPrinter(next)
    savePrinterSettings(store.id, next)
    setSaved('Printer settings saved')
  }

  function updateShop(next: ShopSettings) {
    setShop(next)
    saveShopSettings(store.id, next)
    setSaved('Settings saved')
  }

  useEffect(() => {
    Promise.all([loadDeskPromotions(client, store.id), loadOpenShift(client, store.id)])
      .then(([nextPromos, nextShift]) => {
        setPromos(nextPromos)
        setShift(nextShift)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load settings'))
  }, [client, store.id])

  const code = menturaCode(store.id)
  const previewStore = { ...store, name, address, phone, currencySymbol: currency, taxRate: (Number(tax) || 0) / 100 }

  function updateBill(next: BillLayout) {
    setBill(next)
    saveBill(store.id, next)
    setSaved('Bill structure saved')
  }

  function openField(field: NonNullable<typeof editing>) {
    const values: Record<string, string> = {
      name,
      tagline,
      address,
      phone,
      currency,
      tax,
      footer: bill.footer,
      upi: till.upiId,
      low: String(till.lowStockThreshold),
      variance: String(till.cashVariance),
      pin: shop.supervisorPin,
      printerName: printer.printerName,
      aiKey: shop.aiKey,
      staff: '',
    }
    setDraft(values[field] ?? '')
    if (field === 'staff') setStaffRole('Staff')
    setEditing(field)
    setError('')
    setSaved('')
  }

  function saveField() {
    if (!editing) return
    if (editing === 'footer') {
      updateBill({ ...bill, footer: draft.trim() })
      setEditing(null)
      return
    }
    if (editing === 'upi') {
      const next = { ...till, upiId: draft.trim() }
      setTill(next)
      saveTillSettings(store.id, next)
      setEditing(null)
      setSaved(category === 'icecream' ? 'Transfer ID saved' : 'UPI ID saved')
      return
    }
    if (editing === 'low' || editing === 'variance') {
      const next = editing === 'low'
        ? { ...till, lowStockThreshold: Number(draft) || 0 }
        : { ...till, cashVariance: Number(draft) || 0 }
      setTill(next)
      saveTillSettings(store.id, next)
      setEditing(null)
      setSaved(editing === 'low' ? 'Low stock threshold saved' : 'Cash variance saved')
      return
    }
    if (editing === 'pin') {
      if (draft && !/^\d{4}$/.test(draft)) {
        setError('Supervisor PIN must be 4 digits')
        return
      }
      updateShop({ ...shop, supervisorPin: draft })
      setEditing(null)
      return
    }
    if (editing === 'aiKey') {
      updateShop({ ...shop, aiKey: draft.trim() })
      setEditing(null)
      return
    }
    if (editing === 'staff') {
      const memberName = draft.trim()
      if (!memberName) return
      const next = [...staff, { id: crypto.randomUUID(), name: memberName, role: staffRole, note: staffRole === 'Admin' ? 'POS, products, settings' : 'POS, orders, customers' }]
      setStaff(next)
      saveStaff(store.id, next)
      setEditing(null)
      setSaved('Staff member added')
      return
    }
    if (editing === 'tagline') {
      localStorage.setItem(`mentura-tagline-${store.id}`, draft.trim())
      saveShopDocument(store.id, 'tagline', draft.trim())
      setTagline(draft.trim())
      setEditing(null)
      setSaved('Tagline saved on this till')
      return
    }
    const next = {
      name: editing === 'name' ? draft : name,
      address: editing === 'address' ? draft : address,
      phone: editing === 'phone' ? draft : phone,
      currency: editing === 'currency' ? draft : currency,
      taxPercent: Number(editing === 'tax' ? draft : tax) || 0,
    }
    saveStoreProfile(client, store, next)
      .then(() => {
        setName(next.name)
        setAddress(next.address)
        setPhone(next.phone)
        setCurrency(next.currency)
        setTax(String(next.taxPercent))
        setEditing(null)
        setSaved('Shop details saved')
        onChanged()
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the shop'))
  }

  if (billOpen) {
    const style = BILL_STYLES.find((item) => item.id === bill.style)
    return (
      <section className="products-screen">
        <header className="products-title">
          <button type="button" className="bill-back" onClick={() => setBillOpen(false)}>Back</button>
          <h1>Bill structure</h1>
        </header>
        <div className="products-body settings-page">
          {error ? <p className="g-error">{error}</p> : null}
          {saved ? <p className="g-ok">{saved}</p> : null}
          <p>Choose how the customer bill looks. The till uses this on the next sale and when you print.</p>
          <p className="settings-kicker">Store logo</p>
          <div className="bill-logo-pick">
            <img src={logoUrl || logoFallback} alt="Store logo" />
            <label className="bill-field">
              Upload logo
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  readLogoFile(file)
                    .then((dataUrl) => {
                      saveStoreLogo(store.id, dataUrl)
                      setLogoUrl(dataUrl)
                      setSaved('Store logo saved')
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the logo'))
                }}
              />
            </label>
            {logoUrl ? (
              <button
                type="button"
                className="settings-outline"
                onClick={() => {
                  saveStoreLogo(store.id, '')
                  setLogoUrl('')
                  setSaved('Store logo removed')
                }}
              >
                Remove logo
              </button>
            ) : null}
          </div>
          <p className="settings-kicker">Style</p>
          <div className="bill-styles">
            {BILL_STYLES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={bill.style === item.id ? 'on' : ''}
                onClick={() => updateBill({ ...bill, style: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p>{style?.detail}</p>
          <p className="settings-kicker">Section order</p>
          <ul className="bill-order">
            {bill.sections.map((id, index) => {
              const label = BILL_SECTIONS.find((item) => item.id === id)?.label ?? id
              return (
                <li key={id}>
                  <strong>{label}</strong>
                  <div>
                    <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => updateBill({ ...bill, sections: moveSection(bill.sections, id, -1) })}>↑</button>
                    <button type="button" aria-label={`Move ${label} down`} disabled={index === bill.sections.length - 1} onClick={() => updateBill({ ...bill, sections: moveSection(bill.sections, id, 1) })}>↓</button>
                  </div>
                </li>
              )
            })}
            <li><strong>Mentura branding</strong><span>Always last</span></li>
          </ul>
          <button type="button" className="settings-outline" onClick={() => updateBill({ ...bill, sections: defaultBillLayout().sections })}>
            Reset section order
          </button>
          <p className="settings-kicker">Details</p>
          <label className="bill-field">
            Footer
            <textarea rows={2} value={bill.footer} onChange={(event) => updateBill({ ...bill, footer: event.target.value })} />
          </label>
          <label className="bill-check">
            <input type="checkbox" checked={bill.showQr} onChange={(event) => updateBill({ ...bill, showQr: event.target.checked })} />
            Show QR code on the bill
          </label>
          {bill.showQr ? (
            <label className="bill-field">
              QR link
              <input value={bill.qrLink} placeholder="https://" onChange={(event) => updateBill({ ...bill, qrLink: event.target.value })} />
            </label>
          ) : null}
          <p className="settings-kicker">Preview</p>
          <CustomerBill layout={bill} copy={sampleBill(previewStore, tagline, logoUrl || logoFallback, cashier, Boolean(logoUrl))} />
        </div>
      </section>
    )
  }

  return (
    <section className="products-screen">
      <header className="products-title">
        <h1>Settings</h1>
      </header>
      <div className="products-body settings-page">
        {error ? <p className="g-error">{error}</p> : null}
        {saved ? <p className="g-ok">{saved}</p> : null}
        <p className="settings-kicker">Account & billing</p>
        <div className="settings-row">
          <div>
            <strong>Mentura ID</strong>
            <span>{code}</span>
          </div>
          <button type="button" aria-label="Copy Mentura ID" onClick={() => {
            navigator.clipboard?.writeText(code).then(() => setSaved('Mentura ID copied')).catch(() => setSaved(code))
          }}>Copy</button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Current plan</strong>
            <span>Free</span>
          </div>
        </div>
        <div className="settings-row">
          <div>
            <strong>Devices</strong>
            <span>1 / 1 active</span>
          </div>
        </div>
        <p className="settings-sync">Last synced: {formatWhen(syncedAt, store.timezone)}</p>
        <button
          type="button"
          className="settings-outline"
          onClick={() => {
            setSyncedAt(new Date().toISOString())
            setSaved('License checked')
            onChanged()
          }}
        >
          Refresh license
        </button>
        <a className="products-add settings-plan" href="https://menturapos.com" target="_blank" rel="noreferrer">
          Manage plan at menturapos.com
        </a>
        <div className="settings-row">
          <div>
            <strong>Link another device</strong>
            <span>Requires a multi-device plan</span>
          </div>
        </div>
        <p className="settings-kicker">Store</p>
        <div className="settings-row">
          <div>
            <strong>Manage stores</strong>
            <span>{name || store.name} — add branches or switch</span>
          </div>
        </div>
        <button type="button" className="settings-row" onClick={() => openField('name')}>
          <div><strong>Store name</strong><span>{name || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('tagline')}>
          <div><strong>Store tagline</strong><span>{tagline || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('address')}>
          <div><strong>Store address</strong><span>{address || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('phone')}>
          <div><strong>Store phone</strong><span>{phone || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('currency')}>
          <div><strong>Currency symbol</strong><span>{currency || store.currencySymbol}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('upi')}>
          <div><strong>{category === 'icecream' ? 'Transfer ID' : 'Store UPI ID'}</strong><span>{till.upiId || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('footer')}>
          <div><strong>Receipt footer</strong><span>{bill.footer || 'Not set'}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => updateShop({ ...shop, darkMode: !shop.darkMode })}>
          <div>
            <strong>Dark mode</strong>
            <span>{shop.darkMode ? 'Dark theme enabled' : 'Light theme enabled'}</span>
          </div>
          <span className="pencil">{shop.darkMode ? 'On' : 'Off'}</span>
        </button>
        <p className="settings-kicker">Bill structure</p>
        <button type="button" className="settings-row" onClick={() => setBillOpen(true)}>
          <div>
            <strong>Bill style & sections</strong>
            <span>{BILL_STYLES.find((item) => item.id === bill.style)?.label} · reorder sections · preview</span>
          </div>
          <span className="pencil" aria-hidden="true">›</span>
        </button>
        <p className="settings-kicker">Receipt printer</p>
        <button type="button" className="settings-row" onClick={() => updatePrinter({ ...printer, enabled: !printer.enabled })}>
          <div>
            <strong>Enable receipt printer</strong>
            <span>{printer.enabled ? 'Bills can print from this till' : 'Printing is off'}</span>
          </div>
          <span className="pencil">{printer.enabled ? 'On' : 'Off'}</span>
        </button>
        {printer.enabled ? (
          <>
            <div className="bill-field">
              Connection type
              <span className="printer-choices cols-3">
                <button type="button" className={printer.connection === 'usb' ? 'on' : ''} onClick={() => updatePrinter({ ...printer, connection: 'usb' })}>USB</button>
                <button type="button" className={printer.connection === 'network' ? 'on' : ''} onClick={() => updatePrinter({ ...printer, connection: 'network' })}>Network</button>
                <button type="button" className={printer.connection === 'device' ? 'on' : ''} onClick={() => updatePrinter({ ...printer, connection: 'device' })}>This device</button>
              </span>
            </div>
            {printer.connection === 'usb' ? (
              <button type="button" className="settings-row" onClick={() => { setError(''); setSaved(''); setEditing('printerName') }}>
                <div>
                  <strong>{printer.printerName || 'No printer selected'}</strong>
                  <span>{printer.paper} mm thermal receipt</span>
                </div>
                <span className="pencil" aria-hidden="true">✎</span>
              </button>
            ) : null}
            <div className="bill-field">
              Paper width
              <span className="printer-choices">
                <button type="button" className={printer.paper === '58' ? 'on' : ''} onClick={() => updatePrinter({ ...printer, paper: '58' })}>58 mm</button>
                <button type="button" className={printer.paper === '80' ? 'on' : ''} onClick={() => updatePrinter({ ...printer, paper: '80' })}>80 mm</button>
              </span>
            </div>
            <label className="bill-field">
              Extra space before cut
              <input
                className="cut-range"
                type="range"
                min={0}
                max={8}
                value={printer.cutFeed}
                onChange={(event) => updatePrinter({ ...printer, cutFeed: Number(event.target.value) || 0 })}
              />
              <span className="printer-note">{printer.cutFeed === 0 ? 'Default. Each step adds one blank line before the cut.' : `${printer.cutFeed} blank line${printer.cutFeed === 1 ? '' : 's'} before the cut.`}</span>
            </label>
            {printer.connection === 'network' ? (
              <>
                <label className="bill-field">
                  Printer IP address
                  <input
                    value={printer.printerIp}
                    placeholder="192.168.1.50"
                    inputMode="decimal"
                    onChange={(event) => updatePrinter({ ...printer, printerIp: event.target.value.trim() })}
                  />
                </label>
                <label className="bill-field">
                  Printer port
                  <input
                    inputMode="numeric"
                    value={printer.printerPort ? String(printer.printerPort) : ''}
                    onChange={(event) => {
                      const port = Number(event.target.value.replace(/\D/g, '').slice(0, 5))
                      updatePrinter({ ...printer, printerPort: port > 65535 ? 65535 : port })
                    }}
                    onBlur={() => {
                      if (printer.printerPort >= 1) return
                      updatePrinter({ ...printer, printerPort: 9100 })
                    }}
                  />
                </label>
              </>
            ) : null}
            <p className="printer-note">
              {printer.connection === 'network'
                ? `Network printer${printer.printerIp ? ` ${printer.printerIp}:${printer.printerPort || 9100}` : ''}. This phone still sends the bill through its print dialog.`
                : printer.connection === 'usb'
                  ? 'Choose a printer that is plugged into this computer.'
                  : 'Uses this phone’s print dialog, including AirPrint and printers already saved on the device.'}
            </p>
            <button type="button" className="settings-row" onClick={() => updatePrinter({ ...printer, autoPrint: !printer.autoPrint })}>
              <div>
                <strong>Print after payment</strong>
                <span>{printer.autoPrint ? 'Opens the print dialog after each sale' : 'Print only from the Print receipt button'}</span>
              </div>
              <span className="pencil">{printer.autoPrint ? 'On' : 'Off'}</span>
            </button>
            <button type="button" className="settings-outline" onClick={() => setTestingPrint(true)} disabled={testingPrint}>
              {testingPrint ? 'Printing…' : 'Test print'}
            </button>
          </>
        ) : null}
        <p className="settings-kicker">POS behavior</p>
        <button type="button" className="settings-row" onClick={() => openField('tax')}>
          <div><strong>Tax rate</strong><span>{tax || '0'}%</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <button type="button" className="settings-row" onClick={() => openField('low')}>
          <div><strong>Low stock threshold</strong><span>{till.lowStockThreshold} units</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        {flags.tables ? (
          <>
            <label className="bill-field">
              Service charge %
              <input
                inputMode="decimal"
                value={String(till.servicePercent)}
                onChange={(event) => {
                  const next = { ...till, servicePercent: Number(event.target.value) || 0 }
                  setTill(next)
                  saveTillSettings(store.id, next)
                }}
              />
            </label>
            <label className="bill-field">
              Cover charge
              <input
                inputMode="decimal"
                value={String(till.coverCharge)}
                onChange={(event) => {
                  const next = { ...till, coverCharge: Number(event.target.value) || 0 }
                  setTill(next)
                  saveTillSettings(store.id, next)
                }}
              />
            </label>
          </>
        ) : null}
        {flags.loyalty ? (
          <>
            <button type="button" className="settings-row" onClick={() => {
              const next = { ...till, loyaltyEnabled: !till.loyaltyEnabled }
              setTill(next)
              saveTillSettings(store.id, next)
            }}>
              <div>
                <strong>Enable dress points</strong>
                <span>{till.loyaltyEnabled ? 'Customers earn points on this till' : 'Dress points are off'}</span>
              </div>
              <span className="pencil">{till.loyaltyEnabled ? 'On' : 'Off'}</span>
            </button>
            <label className="bill-field">
              Spend per 1 point
              <input
                inputMode="decimal"
                value={String(till.spendPerPoint)}
                onChange={(event) => {
                  const next = { ...till, spendPerPoint: Number(event.target.value) || 0 }
                  setTill(next)
                  saveTillSettings(store.id, next)
                }}
              />
            </label>
            <label className="bill-field">
              Point value
              <input
                inputMode="decimal"
                value={String(till.pointValue)}
                onChange={(event) => {
                  const next = { ...till, pointValue: Number(event.target.value) || 0 }
                  setTill(next)
                  saveTillSettings(store.id, next)
                }}
              />
            </label>
          </>
        ) : null}
        <p className="settings-kicker">Shift</p>
        <button type="button" className="settings-row" onClick={() => openField('variance')}>
          <div><strong>Cash variance threshold</strong><span>{money(till.cashVariance, currency || store.currencySymbol)}</span></div>
          <span className="pencil" aria-hidden="true">✎</span>
        </button>
        <h2>Shift</h2>
      {shift ? (
        <form
          className="desk-form"
          onSubmit={(event) => {
            event.preventDefault()
            closeDeskShift(client, store.id, shift, Number(counted) || 0)
              .then((variance) => {
                setShift(null)
                const over = till.cashVariance > 0 && Math.abs(variance) > till.cashVariance
                setSaved(over ? `Shift closed. Variance ${money(variance, store.currencySymbol)} is above ${money(till.cashVariance, store.currencySymbol)}` : `Shift closed. Variance ${money(variance, store.currencySymbol)}`)
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not close the shift'))
          }}
        >
          <p>Opened with {money(shift.opening, store.currencySymbol)}</p>
          <label>Counted cash<input inputMode="decimal" value={counted} onChange={(event) => setCounted(event.target.value)} /></label>
          <button type="submit" className="g-pay">Close shift</button>
        </form>
      ) : (
        <form
          className="desk-inline"
          onSubmit={(event) => {
            event.preventDefault()
            openDeskShift(client, store.id, Number(opening) || 0)
              .then(() => loadOpenShift(client, store.id))
              .then((next) => {
                setShift(next)
                setSaved('Shift opened')
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not open the shift'))
          }}
        >
          <input inputMode="decimal" value={opening} onChange={(event) => setOpening(event.target.value)} />
          <button type="submit" className="g-pay slim">Open shift</button>
        </form>
      )}
      <h2>Promotions</h2>
      <form
        className="promo-form"
        onSubmit={(event) => {
          event.preventDefault()
          saveDeskPromotion(client, store.id, { name: promoName, type: 'percent', value: Number(promoValue) || 0, code: '' })
            .then(() => {
              setPromoName('')
              return loadDeskPromotions(client, store.id)
            })
            .then(setPromos)
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not add the promotion'))
        }}
      >
        <input value={promoName} required placeholder="Promotion name" onChange={(event) => setPromoName(event.target.value)} />
        <input inputMode="decimal" value={promoValue} onChange={(event) => setPromoValue(event.target.value)} />
        <button type="submit" className="g-pay slim">Add % off</button>
      </form>
      <ul className="desk-list">
        {promos.map((promo) => (
          <li key={promo.id}><strong>{promo.name}</strong><span>{promo.value}% · {promo.active ? 'Active' : 'Off'}</span></li>
        ))}
      </ul>
      <p className="settings-kicker">Cloud</p>
      <button
        type="button"
        className="settings-row"
        onClick={() => {
          const next = { ...shop, cloudSync: !shop.cloudSync }
          if (next.cloudSync) {
            writeLocalCloudBackup()
            next.cloudBackupAt = new Date().toISOString()
          }
          updateShop(next)
        }}
      >
        <div>
          <strong>Cloud sync</strong>
          <span>{shop.cloudSync ? `Backup saved on this device${shop.cloudBackupAt ? ` · ${formatWhen(shop.cloudBackupAt, store.timezone)}` : ''}` : 'Back up sales on this device'}</span>
        </div>
        <span className="pencil">{shop.cloudSync ? 'On' : 'Off'}</span>
      </button>
      <p className="settings-kicker">AI Assistant</p>
      <button type="button" className="settings-row" onClick={() => openField('aiKey')}>
        <div>
          <strong>DeepSeek API key</strong>
          <span>{shop.aiKey ? 'Saved on this till' : 'Not set'}</span>
        </div>
        <span className="pencil" aria-hidden="true">✎</span>
      </button>
      <p className="settings-kicker">Barcode scanner</p>
      <div className="bill-field">
        Scanner mode
        <span className="printer-choices">
          <button type="button" className={shop.scannerMode === 'camera' ? 'on' : ''} onClick={() => updateShop({ ...shop, scannerMode: 'camera' })}>Camera</button>
          <button type="button" className={shop.scannerMode === 'wedge' ? 'on' : ''} onClick={() => updateShop({ ...shop, scannerMode: 'wedge' })}>Keyboard wedge</button>
        </span>
      </div>
      <button type="button" className="settings-row" onClick={() => updateShop({ ...shop, beepOnScan: !shop.beepOnScan })}>
        <div>
          <strong>Beep on scan</strong>
          <span>Play a sound when a barcode is read</span>
        </div>
        <span className="pencil">{shop.beepOnScan ? 'On' : 'Off'}</span>
      </button>
      <p className="settings-kicker">Security</p>
      <ul className="desk-list">
        {staff.map((member) => (
          <li key={member.id}><strong>{member.name}</strong><span>{member.role} · {member.note}</span></li>
        ))}
      </ul>
      <button type="button" className="settings-row" onClick={() => openField('staff')}>
        <div><strong>Add staff member</strong><span>Name and role for this till</span></div>
        <span className="pencil" aria-hidden="true">›</span>
      </button>
      <button type="button" className="settings-row" onClick={onSignOut}>
        <div><strong>Sign out</strong><span>Signed in as {cashier}</span></div>
        <span className="pencil" aria-hidden="true">›</span>
      </button>
      <button type="button" className="settings-row" onClick={() => openField('pin')}>
        <div><strong>Supervisor PIN</strong><span>{shop.supervisorPin ? 'Set — tap to change' : 'Not set'}</span></div>
        <span className="pencil" aria-hidden="true">✎</span>
      </button>
      <p className="settings-kicker">About</p>
      <div className="settings-row">
        <div><strong>App version</strong><span>{APP_VERSION}</span></div>
      </div>
      <div className="settings-row">
        <div><strong>Database size</strong><span>{dbSize}</span></div>
        <button type="button" aria-label="Refresh database size" onClick={() => setDbSize(formatBytes(localDatabaseBytes()))}>Refresh</button>
      </div>
      <button
        type="button"
        className="products-add settings-plan"
        onClick={() => {
          const raw = localStorage.getItem('mentura-local-pos') ?? '{}'
          const blob = new Blob([raw], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = 'mentura-backup.json'
          link.click()
          URL.revokeObjectURL(url)
          setSaved('Backup downloaded')
          setDbSize(formatBytes(localDatabaseBytes()))
        }}
      >
        Export database backup
      </button>
      </div>
      {editing === 'printerName' ? (
        <PrinterPicker
          printer={printer}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            updatePrinter(next)
            setEditing(null)
          }}
        />
      ) : null}
      {editing && editing !== 'printerName' ? (
        <div className="g-sheet-wrap" role="presentation" onClick={() => setEditing(null)}>
          <form
            className="g-sheet"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault()
              saveField()
            }}
          >
            <header className="g-sheet-head">
              <h2>{editing === 'name' ? 'Store name' : editing === 'tagline' ? 'Store tagline' : editing === 'address' ? 'Store address' : editing === 'phone' ? 'Store phone' : editing === 'currency' ? 'Currency symbol' : editing === 'footer' ? 'Receipt footer' : editing === 'upi' ? (category === 'icecream' ? 'Transfer ID' : 'Store UPI ID') : editing === 'low' ? 'Low stock threshold' : editing === 'variance' ? 'Cash variance threshold' : editing === 'pin' ? 'Supervisor PIN' : editing === 'aiKey' ? 'DeepSeek API key' : editing === 'staff' ? 'Add staff member' : 'Tax rate'}</h2>
              <button type="button" className="grocery-close" onClick={() => setEditing(null)}>Close</button>
            </header>
            {editing === 'staff' ? (
              <div className="printer-choices">
                <button type="button" className={staffRole === 'Admin' ? 'on' : ''} onClick={() => setStaffRole('Admin')}>Admin</button>
                <button type="button" className={staffRole === 'Staff' ? 'on' : ''} onClick={() => setStaffRole('Staff')}>Staff</button>
              </div>
            ) : null}
            <label className="desk-field">
              {editing === 'staff' ? 'Name' : editing === 'pin' ? '4-digit PIN' : 'Value'}
              <input
                value={draft}
                inputMode={editing === 'pin' || editing === 'low' || editing === 'variance' || editing === 'tax' ? 'decimal' : 'text'}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <button type="submit" className="g-pay">Save</button>
          </form>
        </div>
      ) : null}
      {testingPrint
        ? createPortal(
            <div className="g-done sale-print-host print-sample">
              <article className="customer-bill">
                <header className="bill-shop">
                  <strong>{name || store.name}</strong>
                  <span>Printer test</span>
                </header>
                <p>{printer.paper} mm receipt</p>
                <p>{printer.connection === 'network' ? `${printer.printerIp || 'No IP'}:${printer.printerPort || 9100}` : printer.connection === 'usb' ? (printer.printerName || 'USB printer') : 'This device'}</p>
                <p className="bill-footer">If this prints, the receipt printer is ready.</p>
              </article>
            </div>,
            document.body,
          )
        : null}
    </section>
  )
}

function menturaCode(storeId: string): string {
  const raw = storeId.replace(/-/g, '').toUpperCase()
  return `MNT-${raw.slice(0, 4)}-${raw.slice(4, 8)}`
}
