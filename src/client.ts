import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { readConfig } from './config'

type Row = Record<string, unknown>
type Tables = Record<string, Row[]>

const STORAGE_KEY = 'mentura-local-pos'
const LOCAL_USER = 'local-till'

type Filter =
  | { kind: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like'; column: string; value: unknown }
  | { kind: 'in'; column: string; value: unknown[] }
  | { kind: 'notnull'; column: string }

function readTables(): Tables {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Tables
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeTables(tables: Tables) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tables))
}

function same(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (left == null || right == null) return left == null && right == null
  return String(left) === String(right)
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function compare(left: unknown, right: unknown): number {
  const leftNumber = asNumber(left)
  const rightNumber = asNumber(right)
  if (leftNumber != null && rightNumber != null) return leftNumber - rightNumber
  return String(left ?? '').localeCompare(String(right ?? ''))
}

function like(value: unknown, pattern: string): boolean {
  const source = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')
  return new RegExp(`^${source}$`).test(String(value ?? ''))
}

function matches(row: Row, filter: Filter): boolean {
  const value = row[filter.column]
  if (filter.kind === 'eq') return same(value, filter.value)
  if (filter.kind === 'neq') return !same(value, filter.value)
  if (filter.kind === 'in') return filter.value.some((item) => same(value, item))
  if (filter.kind === 'like') return like(value, String(filter.value ?? ''))
  if (filter.kind === 'notnull') return value != null
  if (filter.kind === 'gt') return compare(value, filter.value) > 0
  if (filter.kind === 'gte') return compare(value, filter.value) >= 0
  if (filter.kind === 'lte') return compare(value, filter.value) <= 0
  return compare(value, filter.value) < 0
}

class LocalQuery {
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private filters: Filter[] = []
  private sort: { column: string; ascending: boolean } | null = null
  private start = 0
  private end = Number.POSITIVE_INFINITY
  private payload: Row[] = []
  private shape: 'many' | 'single' | 'maybe' = 'many'

  constructor(private readonly table: string) {}

  select(): this {
    return this
  }

  insert(row: Row | Row[]): this {
    this.operation = 'insert'
    const rows = Array.isArray(row) ? row : [row]
    this.payload = rows.map((item) => ({
      id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...item,
    }))
    return this
  }

  update(patch: Row): this {
    this.operation = 'update'
    this.payload = [patch]
    return this
  }

  delete(): this {
    this.operation = 'delete'
    return this
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ kind: 'eq', column, value })
    return this
  }

  neq(column: string, value: unknown): this {
    this.filters.push({ kind: 'neq', column, value })
    return this
  }

  gt(column: string, value: unknown): this {
    this.filters.push({ kind: 'gt', column, value })
    return this
  }

  gte(column: string, value: unknown): this {
    this.filters.push({ kind: 'gte', column, value })
    return this
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ kind: 'lt', column, value })
    return this
  }

  lte(column: string, value: unknown): this {
    this.filters.push({ kind: 'lte', column, value })
    return this
  }

  not(column: string, operator: string, value: unknown): this {
    if (operator === 'is' && value == null) this.filters.push({ kind: 'notnull', column })
    else if (operator === 'eq') this.filters.push({ kind: 'neq', column, value })
    else if (operator === 'gt') this.filters.push({ kind: 'lte', column, value })
    else if (operator === 'gte') this.filters.push({ kind: 'lt', column, value })
    else if (operator === 'lt') this.filters.push({ kind: 'gte', column, value })
    else if (operator === 'lte') this.filters.push({ kind: 'gt', column, value })
    return this
  }

  like(column: string, value: string): this {
    this.filters.push({ kind: 'like', column, value })
    return this
  }

  in(column: string, value: unknown[]): this {
    this.filters.push({ kind: 'in', column, value })
    return this
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.sort = { column, ascending: options?.ascending !== false }
    return this
  }

  limit(count: number): this {
    this.end = this.start + count - 1
    return this
  }

  range(from: number, to: number): this {
    this.start = from
    this.end = to
    return this
  }

  maybeSingle(): this {
    this.shape = 'maybe'
    return this
  }

  single(): this {
    this.shape = 'single'
    return this
  }

  then<TResult1 = { data: unknown; error: { message: string } | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }

  private execute(): { data: unknown; error: { message: string } | null } {
    const tables = readTables()
    const rows = tables[this.table] ?? []
    if (this.operation === 'insert') {
      tables[this.table] = [...rows, ...this.payload]
      writeTables(tables)
      return this.pack(this.payload.map((row) => ({ ...row })))
    }
    const matched = rows.filter((row) => this.filters.every((filter) => matches(row, filter)))
    if (this.operation === 'update') {
      const patch = this.payload[0] ?? {}
      for (const row of rows) {
        if (this.filters.every((filter) => matches(row, filter))) Object.assign(row, patch)
      }
      tables[this.table] = rows
      writeTables(tables)
      return this.pack(matched.map((row) => ({ ...row, ...patch })))
    }
    if (this.operation === 'delete') {
      tables[this.table] = rows.filter((row) => !this.filters.every((filter) => matches(row, filter)))
      writeTables(tables)
      return { data: null, error: null }
    }
    const sorted = [...matched]
    if (this.sort) {
      const { column, ascending } = this.sort
      sorted.sort((left, right) => {
        const delta = compare(left[column], right[column])
        return ascending ? delta : -delta
      })
    }
    const sliceEnd = Number.isFinite(this.end) ? this.end + 1 : sorted.length
    return this.pack(sorted.slice(this.start, sliceEnd))
  }

  private pack(rows: Row[]): { data: unknown; error: { message: string } | null } {
    if (this.shape === 'many') return { data: rows, error: null }
    if (rows.length > 1) return { data: null, error: { message: 'More than one row' } }
    if (rows.length === 0) {
      return this.shape === 'maybe'
        ? { data: null, error: null }
        : { data: null, error: { message: 'No rows' } }
    }
    return { data: rows[0], error: null }
  }
}

