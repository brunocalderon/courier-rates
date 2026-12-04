import { createFactory } from 'hono/factory'
import type { AppEnv } from '../lib/env'
import { handleCalculate } from '../lib/handle-calculate'

const COURIER = 'starken'

const factory = createFactory<AppEnv>()

export const starken = factory.createApp()

starken.post('/calculate', (c) => handleCalculate(c, COURIER))