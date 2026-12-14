import { getClient } from './client'
import type { ShopCategory } from './grocery'

const DOC_LOCAL: Record<string, (storeId: string) => string> = {
  till: (storeId) => `mentura-till-${storeId}`,
  printer: (storeId) => `mentura-printer-${storeId}`,
  settings: (storeId) => `mentura-shop-settings-${storeId}`,
  staff: (storeId) => `mentura-staff-${storeId}`,
  modifiers: (storeId) => `mentura-modifiers-${storeId}`,
  tables: (storeId) => `mentura-tables-${storeId}`,
  recipes: (storeId) => `mentura-recipes-${storeId}`,
  prescriptions: (storeId) => `mentura-rx-${storeId}`,
  tickets: (storeId) => `mentura-kot-${storeId}`,
  points: (storeId) => `mentura-points-${storeId}`,
  tagline: (storeId) => `mentura-tagline-${storeId}`,
  bill: (storeId) => `mentura-bill-${storeId}`,
  logo: (storeId) => `mentura-logo-${storeId}`,
}

const TEXT_DOCS = new Set(['tagline', 'logo'])

function heldDoc(category: ShopCategory) {
  return `held:${category}`
}

function heldLocal(category: ShopCategory) {
  return `mentura-held-bills-${category}`
}

export function saveShopDocument(storeId: string, docKey: string, value: unknown) {
  if (!storeId) return
  void getClient()
    .from('shop_documents')
    .upsert(
      { store_id: storeId, doc_key: docKey, body: { value }, updated_at: new Date().toISOString() },
      { onConflict: 'store_id,doc_key' },
    )
}

export function saveHeldBills(storeId: string, category: ShopCategory, bills: unknown) {
  saveShopDocument(storeId, heldDoc(category), bills)
}

export function saveCloudPhoto(productId: string, image: string) {
  if (!productId) return
  void getClient()
    .from('product_photos')
    .upsert({ product_id: productId, image, updated_at: new Date().toISOString() }, { onConflict: 'product_id' })
}

function writeLocal(key: string, docKey: string, value: unknown) {
  if (TEXT_DOCS.has(docKey)) {
    const text = typeof value === 'string' ? value : ''
    if (text) localStorage.setItem(key, text)
    else localStorage.removeItem(key)
    return
  }
  localStorage.setItem(key, JSON.stringify(value ?? null))
}

function readLocal(docKey: string, raw: string): unknown {
  if (TEXT_DOCS.has(docKey)) return raw
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw
  }
}

export async function hydrateShopCloud(storeId: string, category: ShopCategory): Promise<void> {
  const client = getClient()
  const { data, error } = await client.from('shop_documents').select('doc_key, body').eq('store_id', storeId)
  if (error) return
  const remote = new Map((data ?? []).map((row) => [String(row.doc_key), (row.body as { value?: unknown } | null)?.value]))

  const keys: [string, string][] = Object.entries(DOC_LOCAL).map(([docKey, local]) => [docKey, local(storeId)])
  keys.push([heldDoc(category), heldLocal(category)])

  for (const [docKey, localKey] of keys) {
    const saved = localStorage.getItem(localKey)
    if (remote.has(docKey)) {
      writeLocal(localKey, docKey, remote.get(docKey))
    } else if (saved != null) {
      saveShopDocument(storeId, docKey, readLocal(docKey, saved))
    }
  }

  const photos = await client.from('product_photos').select('product_id, image')
  if (photos.error) return
  const seen = new Set<string>()
  for (const row of photos.data ?? []) {
    const id = String(row.product_id ?? '')
    if (!id) continue
    seen.add(id)
    localStorage.setItem(`mentura-product-photo-${id}`, String(row.image ?? ''))
  }
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index)
    if (!key?.startsWith('mentura-product-photo-')) continue
    const id = key.slice('mentura-product-photo-'.length)
    if (!id || seen.has(id)) continue
    const image = localStorage.getItem(key)
    if (image != null) saveCloudPhoto(id, image)
  }
}
