import type {
  CalculatePriceContext,
  CalculatedShippingOptionPrice,
} from './medusa-types'
import { resolveTrepanRate, TREPAN_BOX_WEIGHT_KG } from './trepan-rates'
import { totalKilosFromItems } from './trepan-weight'

export type TrepanPriceResult =
  | { ok: true; price: CalculatedShippingOptionPrice; currency_code: string | null }
  | { ok: false; status: number; message: string }

function boxCountForWeightKilos(totalKilos: number): number {
  return Math.max(1, Math.ceil(totalKilos / TREPAN_BOX_WEIGHT_KG))
}

function rateErrorMessage(
  city: string,
  province: string,
  reason: 'not_found' | 'disabled' | 'invalid_input',
): string {
  if (reason === 'invalid_input') {
    return 'shipping_address requires city (commune) and province (region code)'
  }
  if (reason === 'disabled') {
    return `Trepan does not service commune "${city}" in region "${province}"`
  }
  return `No Trepan rate for commune "${city}" in region "${province}"`
}

export async function fetchTrepanPrice(
  _apiToken: string,
  _optionData: Record<string, unknown>,
  _data: Record<string, unknown>,
  context: CalculatePriceContext,
): Promise<TrepanPriceResult> {
  const address = context.shipping_address
  const city = address?.city ?? ''
  const province = address?.province ?? ''

  const rateLookup = resolveTrepanRate(address?.city, address?.province)
  if (!rateLookup.ok) {
    const status =
      rateLookup.reason === 'invalid_input' ? 400 : 422
    return {
      ok: false,
      status,
      message: rateErrorMessage(city, province, rateLookup.reason),
    }
  }

  const weightResult = totalKilosFromItems(context.items)
  if (!weightResult.ok) {
    return { ok: false, status: 400, message: weightResult.message }
  }

  const boxes = boxCountForWeightKilos(weightResult.totalKilos)
  const calculated_amount = boxes * rateLookup.pricePerBox

  const contextCurrency =
    typeof context.currency_code === 'string' &&
    context.currency_code.trim().length > 0
      ? context.currency_code.trim().toLowerCase()
      : null
  const currency_code = contextCurrency ?? rateLookup.currencyCode ?? 'clp'

  return {
    ok: true,
    price: {
      calculated_amount,
      is_calculated_price_tax_inclusive: true,
    },
    currency_code,
  }
}