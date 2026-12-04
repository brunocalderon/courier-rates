import { createFactory } from 'hono/factory'
import type { AppEnv } from '../lib/env'
import { handleCalculate } from '../lib/handle-calculate'

const COURIER = 'trepan'

const factory = createFactory<AppEnv>()

export const trepan = factory.createApp()

trepan.post('/calculate', (c) => handleCalculate(c, COURIER))