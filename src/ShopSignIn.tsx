import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import logoUrl from './assets/logo.png'
import { signInShop, type ShopSession } from './accounts'
import { syncLocalPos } from './client'
import { createGroceryShop, shopTitle } from './grocery'
import { writeRememberedStore } from './prefs'
import './grocery.css'

const STORE_PICK = 'mentura-grocery-store'

export function ShopSignIn({
  client,
  onSignedIn,
}: {
  client: SupabaseClient
  onSignedIn: (account: ShopSession) => void
}) {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const account = signInShop(login, password)
    if (!account) {
      setError('That login cannot open a shop.')
      return
    }
    setBusy(true)
    setError('')
    try {
      try {
        await syncLocalPos(client)
      } catch {
        // The local bills stay on this device and upload on the next visit.
      }
      const storeId = await createGroceryShop(client, shopTitle(account.category), account.category)
      localStorage.setItem(STORE_PICK, storeId)
      writeRememberedStore(storeId, true)
      onSignedIn(account)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the shop')
      setBusy(false)
    }
  }

  return (
    <main className="category-pick">
      <form className="shop-sign-in" onSubmit={(event) => void submit(event)}>
        <img src={logoUrl} alt="Mentura POS" />
        <h1>Sign in</h1>
        <p>Your login opens only the POS assigned to you.</p>
        <label>
          Login
          <input
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error ? <p className="g-error">{error}</p> : null}
        <button type="submit" className="g-pay" disabled={busy || !login.trim() || !password}>
          {busy ? 'Opening…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
