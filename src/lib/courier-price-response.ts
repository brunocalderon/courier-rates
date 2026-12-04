import type { CalculatedShippingOptionPrice } from './medusa-types'

export type CourierPriceStatus = 'success' | 'error'

export type CourierPriceResponse = {
  status: CourierPriceStatus
  courier: string
  calculated_amount: number
  is_calculated_price_tax_inclusive: boolean
  currency_code: string | null
  message: string
}

export function courierPriceSuccess(
  courier: string,
  price: CalculatedShippingOptionPrice,
  currencyCode: string | null,
): CourierPriceResponse {
  return {
    status: 'success',
    courier,
    calculated_amount: price.calculated_amount,
    is_calculated_price_tax_inclusive: price.is_calculated_price_tax_inclusive,
    currency_code: currencyCode,
    message: '',
  }
}

export function courierPriceError(
  courier: string,
  message: string,
  currencyCode: string | null = null,
): CourierPriceResponse {
  return {
    status: 'error',
    courier,
    calculated_amount: 0,
    is_calculated_price_tax_inclusive: false,
    currency_code: currencyCode,
    message,
  }
}