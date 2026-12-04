---
name: Medusa fulfillment handoff doc
overview: "Add a partial implementation plan in courier-prices `docs/` for medusajs-optima agents: a Starken-focused, additive fulfillment provider that calls `POST /api/calculate`, aligned with existing Optima patterns and the shipping API contract."
todos:
  - id: draft-handoff-md
    content: Write docs/medusajs-optima-fulfillment-plan.md (architecture, phases, Optima paths, Starken-only additive scope)
    status: completed
  - id: index-readme
    content: Add handoff link to docs/README.md
    status: completed
  - id: cross-links
    content: Link medusajs-shipping-api-contract.md + starken.md; note unit verification and env vars
    status: completed
isProject: false
---

# MedusaJS Optima fulfillment handoff (docs)

## Goal

Create **[docs/medusajs-optima-fulfillment-plan.md](docs/medusajs-optima-fulfillment-plan.md)** — a **partial, agent-oriented plan** (not a full spec) that lets **medusajs-optima** implement calculated Starken rates via the **courier-prices** Worker without re-deriving contracts from scattered files.

Index it from **[docs/README.md](docs/README.md)** under a new row (e.g. “Medusa Optima handoff”).

## Audience and boundaries

| In scope (document + Phase 1 targets) | Out of scope (call out explicitly) |
|--------------------------------------|-------------------------------------|
| Custom fulfillment **module provider** in Optima | Changes inside **courier-prices** (already live for Starken) |
| `calculatePrice` → HTTP → map to `CalculatedShippingOptionPrice` | **Label purchase**, tracking, returns (`createFulfillment` beyond no-op) — **courier-labels** repo |
| One or more **calculated** shipping options for **Starken** | **Trepan** (Worker stub 501) |
| **Additive** checkout: keep flat Estándar/Express + Envío por comuna | Replacing commune fixed rates |

Primary contract reference (link, do not duplicate): **[docs/medusajs-shipping-api-contract.md](docs/medusajs-shipping-api-contract.md)**. Carrier detail: **[docs/starken.md](docs/starken.md)**.

## Architecture (include mermaid in the doc)

```mermaid
sequenceDiagram
  participant Store as StoreAPI
  participant Fulfillment as FulfillmentModule
  participant Provider as CourierPricesProvider
  participant Worker as courier_prices_Worker

  Store->>Fulfillment: POST /store/shipping-options/:id/calculate
  Fulfillment->>Provider: calculatePrice(optionData, data, context)
  Provider->>Worker: POST /api/calculate Bearer token
  Note over Provider,Worker: body: courier, optionData, data, context
  Worker-->>Provider: status success envelope
  Provider-->>Fulfillment: calculated_amount, is_calculated_price_tax_inclusive
  Fulfillment-->>Store: shipping_option.amount
```

## Optima reference patterns (cite paths for agents)

Mirror the existing calculated provider, but swap DB lookup for HTTP:

