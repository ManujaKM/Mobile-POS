import type { ShopCategory } from './grocery'

export type ShopSession = {
  login: string
  name: string
  category: ShopCategory
}

type ShopAccount = ShopSession & { password: string }

const ACCOUNTS: ShopAccount[] = [
  { login: 'ruwan', name: 'Ruwan', password: 'grocery', category: 'grocery' },
]

const SESSION_KEY = 'mentura-shop-login'

export function signInShop(login: string, password: string): ShopSession | null {
  const key = login.trim().toLowerCase()
  const account = ACCOUNTS.find((item) => item.login === key || item.name.toLowerCase() === key)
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
