import type {
  CalculatePriceContext,
  CourierScopedCalculatePriceRequest,
} from './medusa-types'

export type ParsedCalculateRequest =
  | { ok: true; body: CourierScopedCalculatePriceRequest }
  | { ok: false; status: number; message: string }

/** Best-effort `optionData` for error responses before full validation. */
export function optionDataFromRequestBody(
  raw: unknown,
): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }
  const optionData = (raw as Record<string, unknown>).optionData
  if (
    optionData !== null &&
    typeof optionData === 'object' &&
    !Array.isArray(optionData)
  ) {
    return optionData as Record<string, unknown>
  }
  return {}
}

export function parseCalculateRequestBody(
  raw: unknown,
): ParsedCalculateRequest {
  if (raw === null || typeof raw !== 'object') {
    return { ok: false, status: 400, message: 'Request body must be a JSON object' }
  }

  const record = raw as Record<string, unknown>
  const context = record.context

  if (context === undefined || context === null) {
    return { ok: false, status: 400, message: 'context is required' }
  }

  if (typeof context !== 'object' || Array.isArray(context)) {
    return { ok: false, status: 400, message: 'context must be an object' }
  }

  const optionData =
    record.optionData !== undefined && record.optionData !== null
      ? (record.optionData as Record<string, unknown>)
      : {}

  const data =
    record.data !== undefined && record.data !== null
      ? (record.data as Record<string, unknown>)
      : {}

  if (typeof optionData !== 'object' || Array.isArray(optionData)) {
    return { ok: false, status: 400, message: 'optionData must be an object' }
  }

  if (typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, status: 400, message: 'data must be an object' }
  }

  return {
    ok: true,
    body: {
      optionData,
      data,
      context: context as CalculatePriceContext,
    },
  }
}

export function currencyCodeFromContext(
  context: CalculatePriceContext,
): string | null {
  const code = context.currency_code
  if (typeof code === 'string' && code.length > 0) {
    return code
  }
  return null
}