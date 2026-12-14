import bananas from './assets/products/bananas.jpg'
import dhal from './assets/products/dhal.jpg'
import eggs from './assets/products/eggs.jpg'
import milk from './assets/products/milk.jpg'
import onions from './assets/products/onions.jpg'
import rice from './assets/products/rice.jpg'
import sugar from './assets/products/sugar.jpg'
import tomatoes from './assets/products/tomatoes.jpg'
import cotton from './assets/products/cotton.jpg'
import linen from './assets/products/linen.jpg'
import shirt from './assets/products/shirt.jpg'
import sarong from './assets/products/sarong.jpg'
import paracetamol from './assets/products/paracetamol.jpg'
import vitaminC from './assets/products/vitamin-c.jpg'
import sanitizer from './assets/products/sanitizer.jpg'
import faceMask from './assets/products/face-mask.jpg'
import riceCurry from './assets/products/rice-curry.jpg'
import noodles from './assets/products/noodles.jpg'
import tea from './assets/products/tea.jpg'
import softDrink from './assets/products/soft-drink.jpg'
import whiteLoaf from './assets/products/white-loaf.jpg'
import burgerBun from './assets/products/burger-bun.jpg'
import butterCake from './assets/products/butter-cake.jpg'
import fishBun from './assets/products/fish-bun.jpg'
import classicMilkTea from './assets/products/classic-milk-tea.jpg'
import taroTea from './assets/products/taro-tea.jpg'
import brownSugarTea from './assets/products/brown-sugar-tea.jpg'
import passionFruitTea from './assets/products/passion-fruit-tea.jpg'
import lemonTea from './assets/products/lemon-tea.jpg'
import pearls from './assets/products/pearls.jpg'
import pudding from './assets/products/pudding.jpg'
import notebook from './assets/products/notebook.jpg'
import pen from './assets/products/pen.jpg'
import soap from './assets/products/soap.jpg'
import shampoo from './assets/products/shampoo.jpg'
import vanilla from './assets/products/vanilla.jpg'
import chocolate from './assets/products/chocolate.jpg'
import strawberry from './assets/products/strawberry.jpg'
import cone from './assets/products/cone.jpg'
import sundae from './assets/products/sundae.jpg'
import milkshake from './assets/products/milkshake.jpg'
import nails from './assets/products/nails.jpg'
import screws from './assets/products/screws.jpg'
import whitePaint from './assets/products/white-paint.jpg'
import brush from './assets/products/brush.jpg'
import cement from './assets/products/cement.jpg'
import { saveCloudPhoto } from './cloudShop'

const PHOTOS: Record<string, string> = {
  bananas,
  'dhal 1kg': dhal,
  'eggs 10': eggs,
  'fresh milk 1l': milk,
  onions,
  'rice 5kg': rice,
  'sugar 1kg': sugar,
  tomatoes,
  cotton,
  linen,
  shirt,
  sarong,
  paracetamol,
  'vitamin c': vitaminC,
  'hand sanitizer': sanitizer,
  'face mask': faceMask,
  'rice and curry': riceCurry,
  noodles,
  tea,
  'soft drink': softDrink,
  'white loaf': whiteLoaf,
  'burger bun': burgerBun,
  'butter cake': butterCake,
  'fish bun': fishBun,
  'classic milk tea': classicMilkTea,
  'taro milk tea': taroTea,
  'brown sugar milk tea': brownSugarTea,
  'passion fruit tea': passionFruitTea,
  'lemon tea': lemonTea,
  pearls,
  pudding,
  notebook,
  pen,
  soap,
  shampoo,
  vanilla,
  chocolate,
  strawberry,
  cone,
  'sundae cup': sundae,
  milkshake,
  'nails 1kg': nails,
  'screws box': screws,
  'white paint 1l': whitePaint,
  brush,
  'cement 50kg': cement,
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
    saveCloudPhoto(id, photo)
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
