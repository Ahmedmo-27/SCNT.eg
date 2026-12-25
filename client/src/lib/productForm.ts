import type { AdminProduct } from '../services/adminApi'

export const emptyProductForm = {
  name: '',
  slug: '',
  inspired_from: '',
  gender: 'male' as 'male' | 'female',
  collection: '',
  price: '',
  size: '100ml',
  stock: '0',
  images: '',
  coverImage: '',
  topNotes: '',
  heartNotes: '',
  baseNotes: '',
  description: '',
}

export type ProductForm = typeof emptyProductForm

function toCsvList(input: string): string[] {
  return input
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
}

export function toProductForm(item: AdminProduct): ProductForm {
  return {
    name: item.name,
    slug: item.slug,
    inspired_from: item.inspired_from,
    gender: item.gender,
    collection: typeof item.collection === 'string' ? item.collection : (item.collection?._id ?? ''),
    price: String(item.price ?? 0),
    size: item.size ?? '100ml',
    stock: String(item.stock ?? 0),
    images: (item.images ?? []).join(', '),
    coverImage: item.coverImage || '',
    topNotes: (item.topNotes ?? []).join(', '),
    heartNotes: (item.heartNotes ?? []).join(', '),
    baseNotes: (item.baseNotes ?? []).join(', '),
    description: item.description ?? '',
  }
}

function toPayload(form: ProductForm) {
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    inspired_from: form.inspired_from.trim(),
    gender: form.gender,
    collection: form.collection,
    price: Number(form.price || 0),
    size: form.size.trim(),
    stock: Number(form.stock || 0),
    images: toCsvList(form.images),
    coverImage: form.coverImage.trim(),
    topNotes: toCsvList(form.topNotes),
    heartNotes: toCsvList(form.heartNotes),
    baseNotes: toCsvList(form.baseNotes),
    description: form.description.trim(),
  }
}

export function newProductPayload(form: ProductForm) {
  return {
    ...toPayload(form),
    sizes: [
      { size: '50ml', price: 500 },
      { size: '100ml', price: Number(form.price || 750) },
    ],
  }
}

/** Only what the admin changed, so orders placed while the form was open keep their stock change. */
export function changedProductFields(form: ProductForm, item: AdminProduct): Partial<Omit<AdminProduct, '_id'>> {
  const before = toProductForm(item)
  const changed: Partial<Omit<AdminProduct, '_id'>> = Object.fromEntries(
    Object.entries(toPayload(form)).filter(([key]) => form[key as keyof ProductForm] !== before[key as keyof ProductForm]),
  )
  if (changed.price !== undefined && item.sizes?.length) {
    const price = changed.price
    changed.sizes = item.sizes.map((s) => (s.size === '100ml' ? { ...s, price } : s))
  }
  return changed
}
