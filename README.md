# courier-rates

HTTP API that returns **normalized shipping prices** for Medusa v2 calculated shipping options. Each courier is exposed under its own path; responses use one JSON envelope so fulfillment providers can quote checkout the same way everywhere.

Built with [Hono](https://hono.dev) on [Cloudflare Workers](https://developers.cloudflare.com/workers/), configured with [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

## Supported couriers

| Courier | Endpoint | Status |
|---------|----------|--------|
| Starken | `POST /starken/calculate` | Live (`consultarTarifas`) |
| Trepan | `POST /trepan/calculate` | Static commune rates (20 kg boxes); see `docs/trepan.md` |

Unified entry for Medusa: `POST /api/calculate` with `courier` in the body.

Carrier-specific integration details: **[docs/](./docs/)**.

## Request format

Post a body aligned with Medusa fulfillment `calculatePrice` inputs (`optionData`, `data`, `context`):

```json
{
  "courier": "starken",
  "optionData": {},
  "data": {},
  "context": {
    "currency_code": "clp",
    "shipping_address": {
      "country_code": "cl",
      "province": "cl-rm",
      "city": "Santiago"
    },
    "items": [
      {
        "quantity": 1,
        "variant": {
          "weight": 1000,
          "length": 200,
          "width": 100,
          "height": 100
        }
      }
    ]
  }
}
```

## Response format

Successful responses echo `optionData` (`carrier_id`, `carrier_service_code` when sent) and omit `message`:

```json
{
  "status": "success",
  "carrier_id": "starken",
  "carrier_service_code": "standard",
  "calculated_amount": 4990,
  "is_calculated_price_tax_inclusive": false,
  "currency_code": "clp"
}
```

On error, `status` is `"error"`, HTTP status reflects the failure, and **`message`** carries a human-readable explanation. Map a successful body to Medusa’s `CalculatedShippingOptionPrice` using `calculated_amount` and `is_calculated_price_tax_inclusive`.

## Authentication

Protected routes require:

```http
Authorization: Bearer <API_BEARER_TOKEN>
```

Public routes: `GET /`, `GET /api/health`.

## Quick start

```bash
npm install
cp .env.example .env   # fill in secrets (see below)
npm run dev
```

```bash
curl -X POST -H "Authorization: Bearer YOUR_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"courier":"starken","context":{"currency_code":"clp","shipping_address":{"country_code":"cl","province":"cl-rm","city":"Santiago"},"items":[]}}' \
  http://localhost:8787/api/calculate
```

## Configuration

Copy `.env.example` to `.env` (gitignored). Wrangler loads it for `npm run dev` and Hono CLI (`--runtime workerd`). Do not keep a `.dev.vars` file — if it exists, Wrangler ignores `.env`. Set:

| Variable | Purpose |
|----------|---------|
| `API_BEARER_TOKEN` | Bearer token clients use to call this API |
| `STARKEN_BASIC_AUTH` | Starken pricing: JSON `{"rut":"…","clave":"…"}` |
| `TREPAN_API_TOKEN` | Cadios API token (no `Bearer ` prefix) |

Production secrets from `.env`: `npm run release:secrets` (or `bash scripts/release-secrets.sh`). Pass Wrangler flags as needed, e.g. `npm run release:secrets -- --env production`.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Local Worker (`wrangler dev`) |
| `npm run build` | Dry-run bundle to `dist/` |
| `npm run deploy` | Deploy to Cloudflare |
| `npm run release:secrets` | Push secrets from `.env` to the deployed Worker |
| `npm run typecheck` | Regenerate Starken locality index, `wrangler types`, TypeScript |
| `npm run generate:starken-localities` | Regenerate `src/lib/starken-localities.generated.ts` from CSV |
| `npm run generate:trepan-rates` | Regenerate `src/lib/trepan-rates.generated.ts` from CSV |

## Development

- Config: `wrangler.jsonc`
- After changing bindings or secrets, run `npm run typecheck` to refresh `worker-configuration.d.ts`.
- Route checks without a dev server: `npx hono request /path --runtime workerd -H 'Authorization: Bearer …'`

See [AGENTS.md](./AGENTS.md) for agent and contributor conventions.