- **Provider shell**: [`apps/backend/src/modules/chile-commune-shipping/`](file:///Users/bruno/Code/medusajs-optima/apps/backend/src/modules/chile-commune-shipping/) — `ModuleProvider(Modules.FULFILLMENT)`, `AbstractFulfillmentProviderService`, `canCalculate`, `getFulfillmentOptions`, `calculatePrice`, noop `createFulfillment`.
- **Registration**: [`apps/backend/medusa-config.ts`](file:///Users/bruno/Code/medusajs-optima/apps/backend/medusa-config.ts) — add a **third** fulfillment provider (keep `manual` + `chile-commune`). Prefer **no** extra `dependencies` on the fulfillment module unless a follow-up needs injected modules (HTTP-only provider should use `options` from config, not cross-module DI).
- **Shipping option seeding**: [`apps/backend/src/migration-scripts/initial-data-seed.ts`](file:///Users/bruno/Code/medusajs-optima/apps/backend/src/migration-scripts/initial-data-seed.ts) — pattern for `price_type: "calculated"`, `provider_id`, `data`, Chile `service_zone`, stock-location links.
- **Checkout flow**: [`docs/store-checkout-api.md`](file:///Users/bruno/Code/medusajs-optima/docs/store-checkout-api.md), [`docs/chile-commune-shipping-rates.md`](file:///Users/bruno/Code/medusajs-optima/docs/chile-commune-shipping-rates.md) (calculate → add shipping method).
- **Chile addresses** (must match Worker locality lookup): [`docs/chile-communes.md`](file:///Users/bruno/Code/medusajs-optima/docs/chile-communes.md) — `city` = commune name, `province` = `cl-rm` style.

Suggested new module path (document as recommendation, not prescriptive): `apps/backend/src/modules/courier-prices-shipping/` with `static identifier = "courier_prices"` (final name left as a short “decision” subsection).

## Partial plan sections to write

### 1. Prerequisites

- Deployed or local **courier-prices** base URL and `API_BEARER_TOKEN`.
- Optima env (document suggested names): `COURIER_PRICES_URL`, `COURIER_PRICES_API_TOKEN` — wired in `medusa-config.ts` provider `options` (per Medusa fulfillment guide: secrets via config, not persisted in shipping `data`).
- Stock location linked to the new fulfillment provider and fulfillment set (same as commune provider today).
- Catalog: variants that require shipping must have **weight and dimensions** populated; Worker rejects missing parcel data ([`src/lib/starken-parcel.ts`](src/lib/starken-parcel.ts)).

### 2. Physical units (explicit verification step)

Document a **blocking verification** for Optima agents:

- **courier-prices** interprets `context.items[].variant.weight|length|width|height` as **grams / millimeters** ([`docs/starken.md`](docs/starken.md), [`docs/medusajs-shipping-api-contract.md`](docs/medusajs-shipping-api-contract.md)).
- Medusa’s default catalog unit for weight is often documented as **kilograms**; if Optima stores kg, the provider must **normalize context** before POSTing (multiply weight by 1000, confirm dimension units) — do not assume pass-through works until validated on a real cart.

Include a one-line “proof” task: log or integration-test `calculatePrice` input vs a known SKU.

### 3. Phase 1 — Provider module (implementation checklist)

- [ ] Scaffold `ModuleProvider` + service class extending `AbstractFulfillmentProviderService`.
- [ ] `getFulfillmentOptions()` — e.g. `{ id: "starken_standard", name: "Starken estándar" }` (or only seed via Admin; document minimum `id` alignment with shipping option `data`).
- [ ] `canCalculate()` → `true`; `validateOption` / `validateFulfillmentData` — minimal pass-through unless quote IDs are added later.
- [ ] `calculatePrice`:
  - Require Chile shipping address (reuse patterns from [`chile-commune-shipping/service.ts`](file:///Users/bruno/Code/medusajs-optima/apps/backend/src/modules/chile-commune-shipping/service.ts) or shared Chile address helpers if available).
  - `POST ${options.baseUrl}/api/calculate` with JSON `{ courier: "starken", optionData, data, context }` after optional unit normalization.
  - `Authorization: Bearer ${options.apiToken}`.
  - On HTTP 200 + `status === "success"`: return `{ calculated_amount, is_calculated_price_tax_inclusive }` only ([contract §4.3](docs/medusajs-shipping-api-contract.md)).
  - On error envelope or non-2xx: `MedusaError` with `INVALID_DATA` or `UNEXPECTED_STATE` and `message` from Worker when present; set fetch timeout (document e.g. 10–15s).
- [ ] `createFulfillment` / `cancelFulfillment` — empty labels, `{}` data (pricing-only phase); note future **courier-labels** hook-up.

Extract a small private `fetchCourierPrice()` in the service (single place for headers, JSON parse, error mapping).

### 4. Phase 1 — Shipping options and seed

- [ ] Register provider in `medusa-config.ts` (`id`: e.g. `courier-prices`).
- [ ] Link stock location ↔ `fp_courier_prices_courier-prices` (exact ID follows Medusa `fp_{identifier}_{config id}` rule — document formula).
- [ ] Add calculated option(s), e.g. **“Envío Starken”**:
  - `price_type: "calculated"`
  - `optionData` / shipping option `data`: `{ "carrier_id": "starken", "carrier_service_code": "standard" }` (align with Worker examples in [`docs/starken.md`](docs/starken.md))
  - Same Chile `service_zone` and `shipping_profile` as existing options
  - `enabled_in_store` rule consistent with seed
- [ ] **Do not** remove or disable commune / manual options (additive).

### 5. Phase 1 — Verification

- [ ] HTTP integration test under `apps/backend/integration-tests/http/` (follow [`admin-carts.spec.ts`](file:///Users/bruno/Code/medusajs-optima/apps/backend/integration-tests/http/carts/admin-carts.spec.ts) + commune flow): mock **courier-prices** at network layer **or** document opt-in live test with env — prefer **mocked `fetch`** in test to avoid external dependency.
- [ ] Manual: Store flow `GET /store/shipping-options` → `POST .../calculate` → `POST .../shipping-methods` with Providencia + `cl-rm` address ([`docs/starken.md`](docs/starken.md) curl parity).

### 6. Phase 2+ (stub only in handoff)

Short bullets for later agents: Trepan when Worker is live; quote persistence in shipping method `data`; `createFulfillment` → courier-labels; Admin UX for enabling/disabling carrier options; optional storefront copy for failed calculate (same as commune doc: omit option on failure).

### 7. Deliverables in medusajs-optima (reminder for agents)

When implementation lands in Optima, add **`docs/courier-prices-shipping.md`** (HTTP env, option codes, checkout notes) and index in [`docs/README.md`](file:///Users/bruno/Code/medusajs-optima/docs/README.md) — **not** part of this courier-prices PR unless you want a one-line forward link.

### 8. Skills and commands (agent box)

- Load **`building-with-medusa`** + fulfillment MCP guide before coding.
- Optima: `pnpm dev`, `pnpm test:integration:http`, `cd apps/backend && pnpm medusa db:migrate` after seed changes.
- courier-prices validation for agents touching the Worker: `npx hono request /api/calculate --runtime workerd` ([AGENTS.md](AGENTS.md)).

## File edits in this repo

1. **Create** [docs/medusajs-optima-fulfillment-plan.md](docs/medusajs-optima-fulfillment-plan.md) with the sections above (~150–220 lines; concise checklists, links, one architecture diagram).
2. **Update** [docs/README.md](docs/README.md) — table row pointing to the handoff doc and stating it targets **medusajs-optima** agents.

No application code changes in courier-prices for this task.