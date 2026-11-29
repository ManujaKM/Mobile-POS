import { SHOP_CATEGORIES, type ShopCategory } from './grocery'

export type ShopSession = {
  login: string
  name: string
  category: ShopCategory
}

type ShopAccount = ShopSession & { password: string }

const NAMED: Partial<Record<ShopCategory, ShopAccount>> = {
  grocery: { login: 'ruwan', name: 'Ruwan', password: 'grocery', category: 'grocery' },
}

const ACCOUNTS: ShopAccount[] = SHOP_CATEGORIES.map((item) => {
  const named = NAMED[item.id]
  if (named) return named
  return { login: item.id, name: item.label, password: item.id, category: item.id }
})

const SESSION_KEY = 'mentura-shop-login'

function compact(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '')
}

export function signInShop(login: string, password: string): ShopSession | null {
  const key = compact(login)
  const account = ACCOUNTS.find((item) => compact(item.login) === key || compact(item.name) === key)
  if (!account || account.password !== password) return null
  return { login: account.login, name: account.name, category: account.category }
}

export function readShopSession(): ShopSession | null {
  const login = sessionStorage.getItem(SESSION_KEY)
  if (!login) return null
  const account = ACCOUNTS.find((item) => item.login === login)
  if (!account) return null
  return { login: account.login, name: account.name, category: account.category }
}

export function writeShopSession(account: ShopSession) {
  sessionStorage.setItem(SESSION_KEY, account.login)
}

export function clearShopSession() {
  sessionStorage.removeItem(SESSION_KEY)
}
