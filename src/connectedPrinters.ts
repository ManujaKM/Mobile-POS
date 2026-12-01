export type ConnectedPrinter = {
  id: string
  name: string
  detail: string
  vendorId: number
  productId: number
}

type UsbPrinterDevice = {
  vendorId: number
  productId: number
  productName?: string
  manufacturerName?: string
  serialNumber?: string
}

type UsbPrinterApi = {
  getDevices(): Promise<UsbPrinterDevice[]>
  requestDevice(options: { filters: never[] }): Promise<UsbPrinterDevice>
  addEventListener(type: 'connect' | 'disconnect', listener: () => void): void
  removeEventListener(type: 'connect' | 'disconnect', listener: () => void): void
}

type SerialPrinterPort = {
  getInfo(): { usbVendorId?: number; usbProductId?: number }
}

type SerialPrinterApi = {
  getPorts(): Promise<SerialPrinterPort[]>
  requestPort(): Promise<SerialPrinterPort>
}

type PrinterNavigator = Navigator & {
  usb?: UsbPrinterApi
  serial?: SerialPrinterApi
}

function printerNavigator() {
  return navigator as PrinterNavigator
}

function usbId(value: number | undefined): number {
  return typeof value === 'number' && value >= 0 && value <= 0xffff ? value : 0
}

function usbLabel(device: UsbPrinterDevice): string {
  const product = device.productName?.trim() ?? ''
  const maker = device.manufacturerName?.trim() ?? ''
  if (product && maker && !product.toLowerCase().includes(maker.toLowerCase())) return `${maker} ${product}`
  if (product) return product
  if (maker) return maker
  return `USB printer ${device.vendorId.toString(16)}:${device.productId.toString(16)}`
}

function fromUsb(device: UsbPrinterDevice): ConnectedPrinter {
  return {
    id: `usb:${device.vendorId}:${device.productId}:${device.serialNumber ?? ''}`,
    name: usbLabel(device),
    detail: 'Connected by USB',
    vendorId: device.vendorId,
    productId: device.productId,
  }
}

function fromSerial(port: SerialPrinterPort, index: number): ConnectedPrinter {
  const info = port.getInfo()
  const vendorId = usbId(info.usbVendorId)
  const productId = usbId(info.usbProductId)
  const named = vendorId > 0
  return {
    id: named ? `serial:${vendorId}:${productId}` : `serial:port:${index}`,
    name: named ? `Serial printer ${vendorId.toString(16)}:${productId.toString(16)}` : `Serial printer ${index + 1}`,
    detail: 'Connected serial port',
    vendorId,
    productId,
  }
}

export function canChooseUsbPrinter() {
  return Boolean(printerNavigator().usb)
}

export function canChooseSerialPrinter() {
  return Boolean(printerNavigator().serial)
}

export function watchUsbPrinters(onChange: () => void) {
  const usb = printerNavigator().usb
  if (!usb) return () => undefined
  usb.addEventListener('connect', onChange)
  usb.addEventListener('disconnect', onChange)
  return () => {
    usb.removeEventListener('connect', onChange)
    usb.removeEventListener('disconnect', onChange)
  }
}

export async function loadConnectedPrinters(): Promise<ConnectedPrinter[]> {
  const found: ConnectedPrinter[] = []
  try {
    const response = await fetch('/api/printers')
    if (response.ok) {
      const body = await response.json() as { printers?: unknown }
      const names = Array.isArray(body.printers) ? body.printers : []
      for (const name of names) {
        if (typeof name !== 'string' || !name.trim()) continue
        found.push({
          id: `system:${name}`,
          name,
          detail: 'Installed on this computer',
          vendorId: 0,
          productId: 0,
        })
      }
    }
  } catch {
    // The till still lists USB and serial printers the browser can see.
  }

  const usb = printerNavigator().usb
  if (usb) {
    const devices = await usb.getDevices()
    for (const device of devices) found.push(fromUsb(device))
  }
  const serial = printerNavigator().serial
  if (serial) {
    const ports = await serial.getPorts()
    ports.forEach((port, index) => found.push(fromSerial(port, index)))
  }
  return found
}

export async function requestUsbPrinter(): Promise<ConnectedPrinter | null> {
  const usb = printerNavigator().usb
  if (!usb) {
    throw new Error('This browser cannot list USB printers. Open the till in Chrome or Edge.')
  }
  try {
    const device = await usb.requestDevice({ filters: [] })
    return fromUsb(device)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') return null
    throw err
  }
}

export async function requestSerialPrinter(): Promise<ConnectedPrinter | null> {
  const serial = printerNavigator().serial
  if (!serial) {
    throw new Error('This browser cannot list serial printers. Open the till in Chrome or Edge.')
  }
  try {
    const port = await serial.requestPort()
    return fromSerial(port, 0)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') return null
    throw err
  }
}
