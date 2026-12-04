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
      return c.json(courierPriceError(courier, 'Invalid JSON body'), 400)
    }
  }

  const parsed = parseCalculateRequestBody(raw)
  if (!parsed.ok) {
    return c.json(
      courierPriceError(courier, parsed.message),
      parsed.status as ContentfulStatusCode,
    )
  }

  const { optionData, data, context } = parsed.body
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
      courierPriceError(courier, result.message, currencyFromContext),
      result.status as ContentfulStatusCode,
    )
  }

  const currency =
    result.currency_code ?? currencyFromContext ?? null

  return c.json(
    courierPriceSuccess(courier, result.price, currency),
  )
}