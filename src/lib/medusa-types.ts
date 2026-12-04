/**
 * Hand-written shapes aligned with Medusa v2 fulfillment pricing.
 * @see https://docs.medusajs.com/resources/references/fulfillment/interfaces/fulfillment.CalculateShippingOptionPriceDTO
 * @see https://docs.medusajs.com/resources/references/types/types/types.CalculatedShippingOptionPrice
 */

export type FulfillmentAddress = {
  country_code?: string | null
  province?: string | null
  city?: string | null
  address_1?: string | null
  address_2?: string | null
  postal_code?: string | null
  phone?: string | null
  company?: string | null
  first_name?: string | null
  last_name?: string | null
  metadata?: Record<string, unknown> | null
}

export type FulfillmentLineItem = {
  quantity?: number
  title?: string
  sku?: string
  weight?: number
  length?: number
  height?: number
  width?: number
  variant_id?: string
  product_id?: string
  [key: string]: unknown
}

export type FulfillmentFromLocation = {
  id?: string
  name?: string
  address?: FulfillmentAddress
  [key: string]: unknown
}

/** Cart / checkout context passed to carrier quote logic. */
export type CalculatePriceContext = {
  shipping_address?: FulfillmentAddress
  from_location?: FulfillmentFromLocation
  items?: FulfillmentLineItem[]
  currency_code?: string
  [key: string]: unknown
}

/** Body for POST /api/calculate */
export type CourierCalculatePriceRequest = {
  courier: 'starken' | 'trepan'
  optionData?: Record<string, unknown>
  data?: Record<string, unknown>
  context: CalculatePriceContext
}

/** Per-courier routes omit `courier` (fixed by path). */
export type CourierScopedCalculatePriceRequest = {
  optionData?: Record<string, unknown>
  data?: Record<string, unknown>
  context: CalculatePriceContext
}

/** Medusa fulfillment provider return type. */
export type CalculatedShippingOptionPrice = {
  calculated_amount: number
  is_calculated_price_tax_inclusive: boolean
}