const localClient = {
  from(table: string) {
    return new LocalQuery(table)
  },
  auth: {
    async getUser() {
      return { data: { user: { id: LOCAL_USER } }, error: null }
    },
    async getSession() {
      return { data: { session: null }, error: null }
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } }
    },
    async signOut() {
      return { error: null }
    },
  },
}

const CLOUD_URL = 'https://rtkckuwvbhecygzehbqx.supabase.co'
const SYNCED_KEY = 'mentura-local-pos-synced'

const CLOUD_TABLES: { table: string; columns: string[] }[] = [
  { table: 'stores', columns: ['id', 'owner_id', 'category', 'name', 'currency_symbol', 'tax_rate', 'timezone', 'address', 'phone', 'created_at', 'updated_at'] },
  { table: 'categories', columns: ['id', 'store_id', 'local_id', 'name', 'color', 'icon', 'created_at', 'updated_at'] },
  { table: 'products', columns: ['id', 'store_id', 'local_id', 'name', 'barcode', 'category_local_id', 'price', 'cost_price', 'stock_qty', 'reorder_point', 'reorder_qty', 'unit', 'is_active', 'created_at', 'updated_at'] },
  { table: 'customers', columns: ['id', 'store_id', 'local_id', 'name', 'phone', 'email', 'total_spent', 'credit_balance', 'credit_limit', 'is_active', 'created_at', 'updated_at'] },
  { table: 'suppliers', columns: ['id', 'store_id', 'local_id', 'name', 'contact_person', 'phone', 'email', 'address', 'payment_terms', 'lead_time_days', 'is_active', 'created_at', 'updated_at'] },
  { table: 'purchase_orders', columns: ['id', 'store_id', 'po_number', 'supplier_local_id', 'status', 'items', 'total_amount', 'expected_date', 'created_at', 'updated_at'] },
  { table: 'grn_records', columns: ['id', 'store_id', 'grn_number', 'supplier_local_id', 'po_id', 'items', 'total_cost', 'notes', 'received_at', 'created_at'] },
  { table: 'purchase_returns', columns: ['id', 'store_id', 'return_number', 'grn_id', 'supplier_local_id', 'items', 'total_amount', 'reason', 'created_at'] },
  { table: 'product_batches', columns: ['id', 'store_id', 'product_local_id', 'batch_number', 'qty', 'cost_price', 'expiry_date', 'status', 'received_at', 'created_at'] },
  { table: 'orders', columns: ['id', 'store_id', 'local_id', 'subtotal', 'discount_amount', 'total', 'tax_amount', 'payment_method', 'cash_amount', 'card_amount', 'upi_amount', 'status', 'refunded_amount', 'is_credit_sale', 'credit_customer_id', 'customer_local_id', 'order_type', 'table_label', 'service_charge', 'cover_charge', 'prescription_no', 'completed_at', 'created_at'] },
  { table: 'order_items', columns: ['id', 'order_id', 'product_id', 'product_name', 'quantity', 'unit_price', 'discount_amount', 'is_price_overridden', 'subtotal', 'created_at'] },
  { table: 'refunds', columns: ['id', 'store_id', 'order_local_id', 'refund_number', 'items', 'total_amount', 'reason', 'payment_method', 'created_at'] },
  { table: 'void_logs', columns: ['id', 'store_id', 'local_id', 'order_local_id', 'product_local_id', 'product_name', 'quantity', 'unit_price', 'reason', 'type', 'cashier_name', 'voided_at', 'created_at'] },
  { table: 'promotions', columns: ['id', 'store_id', 'name', 'type', 'conditions', 'reward', 'start_date', 'end_date', 'start_time', 'end_time', 'is_active', 'promo_code', 'usage_count', 'min_order_amount', 'product_ids', 'category_ids', 'created_at'] },
  { table: 'shifts', columns: ['id', 'store_id', 'cashier_name', 'opening_cash', 'expected_cash', 'actual_cash', 'variance', 'status', 'opened_at', 'closed_at', 'created_at'] },
  { table: 'cash_operations', columns: ['id', 'store_id', 'shift_id', 'type', 'amount', 'reason', 'created_at'] },
  { table: 'stock_movements', columns: ['id', 'store_id', 'local_id', 'product_local_id', 'type', 'quantity', 'note', 'created_at'] },
  { table: 'stock_takes', columns: ['id', 'store_id', 'stock_take_number', 'status', 'notes', 'created_at', 'completed_at'] },
  { table: 'stock_take_items', columns: ['id', 'stock_take_id', 'store_id', 'product_local_id', 'system_qty', 'expected_qty', 'counted_qty', 'created_at'] },
  { table: 'credit_payments', columns: ['id', 'store_id', 'local_id', 'customer_local_id', 'amount', 'payment_method', 'note', 'created_at'] },
]

