import type { AppEnv } from './env'
import { resolveCodigoCiudad } from './starken-localities'
import { buildStarkenParcelFromItems } from './starken-parcel'
import type {
  CalculatePriceContext,
  CalculatedShippingOptionPrice,
  FulfillmentAddress,
} from './medusa-types'

const STARKEN_TARIFAS_URL =
  'https://restservices.starken.cl/apiprd/starkenservices/rest/consultarTarifas'

export type StarkenPriceResult =
  | { ok: true; price: CalculatedShippingOptionPrice; currency_code: string | null }
  | { ok: false; status: number; message: string }

type StarkenCredentials = {
  rut: string
  clave: string
}

type ConsultarTarifasBody = {
  codigoCiudadOrigen: number
  codigoCiudadDestino: number
  codigoAgenciaOrigen: number
  codigoAgenciaDestino: number
  alto: number
  ancho: number
  largo: number
  kilos: number
  cuentaCorriente: string
  cuentaCorrienteDV: string
  rutCliente: string
}

function parseStarkenCredentials(secret: string): StarkenCredentials | null {
  try {
    const parsed = JSON.parse(secret) as unknown
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    const record = parsed as Record<string, unknown>
    const rut = record.rut
    const clave = record.clave
    if (typeof rut !== 'string' || rut.trim().length === 0) {
      return null
    }
    if (typeof clave !== 'string' || clave.trim().length === 0) {
      return null
    }
    return { rut: rut.trim(), clave: clave.trim() }
  } catch {
    return null
  }
}

function requireEnvString(
  env: AppEnv['Bindings'],
  key: keyof Env,
): string | null {
  const value = env[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }
  return value.trim()
}

function parsePositiveInt(value: string | null, label: string): number | { error: string } {
  if (value === null) {
    return { error: `${label} is not configured` }
  }
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) {
    return { error: `${label} must be a non-negative integer` }
  }
  return n
}

function localityErrorMessage(
  role: string,
  city: string,
  province: string,
  reason: 'not_found' | 'unmatched' | 'invalid_input',
): string {
  if (reason === 'invalid_input') {
    return `${role} address requires city (commune) and province (region code)`
  }
  if (reason === 'unmatched') {
    return `Starken does not service ${role} commune "${city}" in region "${province}"`
  }
  return `No Starken city code for ${role} commune "${city}" in region "${province}"`
}

function resolveAddressCodigoCiudad(
  address: FulfillmentAddress | undefined,
  role: string,
): { ok: true; codigoCiudad: number } | { ok: false; status: number; message: string } {
  const lookup = resolveCodigoCiudad(address?.city, address?.province)
  if (!lookup.ok) {
    const city = address?.city ?? ''
    const province = address?.province ?? ''
    const status = lookup.reason === 'invalid_input' ? 400 : 422
    return {
      ok: false,
      status,
      message: localityErrorMessage(role, city, province, lookup.reason),
    }
  }
  return { ok: true, codigoCiudad: lookup.codigoCiudad }
}

function readRutCliente(data: Record<string, unknown>): string {
  const raw = data.rut_cliente
  if (typeof raw === 'string') {
    return raw.trim()
  }
  return ''
}

/** Round CLP shipping quotes up to the next 100 (e.g. 5760 → 5800). */
function roundStarkenAmountUpToHundred(amount: number): number {
  if (!Number.isFinite(amount)) {
    return amount
  }
  return Math.ceil(amount / 100) * 100
}

function extractAmountFromTarifasResponse(body: unknown): number | null {
  const candidates: number[] = []

  function collectNumbers(value: unknown, depth: number): void {
    if (depth > 6 || value === null || value === undefined) {
      return
    }
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      candidates.push(value)
      return
    }
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (/^\d+(\.\d+)?$/.test(trimmed)) {
        const n = Number(trimmed)
        if (Number.isFinite(n) && n > 0) {
          candidates.push(n)
        }
      }
      return
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        collectNumbers(entry, depth + 1)
      }
      return
    }
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>
      const preferredKeys = [
        'valorFlete',
        'valorTarifa',
        'tarifa',
        'monto',
        'total',
        'valorTotal',
        'importe',
        'precio',
      ]
      for (const key of preferredKeys) {
        const field = record[key]
        if (typeof field === 'number' && Number.isFinite(field) && field > 0) {
          candidates.push(field)
        }
        if (typeof field === 'string') {
          const n = Number(field)
          if (Number.isFinite(n) && n > 0) {
            candidates.push(n)
          }
        }
      }
      for (const entry of Object.values(record)) {
        collectNumbers(entry, depth + 1)
      }
    }
  }

  collectNumbers(body, 0)

  if (candidates.length === 0) {
    return null
  }

  return Math.round(Math.max(...candidates))
}

function starkenErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'string' && body.trim().length > 0) {
    return body.trim().slice(0, 500)
  }
  if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
    const record = body as Record<string, unknown>
    for (const key of ['mensaje', 'message', 'error', 'descripcion', 'description']) {
      const value = record[key]
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim().slice(0, 500)
      }
    }
  }
  return fallback
}

export async function fetchStarkenPrice(
  env: AppEnv['Bindings'],
  basicAuth: string,
  _optionData: Record<string, unknown>,
  data: Record<string, unknown>,
  context: CalculatePriceContext,
): Promise<StarkenPriceResult> {
  const credentials = parseStarkenCredentials(basicAuth)
  if (credentials === null) {
    return {
      ok: false,
      status: 503,
      message: 'STARKEN_BASIC_AUTH must be JSON with rut and clave',
    }
  }

  const cuentaCorriente = requireEnvString(env, 'STARKEN_CUENTA_CORRIENTE')
  const cuentaCorrienteDV = requireEnvString(env, 'STARKEN_CUENTA_CORRIENTE_DV')
  const codigoAgenciaOrigenRaw = requireEnvString(env, 'STARKEN_CODIGO_AGENCIA_ORIGEN')

  if (cuentaCorriente === null || cuentaCorrienteDV === null || codigoAgenciaOrigenRaw === null) {
    return {
      ok: false,
      status: 503,
      message: 'Starken account and origin agency vars are not configured',
    }
  }

  const codigoAgenciaOrigenParsed = parsePositiveInt(
    codigoAgenciaOrigenRaw,
    'STARKEN_CODIGO_AGENCIA_ORIGEN',
  )
  if (typeof codigoAgenciaOrigenParsed === 'object') {
    return { ok: false, status: 503, message: codigoAgenciaOrigenParsed.error }
  }

  const shippingAddress = context.shipping_address
  const destination = resolveAddressCodigoCiudad(shippingAddress, 'Destination')
  if (!destination.ok) {
    return { ok: false, status: destination.status, message: destination.message }
  }

  let codigoCiudadOrigen: number
  if (context.from_location?.address !== undefined) {
    const origin = resolveAddressCodigoCiudad(
      context.from_location.address,
      'Origin',
    )
    if (!origin.ok) {
      return { ok: false, status: origin.status, message: origin.message }
    }
    codigoCiudadOrigen = origin.codigoCiudad
  } else {
    const codigoCiudadOrigenRaw = requireEnvString(env, 'STARKEN_CODIGO_CIUDAD_ORIGEN')
    const parsed = parsePositiveInt(
      codigoCiudadOrigenRaw,
      'STARKEN_CODIGO_CIUDAD_ORIGEN',
    )
    if (typeof parsed === 'object') {
      return { ok: false, status: 503, message: parsed.error }
    }
    if (parsed === 0) {
      return {
        ok: false,
        status: 503,
        message: 'STARKEN_CODIGO_CIUDAD_ORIGEN must be greater than zero',
      }
    }
    codigoCiudadOrigen = parsed
  }

  const parcelResult = buildStarkenParcelFromItems(context.items)
  if (!parcelResult.ok) {
    return { ok: false, status: 422, message: parcelResult.message }
  }

  const requestBody: ConsultarTarifasBody = {
    codigoCiudadOrigen,
    codigoCiudadDestino: destination.codigoCiudad,
    codigoAgenciaOrigen: codigoAgenciaOrigenParsed,
    codigoAgenciaDestino: 0,
    alto: parcelResult.parcel.alto,
    ancho: parcelResult.parcel.ancho,
    largo: parcelResult.parcel.largo,
    kilos: parcelResult.parcel.kilos,
    cuentaCorriente,
    cuentaCorrienteDV,
    rutCliente: readRutCliente(data),
  }

  let response: Response
  try {
    response = await fetch(STARKEN_TARIFAS_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        rut: credentials.rut,
        clave: credentials.clave,
      },
      body: JSON.stringify(requestBody),
    })
  } catch {
    return { ok: false, status: 502, message: 'Starken consultarTarifas request failed' }
  }

  const responseText = await response.text()
  let responseJson: unknown = null
  if (responseText.length > 0) {
    try {
      responseJson = JSON.parse(responseText) as unknown
    } catch {
      responseJson = responseText
    }
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 422 : 502,
      message: starkenErrorMessage(
        responseJson,
        `Starken consultarTarifas returned HTTP ${response.status}`,
      ),
    }
  }

  const amount = extractAmountFromTarifasResponse(responseJson)
  if (amount === null) {
    return {
      ok: false,
      status: 502,
      message: 'Could not read shipping amount from Starken response',
    }
  }

  const currency =
    typeof context.currency_code === 'string' && context.currency_code.length > 0
      ? context.currency_code
      : 'clp'

  return {
    ok: true,
    price: {
      calculated_amount: roundStarkenAmountUpToHundred(amount),
      is_calculated_price_tax_inclusive: true,
    },
    currency_code: currency,
  }
}