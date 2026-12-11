import { createFactory } from 'hono/factory'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { courierRateError } from '../lib/courier-rate-response'
import type { AppEnv } from '../lib/env'
import { handleCalculate } from '../lib/handle-calculate'
import { parseStarkenFrontendCalculateBody } from '../lib/starken-frontend-calculate'

const COURIER = 'starken'

const factory = createFactory<AppEnv>()

export const starkenFrontend = factory.createApp()

starkenFrontend.post('/calculate', async (c) => {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    return c.json(
      courierRateError(COURIER, 'Invalid JSON body', null, {
        carrier_id: COURIER,
        carrier_service_code: 'standard',
      }),
      400,
    )
  }

  const parsed = parseStarkenFrontendCalculateBody(raw)
  if (!parsed.ok) {
    return c.json(
      courierRateError(COURIER, parsed.message, 'clp', {
        carrier_id: COURIER,
        carrier_service_code: 'standard',
      }),
      parsed.status as ContentfulStatusCode,
    )
  }

  return handleCalculate(c, COURIER, parsed.body)
})