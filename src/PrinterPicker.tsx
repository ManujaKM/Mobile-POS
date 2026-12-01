import { useEffect, useState } from 'react'
import {
  canChooseSerialPrinter,
  canChooseUsbPrinter,
  loadConnectedPrinters,
  requestSerialPrinter,
  requestUsbPrinter,
  watchUsbPrinters,
  type ConnectedPrinter,
} from './connectedPrinters'
import type { PrinterSettings } from './shopExtras'

function samePrinter(left: ConnectedPrinter, right: ConnectedPrinter) {
  return left.id === right.id
}

function printerError(err: unknown, fallback: string) {
  if (err instanceof DOMException && (err.name === 'SecurityError' || err.name === 'NotAllowedError')) {
    return 'Tap the button again to choose a printer connected to this computer.'
  }
  return err instanceof Error && err.message ? err.message : fallback
}

export function PrinterPicker({
  printer,
  onClose,
  onSave,
}: {
  printer: PrinterSettings
  onClose: () => void
  onSave: (next: PrinterSettings) => void
}) {
  const [printers, setPrinters] = useState<ConnectedPrinter[]>([])
  const [choice, setChoice] = useState<ConnectedPrinter | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const usb = canChooseUsbPrinter()
  const serial = canChooseSerialPrinter()

  async function refresh(prefer?: ConnectedPrinter | null) {
    setLoading(true)
    setError('')
    try {
      const next = await loadConnectedPrinters()
      const saved = printer.printerName.trim()
      if (saved && !next.some((item) => item.name === saved)) {
        next.unshift({
          id: `saved:${saved}`,
          name: saved,
          detail: 'Saved on this till',
          vendorId: printer.usbVendorId,
          productId: printer.usbProductId,
        })
      }
      setPrinters(next)
      const match = prefer
        ? next.find((item) => samePrinter(item, prefer)) ?? prefer
        : next.find((item) => item.name === saved) ?? null
      setChoice(match)
      if (prefer && !next.some((item) => samePrinter(item, prefer))) {
        setPrinters([prefer, ...next])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not look for printers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
    return watchUsbPrinters(() => { void refresh() })
  }, [])

  async function chooseUsb() {
    setError('')
    try {
      const picked = await requestUsbPrinter()
      if (!picked) {
        setError('No printer was chosen. Plug it in, then try again.')
        return
      }
      setChoice(picked)
      setPrinters((current) => current.some((item) => samePrinter(item, picked)) ? current : [picked, ...current])
    } catch (err) {
      setError(printerError(err, 'Could not open the printer list'))
    }
  }

  async function chooseSerial() {
    setError('')
    try {
      const picked = await requestSerialPrinter()
      if (!picked) {
        setError('No serial printer was chosen. Plug it in, then try again.')
        return
      }
      setChoice(picked)
      setPrinters((current) => current.some((item) => samePrinter(item, picked)) ? current : [picked, ...current])
    } catch (err) {
      setError(printerError(err, 'Could not open the serial printer list'))
    }
  }

  return (
    <div className="g-sheet-wrap" role="presentation" onClick={onClose}>
      <form
        className="g-sheet"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          if (!choice) return
          onSave({
            ...printer,
            connection: 'usb',
            printerName: choice.name,
            usbVendorId: choice.vendorId,
            usbProductId: choice.productId,
          })
        }}
      >
        <header className="g-sheet-head">
          <h2>Choose printer</h2>
          <button type="button" className="grocery-close" onClick={onClose}>Close</button>
        </header>
        <p className="printer-note">Pick a printer that is connected to this computer. Connected printers are listed first.</p>
        {error ? <p className="g-error">{error}</p> : null}
        {loading ? <p className="printer-note">Looking for connected printers…</p> : null}
        {!loading && printers.length === 0 ? (
          <p className="printer-note">No printer is connected yet. Plug it in, then choose it below.</p>
        ) : null}
        {printers.length > 0 ? (
          <ul className="printer-pick">
            {printers.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={choice && samePrinter(choice, item) ? 'on' : ''}
                  onClick={() => setChoice(item)}
                >
                  <strong>{item.name}</strong>
                  <span>{item.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {usb ? (
          <button type="button" className="settings-outline" onClick={() => { void chooseUsb() }}>
            Choose connected printer
          </button>
        ) : null}
        {serial ? (
          <button type="button" className="settings-outline" onClick={() => { void chooseSerial() }}>
            Choose serial printer
          </button>
        ) : null}
        {!usb && !serial ? (
          <p className="printer-note">This browser cannot show USB printers. Open the till in Chrome or Edge, then choose the connected printer.</p>
        ) : null}
        <button type="button" className="settings-outline" onClick={() => { void refresh(choice) }} disabled={loading}>
          {loading ? 'Looking…' : 'Search again'}
        </button>
        <button type="submit" className="g-pay" disabled={!choice}>Use this printer</button>
      </form>
    </div>
  )
}
