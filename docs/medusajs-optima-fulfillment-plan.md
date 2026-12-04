# MedusaJS Optima — courier-prices fulfillment handoff

Partial implementation plan for **medusajs-optima** agents: add a calculated shipping fulfillment provider that quotes **Starken** via the **courier-prices** Cloudflare Worker. This is agent-oriented (checklists + pointers), not a full Medusa spec.

**Contract (do not re-derive):** [medusajs-shipping-api-contract.md](./medusajs-shipping-api-contract.md)  
**Starken / Worker behavior:** [starken.md](./starken.md)

---

## Scope

| In scope (Phase 1) | Out of scope |
| --- | --- |
| Custom fulfillment **module provider** in `medusajs-optima` | Changes in **courier-prices** (Starken pricing is already live) |
| `calculatePrice` → `POST /api/calculate` → `CalculatedShippingOptionPrice` | Labels, tracking, returns — **courier-labels** repo + `createFulfillment` beyond no-op |
| **Starken** calculated option(s) | **Trepan** (Worker returns 501 until documented) |
| **Additive** checkout: keep flat Estándar/Express + Envío por comuna | Replacing commune fixed rates |

---

## Architecture

```mermaid
sequenceDiagram
  participant Store as StoreAPI
  participant Fulfillment as FulfillmentModule
  participant Provider as CourierPricesProvider
  participant Worker as courier_prices_Worker

  Store->>Fulfillment: POST /store/shipping-options/:id/calculate
  Fulfillment->>Provider: calculatePrice(optionData, data, context)
  Provider->>Worker: POST /api/calculate Bearer token
  Note over Provider,Worker: body courier optionData data context
  Worker-->>Provider: status success envelope
  Provider-->>Fulfillment: calculated_amount is_calculated_price_tax_inclusive
  Fulfillment-->>Store: shipping_option.amount
```

