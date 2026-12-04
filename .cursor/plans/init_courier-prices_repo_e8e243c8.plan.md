---
name: Init courier-prices repo
overview: Bootstrap an empty `courier-prices` repository as a Hono-on-Cloudflare Workers HTTP service mirroring [courier-labels](file:///Users/bruno/Code/courier-labels), exposing normalized Medusa v2 calculated-shipping price shapes, with Starken/Trepan integration stubs and provider documentation placeholders.
todos:
  - id: scaffold-tooling
    content: Add package.json, wrangler.jsonc, tsconfig, .gitignore, .env.example, release-secrets.sh, README, AGENTS.md
    status: completed
  - id: core-app
    content: Implement src/index.ts, bearer-auth, env, medusa-types, courier-price-response, fetch-courier-price
    status: completed
  - id: routes-stubs
    content: Add api + starken + trepan POST /calculate routes and 501 stubs in lib/starken.ts & lib/trepan.ts
    status: completed
  - id: docs-placeholders
    content: Add docs/README.md, docs/starken.md, docs/trepan.md with pricing API TODO sections
    status: completed
  - id: verify
    content: npm install, npm run typecheck, hono request smoke tests for health + calculate
    status: completed
isProject: false
---

# Initialize courier-prices (Medusa courier pricing Worker)

## Reference architecture

[courier-labels](file:///Users/bruno/Code/courier-labels) is the template: **Wrangler-only** Cloudflare Worker, **Hono v5**, shared **Bearer auth** (`API_BEARER_TOKEN`), per-courier modules, unified JSON envelope, and [`docs/`](file:///Users/bruno/Code/courier-labels/docs/) for provider APIs.

`courier-prices` differs in domain: **POST body** quotes (cart context) instead of **GET** label-by-id, and responses align with Medusa’s [`CalculatedShippingOptionPrice`](https://docs.medusajs.com/resources/references/types/types/types.CalculatedShippingOptionPrice) (`calculated_amount`, `is_calculated_price_tax_inclusive`).

```mermaid
sequenceDiagram
  participant Medusa as MedusaFulfillmentProvider
  participant Worker as courier_prices_Worker
  participant Starken as StarkenPricingAPI
  participant Trepan as CadiosPricingAPI

  Medusa->>Worker: POST /api/calculate (Bearer)
  Worker->>Worker: Validate body + pick courier
  alt starken
    Worker->>Starken: Quote request (stub 501 until docs)
  else trepan
    Worker->>Trepan: Quote request (stub 501 until docs)
  end
  Worker-->>Medusa: CalculatedShippingOptionPrice or error envelope
```

**Out of scope for this init** (per your choice): Medusa module in `medusajs-optima`; real Starken/Trepan pricing HTTP calls (no specs in courier-labels today).

## Repository scaffold (mirror courier-labels)

Copy and rename the toolchain from [courier-labels/package.json](file:///Users/bruno/Code/courier-labels/package.json), [wrangler.jsonc](file:///Users/bruno/Code/courier-labels/wrangler.jsonc), [tsconfig.json](file:///Users/bruno/Code/courier-labels/tsconfig.json), [.gitignore](file:///Users/bruno/Code/courier-labels/.gitignore), [scripts/release-secrets.sh](file:///Users/bruno/Code/courier-labels/scripts/release-secrets.sh):

| File | Changes |
|------|---------|
| `package.json` | `name`: `courier-prices`; same scripts (`dev`, `build`, `deploy`, `release:secrets`, `typecheck`) |
| `wrangler.jsonc` | `name`: `courier-prices`; drop ZPL `rules`; keep `secrets.required`: `API_BEARER_TOKEN`, `STARKEN_BASIC_AUTH`, `TREPAN_API_TOKEN` (same carrier creds as labels until pricing auth diverges) |
| `.env.example` | Same three secrets with comments tuned for **pricing** |
| `README.md` | Purpose, auth, `POST /api/calculate`, per-courier routes, quick start |
| `AGENTS.md` | Same skill table as labels; workspace facts for prices API and Hono CLI verification |

Run `npm install` and `npm run typecheck` once files exist to generate `worker-configuration.d.ts`.

## Application layout

```
src/
  index.ts                 # App assembly (like labels)
  middleware/bearer-auth.ts
  lib/env.ts
  lib/medusa-types.ts      # Input DTO + output types (no @medusajs/* dep)
  lib/courier-price-response.ts
  lib/fetch-courier-price.ts
  lib/starken.ts           # stub
  lib/trepan.ts            # stub
  routes/api.ts
  routes/starken.ts
  routes/trepan.ts
docs/
  README.md
  starken.md               # pricing API placeholder
  trepan.md                # pricing API placeholder
```

Reuse from labels with minimal edits:

- [`src/middleware/bearer-auth.ts`](file:///Users/bruno/Code/courier-labels/src/middleware/bearer-auth.ts) — public paths: `GET /`, `GET /api/health` only.
- [`src/index.ts`](file:///Users/bruno/Code/courier-labels/src/index.ts) — mount `/api`, `/starken`, `/trepan`; root JSON lists calculate endpoints; same `onError` logging pattern.

**Omit** from labels: `render` route, ZPL templates, Labelary.

## Normalized types and envelopes

**`src/lib/medusa-types.ts`** — hand-written types documented as matching Medusa v2 fulfillment pricing (avoid importing `@medusajs/framework` in the Worker):

- **Input** (`CourierCalculatePriceRequest`): `courier` (`starken` \| `trepan`), `optionData`, `data`, `context` with the fields a Chile quote will need: `shipping_address`, `from_location`, `items` (qty, weight/dimensions when present), `currency_code`, plus index signature for hook-merged context.
- **Medusa output** (`CalculatedShippingOptionPrice`): `calculated_amount: number`, `is_calculated_price_tax_inclusive: boolean`.

**`src/lib/courier-price-response.ts`** — same pattern as [`courier-response.ts`](file:///Users/bruno/Code/courier-labels/src/lib/courier-response.ts):

```ts
// success: status + courier + price fields (+ optional currency_code, metadata)
// error: status "error", courier, message (HTTP status from upstream/validation)
```

`POST /api/calculate` returns the **unified envelope** on both success and error (labels convention). Optionally add response header or nested `medusa` field with bare `CalculatedShippingOptionPrice` for easy mapping in a future Medusa provider — default in README: envelope is canonical; Medusa provider unwraps `calculated_amount` / `is_calculated_price_tax_inclusive` on success.

## Routes

| Route | Method | Role |
|-------|--------|------|
| `/api/health` | GET | Public health |
| `/api/` | GET | Service metadata |
| `/api/calculate` | POST | Main Medusa-oriented entry; body includes `courier` |
| `/starken/calculate` | POST | Same body minus `courier` (fixed `starken`) |
| `/trepan/calculate` | POST | Same body minus `courier` (fixed `trepan`) |

Handler flow:

1. `c.req.json()` with lightweight validation (required `context`, Chile `shipping_address` when courier needs it).
2. [`fetch-courier-price.ts`](file:///Users/bruno/Code/courier-labels/src/lib/fetch-courier-zpl.ts) — switch on `courier`, read secrets from `env`, delegate to `lib/starken.ts` / `lib/trepan.ts`.
3. Map `CourierPriceResult` to envelope + HTTP status.

**Stubs (until docs filled):** `fetchStarkenPrice` / `fetchTrepanPrice` return `{ ok: false, status: 501, message: '… not implemented; see docs/starken.md' }` so the Worker deploys and auth/contract can be tested without blocking checkout wiring later.

## Documentation placeholders

[`docs/README.md`](file:///Users/bruno/Code/courier-labels/docs/README.md) — index table: Starken / Trepan pricing (TBD), link to courier-labels for **label** APIs, document **courier-prices** Bearer auth.

**`docs/starken.md`** — sections to fill: base URL, auth (`STARKEN_BASIC_AUTH`), request fields mapped from Medusa `context` (origin/destination comuna, weight, bultos, service code from `optionData`), response → `calculated_amount` / tax flag, example `curl` to provider and to this Worker.

**`docs/trepan.md`** — same for Cadios (`TREPAN_API_TOKEN`, `https://cargo.cadios.app`); note label API is `GET /api/v1/shipments/{code}` in labels docs; pricing endpoint TBD.

## Verification (after scaffold)

- `npm run typecheck`
- `npx hono request POST /api/calculate --runtime workerd -H 'Authorization: Bearer …' -H 'Content-Type: application/json' -d '{…}'` — expect **501** with error envelope until implementations land
- `npx hono request GET /api/health --runtime workerd` — **200** without auth

## Future Medusa wiring (not in this PR)

A fulfillment provider in Medusa (similar to [`chile-commune-shipping/service.ts`](file:///Users/bruno/Code/medusajs-optima/apps/backend/src/modules/chile-commune-shipping/service.ts)) would call `POST ${COURIER_PRICES_URL}/api/calculate` from `calculatePrice`, passing through `optionData`, `data`, and `context`, and map the Worker success envelope to `CalculatedShippingOptionPrice`.