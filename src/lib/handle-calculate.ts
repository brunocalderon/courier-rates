import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import {
  courierRateError,
  courierRateSuccess,
} from './courier-rate-response'
import type { AppEnv } from './env'
import { fetchCourierRate, type CourierId } from './fetch-courier-rate'
import {
  currencyCodeFromContext,
  optionDataFromRequestBody,
  parseCalculateRequestBody,
} from './validate-calculate-request'

export async function handleCalculate(
  c: Context<AppEnv>,
  courier: CourierId,
  rawBody?: unknown,
): Promise<Response> {
  let raw = rawBody
  if (raw === undefined) {
    try {
      raw = await c.req.json()
    } catch {
      return c.json(courierRateError(courier, 'Invalid JSON body', null, {}), 400)
    }
  }

  const parsed = parseCalculateRequestBody(raw)
  if (!parsed.ok) {
    return c.json(
      courierRateError(
        courier,
        parsed.message,
        null,
        optionDataFromRequestBody(raw),
      ),
      parsed.status as ContentfulStatusCode,
    )
  }

  const { optionData, data, context } = parsed.body
  const optionDataRecord = optionData ?? {}
  const currencyFromContext = currencyCodeFromContext(context)

  const result = await fetchCourierRate(
    c.env,
    courier,
    optionData ?? {},
    data ?? {},
    context,
  )

  if (!result.ok) {
    return c.json(
      courierRateError(
        courier,
        result.message,
        currencyFromContext,
        optionDataRecord,
      ),
      result.status as ContentfulStatusCode,
    )
  }

  const currency =
    result.currency_code ?? currencyFromContext ?? null

  return c.json(
    courierRateSuccess(optionDataRecord, courier, result.price, currency),
  )
}