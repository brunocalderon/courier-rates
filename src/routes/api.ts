import { createFactory } from 'hono/factory'
import { courierRateError } from '../lib/courier-rate-response'
import type { AppEnv } from '../lib/env'
import { parseCourierId } from '../lib/fetch-courier-rate'
import { handleCalculate } from '../lib/handle-calculate'
import { optionDataFromRequestBody } from '../lib/validate-calculate-request'

const factory = createFactory<AppEnv>()

export const api = factory.createApp()

api.get('/', (c) => {
  return c.json({
    name: 'courier-rates',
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
    return c.json(courierRateError('unknown', 'Invalid JSON body', null, {}), 400)
  }

  if (raw === null || typeof raw !== 'object') {
    return c.json(
      courierRateError('unknown', 'Request body must be a JSON object', null, {}),
      400,
    )
  }

  const record = raw as Record<string, unknown>
  const optionData = optionDataFromRequestBody(record)
  const courierRaw = record.courier
  if (typeof courierRaw !== 'string') {
    return c.json(
      courierRateError('unknown', 'courier is required', null, optionData),
      400,
    )
  }

  const courier = parseCourierId(courierRaw)
  if (courier === null) {
    return c.json(
      courierRateError(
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