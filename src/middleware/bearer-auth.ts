import { createMiddleware } from 'hono/factory'
import type { AppEnv } from '../lib/env'

const BEARER_PREFIX = 'Bearer '

/** Routes that do not require `Authorization: Bearer`. */
const PUBLIC_PATHS = new Set(['/', '/api/health'])

function secureCompare(provided: string, expected: string): boolean {
  const providedBytes = new TextEncoder().encode(provided)
  const expectedBytes = new TextEncoder().encode(expected)
  if (providedBytes.byteLength !== expectedBytes.byteLength) {
    return false
  }
  let diff = 0
  for (let i = 0; i < providedBytes.byteLength; i++) {
    diff |= providedBytes[i]! ^ expectedBytes[i]!
  }
  return diff === 0
}

export const bearerAuthMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  if (PUBLIC_PATHS.has(c.req.path)) {
    await next()
    return
  }

  const expectedToken = c.env.API_BEARER_TOKEN
  if (!expectedToken) {
    return c.json({ error: 'API bearer token not configured' }, 503)
  }

  const authorization = c.req.header('Authorization')
  if (authorization === undefined || !authorization.startsWith(BEARER_PREFIX)) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  const providedToken = authorization.slice(BEARER_PREFIX.length).trim()
  if (!secureCompare(providedToken, expectedToken)) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  await next()
})