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

function readStarkenIvaMultiplier(
  env: AppEnv['Bindings'],
): number | { error: string } {
  const raw =
    requireEnvString(env, 'STARKEN_IVA_MULTIPLIER') ??
    String(DEFAULT_STARKEN_IVA_MULTIPLIER)
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) {
    return { error: 'STARKEN_IVA_MULTIPLIER must be a positive number' }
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

/** Fallback when `STARKEN_IVA_MULTIPLIER` is unset (Chilean IVA on net `costoTotal`). */
const DEFAULT_STARKEN_IVA_MULTIPLIER = 1.19

/** Round CLP shipping quotes up to the next 100 (e.g. 5760 → 5800). */
function roundStarkenAmountUpToHundred(amount: number): number {
  if (!Number.isFinite(amount)) {
    return amount
  }
  return Math.ceil(amount / 100) * 100
}

type StarkenTarifaRow = {
  costoTotal?: unknown
  tipoEntrega?: { codigoTipoEntrega?: unknown }
  tipoServicio?: { codigoTipoServicio?: unknown }
}

type StarkenTarifaFilter = {
  codigoTipoEntrega: number
  codigoTipoServicio: number
}

const STARKEN_OPTION_ID_PREFIX = 'starken_'

function serviceCodeFromOptionId(id: string): string {
  const trimmed = id.trim()
  if (trimmed.startsWith(STARKEN_OPTION_ID_PREFIX)) {
    const suffix = trimmed.slice(STARKEN_OPTION_ID_PREFIX.length)
    if (suffix.length > 0) {
      return suffix
    }
  }
  return trimmed
}

/** Medusa often sends fulfillment option `id` (e.g. `starken_standard`); explicit `carrier_service_code` wins. */
function readCarrierServiceCode(optionData: Record<string, unknown>): string | null {
  const raw = optionData.carrier_service_code
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim()
  }
  const idRaw = optionData.id
  if (typeof idRaw === 'string' && idRaw.trim().length > 0) {
    return serviceCodeFromOptionId(idRaw)
  }
  return null
}

function tarifaFilterForCarrierServiceCode(
  code: string,
): StarkenTarifaFilter | { error: string } {
  switch (code) {
    case 'standard':
      // listaTarifas row: DOMICILIO (codigoTipoEntrega 2) + NORMAL (codigoTipoServicio 0)
      return { codigoTipoEntrega: 2, codigoTipoServicio: 0 }
    default:
      return { error: `Unsupported Starken carrier_service_code "${code}"` }
  }
}

function extractListaTarifas(body: unknown): StarkenTarifaRow[] | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return null
  }
  const lista = (body as Record<string, unknown>).listaTarifas
  if (!Array.isArray(lista)) {
    return null
  }
  return lista as StarkenTarifaRow[]
}

function readPositiveCostoTotal(row: StarkenTarifaRow): number | null {
  const cost = row.costoTotal
  if (typeof cost === 'number' && Number.isFinite(cost) && cost > 0) {
    return cost
  }
  if (typeof cost === 'string') {
    const trimmed = cost.trim()
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed)
      if (Number.isFinite(n) && n > 0) {
        return n
      }
    }
  }
  return null
}

function matchTarifaCostoTotal(
  tarifas: StarkenTarifaRow[],
  filter: StarkenTarifaFilter,
): number | null {
  for (const row of tarifas) {
    const codigoTipoEntrega = row.tipoEntrega?.codigoTipoEntrega
    const codigoTipoServicio = row.tipoServicio?.codigoTipoServicio
    if (
      codigoTipoEntrega === filter.codigoTipoEntrega &&
      codigoTipoServicio === filter.codigoTipoServicio
    ) {
      const cost = readPositiveCostoTotal(row)
      if (cost !== null) {
        return cost
      }
    }
  }
  return null
}

function maxCostoTotalFromLista(tarifas: StarkenTarifaRow[]): number | null {
  let max: number | null = null
  for (const row of tarifas) {
    const cost = readPositiveCostoTotal(row)
    if (cost !== null && (max === null || cost > max)) {
      max = cost
    }
  }
  return max
}

type ResolveStarkenAmountResult =
  | { ok: true; amount: number }
  | { ok: false; message: string }

function resolveStarkenAmount(
  body: unknown,
  optionData: Record<string, unknown>,
): ResolveStarkenAmountResult {
  const listaTarifas = extractListaTarifas(body)
  const serviceCode = readCarrierServiceCode(optionData)

  if (listaTarifas !== null && listaTarifas.length > 0) {
    if (serviceCode !== null) {
      const filterResult = tarifaFilterForCarrierServiceCode(serviceCode)
      if ('error' in filterResult) {
        return { ok: false, message: filterResult.error }
      }
      const amount = matchTarifaCostoTotal(listaTarifas, filterResult)
      if (amount === null) {
        return {
          ok: false,
          message: `No Starken rate for carrier_service_code "${serviceCode}" (tipoEntrega ${filterResult.codigoTipoEntrega}, tipoServicio ${filterResult.codigoTipoServicio})`,
        }
      }
      return { ok: true, amount: Math.round(amount) }
    }

    const maxAmount = maxCostoTotalFromLista(listaTarifas)
    if (maxAmount !== null) {
      return { ok: true, amount: Math.round(maxAmount) }
    }
  }

  const legacyAmount = extractAmountFromTarifasResponse(body)
  if (legacyAmount === null) {
    return { ok: false, message: 'Could not read shipping amount from Starken response' }
  }
  return { ok: true, amount: legacyAmount }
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
        'costoTotal',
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
  optionData: Record<string, unknown>,
  _data: Record<string, unknown>,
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

  const ivaMultiplier = readStarkenIvaMultiplier(env)
  if (typeof ivaMultiplier === 'object') {
    return { ok: false, status: 503, message: ivaMultiplier.error }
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
    rutCliente: '',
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

  const amountResult = resolveStarkenAmount(responseJson, optionData)
  if (!amountResult.ok) {
    return {
      ok: false,
      status: 422,
      message: amountResult.message,
    }
  }

  const currency =
    typeof context.currency_code === 'string' && context.currency_code.length > 0
      ? context.currency_code
      : 'clp'

  return {
    ok: true,
    price: {
      calculated_amount: roundStarkenAmountUpToHundred(
        amountResult.amount * ivaMultiplier,
      ),
      is_calculated_price_tax_inclusive: true,
    },
    currency_code: currency,
  }
}