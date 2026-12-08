import type { FulfillmentLineItem } from './medusa-types'

export type TrepanWeightResult =
  | { ok: true; totalKilos: number }
  | { ok: false; message: string }

const MIN_KILOS = 0.1

function readItemWeightGrams(item: FulfillmentLineItem): number | null {
  const variant = item.variant
  if (
    variant !== null &&
    typeof variant === 'object' &&
    !Array.isArray(variant)
  ) {
    const value = (variant as Record<string, unknown>).weight
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value
    }
  }

  const top = item.weight
  if (typeof top === 'number' && Number.isFinite(top) && top > 0) {
    return top
  }

  return null
}

export function totalKilosFromItems(
  items: FulfillmentLineItem[] | undefined,
): TrepanWeightResult {
  if (items === undefined || items.length === 0) {
    return {
      ok: false,
      message: 'At least one line item is required for shipping quote',
    }
  }

  let totalGrams = 0

  for (const item of items) {
    const quantity =
      typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1

    const weightG = readItemWeightGrams(item)
    if (weightG === null) {
      return {
        ok: false,
        message: 'Each line item must include weight (grams) on the item or variant',
      }
    }

    totalGrams += weightG * quantity
  }

  if (totalGrams <= 0) {
    return { ok: false, message: 'Total shipment weight must be greater than zero' }
  }

  const totalKilos = Math.max(totalGrams / 1000, MIN_KILOS)
  return { ok: true, totalKilos }
}