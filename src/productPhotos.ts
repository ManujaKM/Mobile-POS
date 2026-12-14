import bananas from './assets/products/bananas.jpg'
import dhal from './assets/products/dhal.jpg'
import eggs from './assets/products/eggs.jpg'
import milk from './assets/products/milk.jpg'
import onions from './assets/products/onions.jpg'
import rice from './assets/products/rice.jpg'
import sugar from './assets/products/sugar.jpg'
import tomatoes from './assets/products/tomatoes.jpg'

const PHOTOS: Record<string, string> = {
  bananas,
  'dhal 1kg': dhal,
  'eggs 10': eggs,
  'fresh milk 1l': milk,
  onions,
  'rice 5kg': rice,
  'sugar 1kg': sugar,
  tomatoes,
}

function photoKey(id: string) {
  return `mentura-product-photo-${id}`
}

export function productPhoto(id: string, name: string): string | undefined {
  try {
    const saved = localStorage.getItem(photoKey(id))
    if (saved === '') return undefined
    if (saved) return saved
  } catch {
    /* this browser is not storing photos */
  }
  return PHOTOS[name.trim().toLowerCase()]
}

export function saveProductPhoto(id: string, photo: string) {
  if (!id) return
  try {
    if (photo) localStorage.setItem(photoKey(id), photo)
    else localStorage.setItem(photoKey(id), '')
  } catch {
    throw new Error('This photo is too large to save on this device')
  }
}

export function readProductPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the photo'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error('Could not read the photo'))
      image.onload = () => {
        const scale = Math.min(1, 480 / Math.max(image.width, image.height, 1))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          resolve(String(reader.result ?? ''))
          return
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.72))
      }
      image.src = String(reader.result ?? '')
    }
    reader.readAsDataURL(file)
  })
}
