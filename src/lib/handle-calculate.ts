import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import {
  courierPriceError,
  courierPriceSuccess,
} from './courier-price-response'
import type { AppEnv } from './env'
import { fetchCourierPrice, type CourierId } from './fetch-courier-price'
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
      return c.json(courierPriceError(courier, 'Invalid JSON body', null, {}), 400)
    }
  }

  const parsed = parseCalculateRequestBody(raw)
  if (!parsed.ok) {
    return c.json(
      courierPriceError(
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

  const result = await fetchCourierPrice(
    c.env,
    courier,
    optionData ?? {},
    data ?? {},
    context,
  )

  if (!result.ok) {
    return c.json(
      courierPriceError(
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
    courierPriceSuccess(optionDataRecord, courier, result.price, currency),
  )
}