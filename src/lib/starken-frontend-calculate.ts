import type { CourierScopedCalculatePriceRequest } from './medusa-types'
import { resolveCodigoCiudadByComuna } from './starken-localities'

/** Representative single-bulto dimensions when the client sends weight only (mm). */
const FRONTEND_DEFAULT_LENGTH_MM = 400
const FRONTEND_DEFAULT_WIDTH_MM = 300
const FRONTEND_DEFAULT_HEIGHT_MM = 200

const DEFAULT_OPTION_DATA = {
  carrier_id: 'starken',
  carrier_service_code: 'standard',
} as const

export type ParsedStarkenFrontendCalculate =
  | { ok: true; body: CourierScopedCalculatePriceRequest }
  | { ok: false; status: number; message: string }

function comunaErrorMessage(
  comuna: string,
  reason: 'not_found' | 'unmatched' | 'invalid_input',
): string {
  if (reason === 'invalid_input') {
    return 'comuna is required'
  }
  if (reason === 'unmatched') {
    return `Starken does not service comuna "${comuna}"`
  }
  return `No Starken city code for comuna "${comuna}"`
}

export function parseStarkenFrontendCalculateBody(
  raw: unknown,
): ParsedStarkenFrontendCalculate {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      status: 400,
      message: 'Request body must be a JSON object',
    }
  }

  const record = raw as Record<string, unknown>
  const comunaRaw = record.comuna
  if (typeof comunaRaw !== 'string' || comunaRaw.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      message: 'comuna is required',
    }
  }
  const comuna = comunaRaw.trim()

  const lookup = resolveCodigoCiudadByComuna(comuna)
  if (!lookup.ok) {
    return {
      ok: false,
      status: lookup.reason === 'invalid_input' ? 400 : 422,
      message: comunaErrorMessage(comuna, lookup.reason),
    }
  }

  const weightRaw = record.weight
  if (typeof weightRaw !== 'number' || !Number.isFinite(weightRaw) || weightRaw <= 0) {
    return {
      ok: false,
      status: 400,
      message: 'weight must be a positive number (kilograms)',
    }
  }

  const weightGrams = weightRaw * 1000

  return {
    ok: true,
    body: {
      optionData: { ...DEFAULT_OPTION_DATA },
      data: {},
      context: {
        currency_code: 'clp',
        shipping_address: {
          city: lookup.communeName,
          province: lookup.regionIso,
          country_code: 'cl',
        },
        items: [
          {
            quantity: 1,
            variant: {
              weight: weightGrams,
              length: FRONTEND_DEFAULT_LENGTH_MM,
              width: FRONTEND_DEFAULT_WIDTH_MM,
              height: FRONTEND_DEFAULT_HEIGHT_MM,
            },
          },
        ],
      },
    },
  }
}