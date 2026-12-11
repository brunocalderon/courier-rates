import { starkenLocalityRows } from './starken-localities.generated'

export type LocalityLookupResult =
  | { ok: true; codigoCiudad: number }
  | { ok: false; reason: 'not_found' | 'unmatched' | 'invalid_input' }

type LocalityRow = {
  communeName: string
  regionIso: string
  codigoCiudad: number
  matched: boolean
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '')
}

export function normalizeLocalityToken(value: string): string {
  return stripDiacritics(value.trim().toLowerCase().normalize('NFC'))
}

function normalizeProvinceCode(province: string): string {
  const normalized = normalizeLocalityToken(province)
  if (normalized === 'rm') {
    return 'cl-rm'
  }
  return province.trim().toLowerCase()
}

function buildLocalityIndex(): Map<string, LocalityRow> {
  const index = new Map<string, LocalityRow>()

  for (const row of starkenLocalityRows) {
    const codigoCiudad =
      row.codigoCiudad !== null && !Number.isNaN(row.codigoCiudad)
        ? row.codigoCiudad
        : Number.NaN

    const key = `${normalizeLocalityToken(row.communeName)}|${normalizeLocalityToken(row.regionIso)}`
    index.set(key, {
      communeName: row.communeName,
      regionIso: row.regionIso,
      codigoCiudad,
      matched: row.matched,
    })
  }

  return index
}

const localityIndex = buildLocalityIndex()

function buildComunaIndex(): Map<string, LocalityRow> {
  const index = new Map<string, LocalityRow>()

  for (const row of starkenLocalityRows) {
    const key = normalizeLocalityToken(row.communeName)
    const codigoCiudad =
      row.codigoCiudad !== null && !Number.isNaN(row.codigoCiudad)
        ? row.codigoCiudad
        : Number.NaN

    index.set(key, {
      communeName: row.communeName,
      regionIso: row.regionIso,
      codigoCiudad,
      matched: row.matched,
    })
  }

  return index
}

const comunaIndex = buildComunaIndex()

export type ComunaLookupResult =
  | {
      ok: true
      codigoCiudad: number
      communeName: string
      regionIso: string
    }
  | { ok: false; reason: 'not_found' | 'unmatched' | 'invalid_input' }

export function resolveCodigoCiudadByComuna(
  comuna: string | null | undefined,
): ComunaLookupResult {
  if (typeof comuna !== 'string' || comuna.trim().length === 0) {
    return { ok: false, reason: 'invalid_input' }
  }

  const row = comunaIndex.get(normalizeLocalityToken(comuna))
  if (row === undefined) {
    return { ok: false, reason: 'not_found' }
  }
  if (!row.matched || Number.isNaN(row.codigoCiudad)) {
    return { ok: false, reason: 'unmatched' }
  }

  return {
    ok: true,
    codigoCiudad: row.codigoCiudad,
    communeName: row.communeName,
    regionIso: row.regionIso,
  }
}

export function resolveCodigoCiudad(
  city: string | null | undefined,
  province: string | null | undefined,
): LocalityLookupResult {
  if (typeof city !== 'string' || city.trim().length === 0) {
    return { ok: false, reason: 'invalid_input' }
  }
  if (typeof province !== 'string' || province.trim().length === 0) {
    return { ok: false, reason: 'invalid_input' }
  }

  const provinceNorm = normalizeProvinceCode(province)
  const key = `${normalizeLocalityToken(city)}|${normalizeLocalityToken(provinceNorm)}`
  const row = localityIndex.get(key)

  if (row === undefined) {
    return { ok: false, reason: 'not_found' }
  }
  if (!row.matched || Number.isNaN(row.codigoCiudad)) {
    return { ok: false, reason: 'unmatched' }
  }

  return { ok: true, codigoCiudad: row.codigoCiudad }
}