const DATE_FIELDS = new Set([
  'created_at',
  'updated_at',
  'completed_at',
  'received_at',
  'voided_at',
  'opened_at',
  'closed_at',
  'start_date',
  'end_date',
  'expected_date',
  'expiry_date',
])

let cloud: SupabaseClient | null = null
let syncing: Promise<void> | null = null

export function getClient(): SupabaseClient {
  const config = readConfig()
  const url = config?.url.replace(/\/$/, '')
  if (!config || url !== CLOUD_URL) return localClient as unknown as SupabaseClient
  cloud ??= createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return cloud
}

function cloudRow(row: Row, columns: string[]): Row | null {
  if (typeof row.id !== 'string' || !row.id) return null
  const next: Row = {}
  for (const column of columns) {
    if (!(column in row)) continue
    const value = row[column]
    next[column] = value === '' && DATE_FIELDS.has(column) ? null : value
  }
  if (!next.id) return null
  return next
}

async function uploadLocalPos(client: SupabaseClient): Promise<void> {
  if (localStorage.getItem(SYNCED_KEY) === '1') return
  const tables = readTables()
  for (const { table, columns } of CLOUD_TABLES) {
    const rows = (tables[table] ?? []).map((row) => cloudRow(row, columns)).filter((row): row is Row => row != null)
    for (let index = 0; index < rows.length; index += 100) {
      const chunk = rows.slice(index, index + 100)
      const { error } = await client.from(table).upsert(chunk, { onConflict: 'id' })
      if (error) throw new Error(error.message)
    }
  }
  localStorage.setItem(SYNCED_KEY, '1')
}

export function syncLocalPos(client: SupabaseClient): Promise<void> {
  if (client === (localClient as unknown as SupabaseClient)) return Promise.resolve()
  syncing ??= uploadLocalPos(client).catch((error: unknown) => {
    syncing = null
    throw error
  })
  return syncing
}
