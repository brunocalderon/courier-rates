---
name: Starken calculate endpoint
overview: "Replace the Starken 501 stub by implementing `fetchStarkenPrice`: validate Medusa `context`, resolve `codigoCiudad` via the localities CSV, call `consultarTarifas` with JSON credentials from `STARKEN_BASIC_AUTH`, and return the existing courier price envelope."
todos:
  - id: wrangler-vars
    content: Add Starken Wrangler vars + regenerate types; wire env through fetch-courier-price
    status: completed
  - id: localities
    content: Implement starken-localities.ts loading starken_medusa_localities.csv with normalized lookup
    status: completed
  - id: parcel-map
    content: Aggregate items (g/mm → kg/cm) and map addresses to consultarTarifas body
    status: completed
  - id: starken-fetch
    content: Parse JSON credentials, call consultarTarifas, map response to CalculatedShippingOptionPrice
    status: completed
  - id: docs-verify
    content: Update starken.md/.env.example/README; typecheck + Hono CLI fixtures (+ live sample if creds available)
    status: completed
isProject: false
---

# Implement Starken Medusa → consultarTarifas pricing

## Current state

The Worker already exposes the Medusa-shaped HTTP surface described in [docs/medusajs-shipping-api-contract.md](docs/medusajs-shipping-api-contract.md):

- `POST /starken/calculate` and `POST /api/calculate` with `"courier": "starken"`
- Body: `{ optionData?, data?, context }` via [`parseCalculateRequestBody`](src/lib/validate-calculate-request.ts)
- Response envelope: [`courier-price-response.ts`](src/lib/courier-price-response.ts) (`status`, `calculated_amount`, `is_calculated_price_tax_inclusive`, `currency_code`, `message`)

[`fetchStarkenPrice`](src/lib/starken.ts) still returns **501**. All new work is in Starken mapping + upstream HTTP + configuration—not new routes.

```mermaid
sequenceDiagram
  participant Medusa as MedusaProvider
  participant Worker as courier_prices
  participant CSV as starken_localities
  participant Starken as consultarTarifas

  Medusa->>Worker: POST /starken/calculate
  Worker->>Worker: Validate context + parcel
  Worker->>CSV: city + province to codigoCiudad
  Worker->>Starken: POST consultarTarifas rut/clave
  Starken-->>Worker: tariff JSON
  Worker-->>Medusa: success envelope
```

## Configuration (your choices)

**Credentials** — `STARKEN_BASIC_AUTH` secret holds JSON: `{"rut":"…","clave":"…"}`. Parse in a small helper; on invalid JSON return **503** with a clear message (no secrets in logs).

**Fixed Starken fields** — add non-secret **Wrangler `vars`** in [wrangler.jsonc](wrangler.jsonc) (names illustrative; use values from your Starken contract / [docs/starken.md](docs/starken.md) curl example):

| Var | Maps to |
| --- | --- |
| `STARKEN_CUENTA_CORRIENTE` | `cuentaCorriente` |
| `STARKEN_CUENTA_CORRIENTE_DV` | `cuentaCorrienteDV` |
| `STARKEN_CODIGO_AGENCIA_ORIGEN` | `codigoAgenciaOrigen` |
| `STARKEN_ORIGIN_CITY` | Default origin commune when `context.from_location` is absent |
| `STARKEN_ORIGIN_PROVINCE` | Default origin region (e.g. `cl-rm`) |

After editing `wrangler.jsonc`, run `npm run typecheck` so [`worker-configuration.d.ts`](worker-configuration.d.ts) and [`AppEnv`](src/lib/env.ts) include the new bindings. Pass `env` into `fetchStarkenPrice` from [`fetch-courier-price.ts`](src/lib/fetch-courier-price.ts) (signature change).

Update [.env.example](.env.example) and [README.md](README.md) / [docs/starken.md](docs/starken.md): pricing auth = JSON rut/clave (labels Worker may still use Basic elsewhere).

## Locality mapping ([docs/starken_medusa_localities.csv](docs/starken_medusa_localities.csv))

Add [`src/lib/starken-localities.ts`](src/lib/starken-localities.ts):

