import type {
  CalculatePriceContext,
  CalculatedShippingOptionPrice,
} from './medusa-types'

export type TrepanPriceResult =
  | { ok: true; price: CalculatedShippingOptionPrice; currency_code: string | null }
  | { ok: false; status: number; message: string }

export async function fetchTrepanPrice(
  _apiToken: string,
  _optionData: Record<string, unknown>,
  _data: Record<string, unknown>,
  _context: CalculatePriceContext,
): Promise<TrepanPriceResult> {
  return {
    ok: false,
    status: 501,
    message: 'Trepan pricing not implemented; see docs/trepan.md',
  }
}