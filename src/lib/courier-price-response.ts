import type { CalculatedShippingOptionPrice } from './medusa-types'

export type CourierPriceStatus = 'success' | 'error'

type CourierOptionEcho = {
  carrier_id: string
  carrier_service_code?: string
}

export type CourierPriceSuccessResponse = CourierOptionEcho & {
  status: 'success'
  calculated_amount: number
  is_calculated_price_tax_inclusive: boolean
  currency_code: string | null
}

export type CourierPriceErrorResponse = CourierOptionEcho & {
  status: 'error'
  calculated_amount: 0
  is_calculated_price_tax_inclusive: false
  currency_code: string | null
  message: string
}

export type CourierPriceResponse =
  | CourierPriceSuccessResponse
  | CourierPriceErrorResponse

function readOptionDataString(
  optionData: Record<string, unknown>,
  key: string,
): string | null {
  const raw = optionData[key]
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim()
  }
  return null
}

function carrierFieldsFromOptionData(
  optionData: Record<string, unknown>,
  defaultCarrierId: string,
): CourierOptionEcho {
  const carrier_id =
    readOptionDataString(optionData, 'carrier_id') ?? defaultCarrierId
  const carrier_service_code = readOptionDataString(
    optionData,
    'carrier_service_code',
  )
  if (carrier_service_code !== null) {
    return { carrier_id, carrier_service_code }
  }
  return { carrier_id }
}

export function courierPriceSuccess(
  optionData: Record<string, unknown>,
  defaultCarrierId: string,
  price: CalculatedShippingOptionPrice,
  currencyCode: string | null,
): CourierPriceSuccessResponse {
  return {
    status: 'success',
    ...carrierFieldsFromOptionData(optionData, defaultCarrierId),
    calculated_amount: price.calculated_amount,
    is_calculated_price_tax_inclusive: price.is_calculated_price_tax_inclusive,
    currency_code: currencyCode,
  }
}

export function courierPriceError(
  defaultCarrierId: string,
  message: string,
  currencyCode: string | null = null,
  optionData: Record<string, unknown> = {},
): CourierPriceErrorResponse {
  return {
    status: 'error',
    ...carrierFieldsFromOptionData(optionData, defaultCarrierId),
    calculated_amount: 0,
    is_calculated_price_tax_inclusive: false,
    currency_code: currencyCode,
    message,
  }
}