import type { AppEnv } from './env'
import type {
  CalculatePriceContext,
  CalculatedShippingOptionPrice,
} from './medusa-types'
import { fetchStarkenPrice } from './starken'
import { fetchTrepanPrice } from './trepan'

export const COURIER_IDS = ['starken', 'trepan'] as const
export type CourierId = (typeof COURIER_IDS)[number]

export type CourierPriceResult =
  | {
      ok: true
      price: CalculatedShippingOptionPrice
      currency_code: string | null
    }
  | { ok: false; status: number; message: string }

export function parseCourierId(value: string): CourierId | null {
  switch (value) {
    case 'starken':
    case 'trepan':
      return value
    default:
      return null
  }
}

export async function fetchCourierPrice(
  env: AppEnv['Bindings'],
  courier: CourierId,
  optionData: Record<string, unknown>,
  data: Record<string, unknown>,
  context: CalculatePriceContext,
): Promise<CourierPriceResult> {
  switch (courier) {
    case 'starken': {
      const basicAuth = env.STARKEN_BASIC_AUTH
      if (!basicAuth) {
        return {
          ok: false,
          status: 503,
          message: 'Starken credentials not configured',
        }
      }
      const result = await fetchStarkenPrice(
        env,
        basicAuth,
        optionData,
        data,
        context,
      )
      if (!result.ok) {
        return { ok: false, status: result.status, message: result.message }
      }
      return {
        ok: true,
        price: result.price,
        currency_code: result.currency_code,
      }
    }
    case 'trepan': {
      const apiToken = env.TREPAN_API_TOKEN
      if (!apiToken) {
        return {
          ok: false,
          status: 503,
          message: 'Trepan API token not configured',
        }
      }
      const result = await fetchTrepanPrice(
        apiToken,
        optionData,
        data,
        context,
      )
      if (!result.ok) {
        return { ok: false, status: result.status, message: result.message }
      }
      return {
        ok: true,
        price: result.price,
        currency_code: result.currency_code,
      }
    }
    default: {
      const unreachable: never = courier
      return unreachable
    }
  }
}