import { trepanRateRows } from './trepan-rates.generated'
import { normalizeLocalityToken } from './starken-localities'

export { TREPAN_BOX_WEIGHT_KG } from './trepan-rates.generated'

export type TrepanRateLookupResult =
  | { ok: true; pricePerBox: number; currencyCode: string }
  | { ok: false; reason: 'not_found' | 'disabled' | 'invalid_input' }

type RateRow = {
  region: string
  city: string
  pricePerBox: number
  currencyCode: string
  isEnabled: boolean
}

function normalizeProvinceCode(province: string): string {
  const normalized = normalizeLocalityToken(province)
  if (normalized === 'rm') {
    return 'cl-rm'
  }
  return province.trim().toLowerCase()
}

function buildRateIndex(): Map<string, RateRow> {
  const index = new Map<string, RateRow>()

  for (const row of trepanRateRows) {
    const key = `${normalizeLocalityToken(row.city)}|${normalizeLocalityToken(row.region)}`
    index.set(key, row)
  }

  return index
}

const rateIndex = buildRateIndex()

export function resolveTrepanRate(
  city: string | null | undefined,
  province: string | null | undefined,
): TrepanRateLookupResult {
  if (typeof city !== 'string' || city.trim().length === 0) {
    return { ok: false, reason: 'invalid_input' }
  }
  if (typeof province !== 'string' || province.trim().length === 0) {
    return { ok: false, reason: 'invalid_input' }
  }

  const provinceNorm = normalizeProvinceCode(province)
  const key = `${normalizeLocalityToken(city)}|${normalizeLocalityToken(provinceNorm)}`
  const row = rateIndex.get(key)

  if (row === undefined) {
    return { ok: false, reason: 'not_found' }
  }
  if (!row.isEnabled) {
    return { ok: false, reason: 'disabled' }
  }

  return {
    ok: true,
    pricePerBox: row.pricePerBox,
    currencyCode: row.currencyCode,
  }
}