1. **Load at module init** — import CSV as a raw string (esbuild `?raw` or a one-time build script that emits a small `.ts` map; prefer **raw import** to keep a single source file).
2. **Parse** header `commune.name`, `region.iso_code`, `codigoCiudad`, `matched`.
3. **Index** `Map` key: `normalize(commune.name) + '|' + normalize(region.iso_code)` where normalize = trim, NFC, case-fold, strip diacritics (so `Ollagüe` / `OLLAGUE` behave consistently).
4. **Region alias** — accept Medusa `province` as `cl-rm`; ignore legacy `RM` only if you see it in real traffic (optional alias table).
5. **Lookup API** — `resolveCodigoCiudad(city, province) → number | null`; if row missing, `matched=false`, or `codigoCiudad` empty → **422** with message naming commune + region (four known unmatched communes in CSV).

Medusa Chile addresses use **commune in `city`** and **region code in `province`** ([medusajs-optima `customers-admin-api.md`](file:///Users/bruno/Code/medusajs-optima/docs/customers-admin-api.md)); match CSV `commune.name` + `region.iso_code`, not `nombreCiudad` alone (e.g. Providencia → `codigoCiudad` **1**, same as Santiago).

**Destination / origin:**

- **Destino:** `context.shipping_address.city` + `province` → `codigoCiudadDestino`; `codigoAgenciaDestino`: **0** (per docs).
- **Origen:** `context.from_location.address` when present; else `STARKEN_ORIGIN_*` vars.

## Parcel dimensions and weight

Align with contract §4.1 (grams / millimeters on items) and Starken (kg / cm):

| Input | Rule |
| --- | --- |
| Weight | Per line: `(item.variant?.weight ?? item.weight) * quantity`; sum grams → `kilos` (÷ 1000, sensible minimum e.g. 0.1 kg if Starken rejects 0). |
| Dimensions | Per line take `variant` or top-level `length`/`width`/`height` (mm) → cm (÷ 10); across lines use **max** per axis (single-bulto heuristic; document in `starken.md`). |
| Missing data | **422** — do not invent weights/dimensions (contract §5). |

## Upstream HTTP ([docs/starken.md](docs/starken.md))

Implement in [`src/lib/starken.ts`](src/lib/starken.ts) (optionally split `starken-consultar-tarifas.ts` if the file grows):

- `POST https://restservices.starken.cl/apiprd/starkenservices/rest/consultarTarifas`
- Headers: `Content-Type: application/json`, `Accept: application/json`, `rut`, `clave`
- JSON body from mapped fields + `rutCliente: ""` unless `data.rut_cliente` is added later

**Response → Medusa price** (docs still mark fields TBD):

- On deploy/implement, capture **one real JSON body** (redacted) and define a typed parser.
- Likely pattern: top-level or first element monetary field in CLP; set `is_calculated_price_tax_inclusive: true` for CLP Starken quotes unless the live payload indicates otherwise.
- HTTP non-OK or Starken error payload → **502/422** with sanitized `message`.
- Success → `{ calculated_amount, is_calculated_price_tax_inclusive }` and `currency_code: context.currency_code ?? 'clp'`.

## Validation errors (HTTP + envelope)

| Condition | HTTP |
| --- | --- |
| Missing/invalid `shipping_address` city or province | 400 |
| Unmapped / unmatched commune | 422 |
| Missing items or zero total weight / dimensions | 422 |
| Missing/invalid `STARKEN_BASIC_AUTH` JSON | 503 |
| Missing required Wrangler vars | 503 |
| Starken timeout / upstream failure | 502 |

## Verification

Per [AGENTS.md](AGENTS.md):

- `npm run typecheck`
- Hono CLI (not `wrangler dev`):
  - `npx hono request /api/health --runtime workerd`
  - `npx hono request POST /starken/calculate --runtime workerd -H 'Authorization: Bearer …' -d '<fixture>'`
- Fixtures: Santiago → Providencia (`cl-rm`) with sample variant weights; unmatched commune (expect 422).
- With real secrets in `.env`, one live quote to lock response parsing; update [docs/starken.md](docs/starken.md) response table when confirmed.

## Files to touch

| File | Change |
| --- | --- |
| [wrangler.jsonc](wrangler.jsonc) | `vars` for Starken account / origin defaults |
| [src/lib/fetch-courier-price.ts](src/lib/fetch-courier-price.ts) | Pass `env` to Starken |
| [src/lib/starken.ts](src/lib/starken.ts) | Full implementation |
| `src/lib/starken-localities.ts` (new) | CSV → lookup |
| `src/lib/starken-parcel.ts` (new, optional) | Weight/dimension aggregation |
| [docs/starken.md](docs/starken.md), [.env.example](.env.example), [README.md](README.md) | Auth + vars + mapping notes |

**Out of scope:** Trepan stub, Medusa fulfillment provider module in another repo, `/v1/rates` alternate contract (native `optionData`/`context` already supported).