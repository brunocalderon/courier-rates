import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import type { AppEnv } from './lib/env'
import { bearerAuthMiddleware } from './middleware/bearer-auth'
import { api } from './routes/api'
import { starken } from './routes/starken'
import { trepan } from './routes/trepan'

const app = new Hono<AppEnv>()

app.use('*', requestId())
app.use('*', logger())
app.use('*', bearerAuthMiddleware)
app.use('*', secureHeaders())

app.route('/api', api)
app.route('/starken', starken)
app.route('/trepan', trepan)

app.get('/', (c) => {
  return c.json({
    message: 'courier-rates API',
    docs: '/api',
    health: '/api/health',
    calculate: 'POST /api/calculate',
    starken: 'POST /starken/calculate',
    starkenFrontend: 'POST /starken/frontend/calculate',
    trepan: 'POST /trepan/calculate',
  })
})

app.notFound(async (c) => {
  return c.json({ error: 'Not Found' }, 404)
})

app.onError(async (c, next) => {
  const err = c.error
  if (!err) {
    await next()
    return
  }

  console.error(
    JSON.stringify({
      message: 'request failed',
      error: err instanceof Error ? err.message : String(err),
      path: c.req.path,
      requestId: c.req.header('x-request-id'),
    }),
  )
  return c.json({ error: 'Internal Server Error' }, 500)
})

export default app