Medusa passes through `optionData`, `data`, and `context` from the fulfillment module. The provider adds top-level `courier: "starken"` and forwards the rest unchanged (after optional unit normalization). Map success per [contract §4.3](./medusajs-shipping-api-contract.md#43-response-mapping).

---

## Optima reference paths

Mirror the existing **calculated** provider, but call HTTP instead of the commune rates DB.

| Concern | Path in `medusajs-optima` |
| --- | --- |
| Provider shell | `apps/backend/src/modules/chile-commune-shipping/` — `ModuleProvider(Modules.FULFILLMENT)`, `AbstractFulfillmentProviderService`, `canCalculate`, `getFulfillmentOptions`, `calculatePrice`, noop `createFulfillment` |
| Register providers | `apps/backend/medusa-config.ts` — add a **third** provider; keep `manual` and `chile-commune` |
| Seed shipping options | `apps/backend/src/migration-scripts/initial-data-seed.ts` — `price_type: "calculated"`, `provider_id`, option `data`, Chile `service_zone`, stock-location links |
| Checkout | `docs/store-checkout-api.md`, `docs/chile-commune-shipping-rates.md` |
| Chile addresses | `docs/chile-communes.md` — `city` = commune name, `province` = region address value (`cl-rm`, …) |

**Suggested new module:** `apps/backend/src/modules/courier-prices-shipping/`  
**Suggested `static identifier`:** `courier_prices` (final name is a small product decision below).

### Naming decision (optional)

| Choice | `medusa-config.ts` provider `id` | Stored `provider_id` example |
| --- | --- | --- |
| Recommended | `courier-prices` | `fp_courier_prices_courier-prices` |
| Alternative | `courier` | `fp_courier_prices_courier` |

Medusa builds fulfillment provider IDs as `fp_{static identifier}_{config id}` (see commune: `fp_chile_commune_shipping_chile-commune` in `initial-data-seed.ts`).

---

## Prerequisites

1. **courier-prices** reachable from the Medusa backend (local `http://localhost:8787` or deployed Worker URL).
2. **Bearer token** matching Worker secret `API_BEARER_TOKEN`.
3. **Optima environment** (suggested names; wire in `medusa-config.ts` provider `options`, not shipping `data`):

   | Variable | Purpose |
   | --- | --- |
   | `COURIER_PRICES_URL` | Base URL, no trailing slash (e.g. `https://courier-prices.example.workers.dev`) |
   | `COURIER_PRICES_API_TOKEN` | Same value as Worker `API_BEARER_TOKEN` |

4. **Stock location** linked to the new fulfillment provider and existing fulfillment set (same pattern as `CHILE_COMMUNE_SHIPPING_PROVIDER_ID` links in seed).
5. **Catalog:** shippable variants need weight and dimensions; the Worker rejects quotes without parcel data ([`src/lib/starken-parcel.ts`](../src/lib/starken-parcel.ts)).

---

## Physical units (blocking verification)

**courier-prices** treats line-item `variant.weight` as **grams** and `length` / `width` / `height` as **millimeters** ([starken.md](./starken.md), [contract §4.1](./medusajs-shipping-api-contract.md#41-request-body)).

Medusa product docs often describe **kilograms** for `variant.weight`. Do **not** assume pass-through from `calculatePrice` context until verified on Optima’s catalog.

**Proof task (required before production):** integration-test or log `context.items` for a known SKU and confirm values match grams/mm (e.g. 1 kg product → `1000` in the POST body). If the catalog stores kg, normalize in the provider before calling the Worker (`weight_g = weight_kg * 1000`; confirm dimension units explicitly).

---

## Phase 1 — Provider module

- [ ] Add `apps/backend/src/modules/courier-prices-shipping/index.ts` (`ModuleProvider(Modules.FULFILLMENT)`).
- [ ] Service extends `AbstractFulfillmentProviderService` with `static identifier = "courier_prices"`.
- [ ] Constructor reads `options` from config: `{ baseUrl: string, apiToken: string }` (injected via `medusa-config.ts`).
- [ ] `getFulfillmentOptions()` — e.g. `{ id: "starken_standard", name: "Starken estándar" }` (must align with shipping option `data.id` if used).
- [ ] `canCalculate()` → `true`.
- [ ] `validateOption()` / `validateFulfillmentData()` — pass-through `{}` / input `data` unless quote IDs are added in Phase 2.
- [ ] `calculatePrice(optionData, data, context)`:
  - Validate Chile shipping address (reuse commune provider patterns: `chile-commune-shipping/service.ts` + `isChileCountry` / `isCompleteChileAddress` if shared).
  - Build body: `{ courier: "starken", optionData, data, context: normalizedContext }`.
  - `POST ${baseUrl}/api/calculate` with `Authorization: Bearer ${apiToken}`, `Content-Type: application/json`, timeout ~10–15s.
  - HTTP 200 and `status === "success"` → return only `{ calculated_amount, is_calculated_price_tax_inclusive }`.
  - Otherwise → `MedusaError` (`INVALID_DATA` when Worker `message` describes user/checkout issues; `UNEXPECTED_STATE` for transport/parse failures).
- [ ] Private `fetchCourierPrice()` — single place for fetch, JSON parse, envelope validation, error mapping.
- [ ] `createFulfillment()` / `cancelFulfillment()` — `{ data: {}, labels: [] }` (pricing-only); document future **courier-labels** integration.

**Do not** add fulfillment-module `dependencies` for HTTP-only quoting; credentials stay in provider `options`.

Register in `medusa-config.ts`:

```typescript
{
  resolve: "./src/modules/courier-prices-shipping",
  id: "courier-prices",
  options: {
    baseUrl: process.env.COURIER_PRICES_URL,
    apiToken: process.env.COURIER_PRICES_API_TOKEN,
  },
},
```

---

## Phase 1 — Shipping options and seed

- [ ] Constant e.g. `COURIER_PRICES_SHIPPING_PROVIDER_ID = "fp_courier_prices_courier-prices"`.
- [ ] `link.create` stock location ↔ new `fulfillment_provider_id` (alongside manual and commune).
- [ ] Add calculated option **Envío Starken** (additive — do not remove Estándar, Express, or Envío por comuna):

  | Field | Value |
  | --- | --- |
  | `price_type` | `calculated` |
  | `provider_id` | `fp_courier_prices_courier-prices` |
  | `data` | `{ "id": "starken_standard", "carrier_id": "starken", "carrier_service_code": "standard" }` |
  | `service_zone_id` / `shipping_profile_id` | Same as existing Chile seed options |
  | Rules | `enabled_in_store` / `is_return` consistent with seed |

- [ ] Re-run / migrate: `cd apps/backend && pnpm medusa db:migrate` when seed script changes (fresh DB or follow Optima migration-script conventions).

---

## Phase 1 — Verification

- [ ] **Integration test** under `apps/backend/integration-tests/http/` (pattern: `integration-tests/http/carts/admin-carts.spec.ts`): cart with Chile address → list options → `POST /store/shipping-options/:id/calculate`. Prefer **mocking `global.fetch`** to return a success envelope; avoid requiring live Worker in CI.
- [ ] **Manual** against local stack:
  1. `GET /store/shipping-options?cart_id=…`
  2. `POST /store/shipping-options/{starken_option_id}/calculate` with `{ "cart_id": "…" }`
  3. `POST /store/carts/{id}/shipping-methods` with `{ "option_id": "…" }`  
  Use Providencia + `cl-rm`; compare amounts with [starken.md](./starken.md) curl to `POST /api/calculate`.
- [ ] **Worker-only check** (courier-prices repo): `npx hono request /api/calculate --runtime workerd` with Bearer header ([AGENTS.md](../AGENTS.md)).

**Storefront UX:** If calculate fails, omit or hide the Starken option (same guidance as commune rates in `docs/chile-commune-shipping-rates.md`); customers keep manual / commune choices.

---

## Phase 2+ (not Phase 1)

- Trepan when Worker pricing is live (`courier: "trepan"`).
- Persist quote metadata in shipping method `data` via `validateFulfillmentData` if rates expire.
- `createFulfillment` → **courier-labels** for label purchase and tracking.
- Admin toggles for carrier options; multiple Starken service codes as separate calculated options.

---

## Deliverables in medusajs-optima (after implementation)

Add **`docs/courier-prices-shipping.md`** (env vars, provider ID, option codes, checkout notes) and index it in **`docs/README.md`**. This handoff stays in **courier-prices** as the cross-repo entry point.

---

## Agent checklist

| Step | Action |
| --- | --- |
| Skills | Load `building-with-medusa`; use Medusa fulfillment provider integration guide for method signatures |
| Read | [medusajs-shipping-api-contract.md](./medusajs-shipping-api-contract.md), [starken.md](./starken.md) |
| Dev | Optima: `pnpm dev` ( :9000 ); `pnpm test:integration:http` |
| Secrets | Never commit tokens; document `.env.template` keys only |

---

## Related repos

| Repo | Role |
| --- | --- |
| **courier-prices** | Rate quotes (`POST /api/calculate`, `POST /starken/calculate`) |
| **courier-labels** | Label ZPL / fulfillment execution (future Phase 2+) |
| **medusajs-optima** | Fulfillment provider + shipping options + checkout |