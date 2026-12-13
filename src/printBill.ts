function findBill(): HTMLElement | null {
  const bill = document.querySelector('.sale-print-host .customer-bill')
  return bill instanceof HTMLElement ? bill : null
}

function mountSheet(source: HTMLElement): HTMLElement {
  document.getElementById('mentura-print-sheet')?.remove()
  const sheet = document.createElement('div')
  sheet.id = 'mentura-print-sheet'
  sheet.style.display = 'block'
  sheet.style.position = 'static'
  sheet.style.width = '100%'
  sheet.style.height = 'auto'
  sheet.style.overflow = 'visible'
  sheet.style.background = '#fff'
  sheet.style.color = '#111'
  sheet.style.colorScheme = 'light'
  const bill = source.cloneNode(true) as HTMLElement
  bill.style.display = 'block'
  bill.style.visibility = 'visible'
  bill.style.width = '100%'
  bill.style.maxWidth = '100%'
  bill.style.margin = '0'
  bill.style.color = '#111'
  bill.style.background = '#fff'
  bill.style.colorScheme = 'light'
  sheet.appendChild(bill)
  document.body.appendChild(sheet)
  return sheet
}

function waitForBill(): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    let frames = 0
    const look = () => {
      const bill = findBill()
      if (bill || frames >= 12) {
        resolve(bill)
        return
      }
      frames += 1
      requestAnimationFrame(look)
    }
    look()
  })
}

/** Print the receipt from a fresh on-page copy. Phones snapshot after print() returns, so the copy stays up until that snapshot can finish. */
export function printBill(): Promise<void> {
  const root = document.documentElement
  const app = document.getElementById('mentura-portal-root')
  const appDisplay = app?.style.display ?? ''
  return waitForBill().then((source) => {
    if (!source) return
    const sheet = mountSheet(source)
    root.classList.add('is-printing')
    if (app) app.style.display = 'none'
    return new Promise<void>((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        sheet.remove()
        if (app) app.style.display = appDisplay
        root.classList.remove('is-printing')
        resolve()
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const started = performance.now()
          window.print()
          const blocked = performance.now() - started > 500
          window.setTimeout(finish, blocked ? 0 : 2500)
        })
      })
    })
  })
}
