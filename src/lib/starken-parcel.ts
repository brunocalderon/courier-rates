import type { FulfillmentLineItem } from './medusa-types'

export type StarkenParcel = {
  alto: number
  ancho: number
  largo: number
  kilos: number
}

export type ParcelBuildResult =
  | { ok: true; parcel: StarkenParcel }
  | { ok: false; message: string }

const MIN_KILOS = 0.1
const MIN_CM = 1

function readVariantNumber(
  item: FulfillmentLineItem,
  field: 'weight' | 'length' | 'width' | 'height',
): number | null {
  const variant = item.variant
  if (
    variant !== null &&
    typeof variant === 'object' &&
    !Array.isArray(variant)
  ) {
    const value = (variant as Record<string, unknown>)[field]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value
    }
  }

  const top = item[field]
  if (typeof top === 'number' && Number.isFinite(top) && top > 0) {
    return top
  }

  return null
}

export function buildStarkenParcelFromItems(
  items: FulfillmentLineItem[] | undefined,
): ParcelBuildResult {
  if (items === undefined || items.length === 0) {
    return { ok: false, message: 'At least one line item is required for shipping quote' }
  }

  let totalGrams = 0
  let maxLengthMm = 0
  let maxWidthMm = 0
  let maxHeightMm = 0

  for (const item of items) {
    const quantity =
      typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1

    const weightG = readVariantNumber(item, 'weight')
    if (weightG === null) {
      return {
        ok: false,
        message: 'Each line item must include weight (grams) on the item or variant',
      }
    }

    const lengthMm = readVariantNumber(item, 'length')
    const widthMm = readVariantNumber(item, 'width')
    const heightMm = readVariantNumber(item, 'height')
    if (lengthMm === null || widthMm === null || heightMm === null) {
      return {
        ok: false,
        message:
          'Each line item must include length, width, and height (millimeters) on the item or variant',
      }
    }

    totalGrams += weightG * quantity
    maxLengthMm = Math.max(maxLengthMm, lengthMm)
    maxWidthMm = Math.max(maxWidthMm, widthMm)
    maxHeightMm = Math.max(maxHeightMm, heightMm)
  }

  if (totalGrams <= 0) {
    return { ok: false, message: 'Total shipment weight must be greater than zero' }
  }

  const kilos = Math.max(totalGrams / 1000, MIN_KILOS)
  const largo = Math.max(maxLengthMm / 10, MIN_CM)
  const ancho = Math.max(maxWidthMm / 10, MIN_CM)
  const alto = Math.max(maxHeightMm / 10, MIN_CM)

  return {
    ok: true,
    parcel: { alto, ancho, largo, kilos },
  }
}