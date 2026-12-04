import { createFactory } from 'hono/factory'
import { courierPriceError } from '../lib/courier-price-response'
import type { AppEnv } from '../lib/env'
import { parseCourierId } from '../lib/fetch-courier-price'
import { handleCalculate } from '../lib/handle-calculate'
import { optionDataFromRequestBody } from '../lib/validate-calculate-request'

const factory = createFactory<AppEnv>()

export const api = factory.createApp()

api.get('/', (c) => {
  return c.json({
    name: 'courier-prices',
    version: '0.0.0',
    calculate: 'POST /api/calculate',
  })
})

api.get('/health', (c) => {
  return c.json({
    ok: true,
    timestamp: new Date().toISOString(),
  })
})

api.post('/calculate', async (c) => {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    return c.json(courierPriceError('unknown', 'Invalid JSON body', null, {}), 400)
  }

  if (raw === null || typeof raw !== 'object') {
    return c.json(
      courierPriceError('unknown', 'Request body must be a JSON object', null, {}),
      400,
    )
  }

  const record = raw as Record<string, unknown>
  const optionData = optionDataFromRequestBody(record)
  const courierRaw = record.courier
  if (typeof courierRaw !== 'string') {
    return c.json(
      courierPriceError('unknown', 'courier is required', null, optionData),
      400,
    )
  }

  const courier = parseCourierId(courierRaw)
  if (courier === null) {
    return c.json(
      courierPriceError(
        courierRaw,
        `Unsupported courier: ${courierRaw}`,
        null,
        optionData,
      ),
      400,
    )
  }

  return handleCalculate(c, courier, raw)
})