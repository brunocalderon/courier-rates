# Trepan (Cadios Cargo) pricing

> **Status:** Not implemented in this Worker yet. Fill in the sections below when the Cadios quote API is confirmed.

Trepan **labels** use `GET /api/v1/shipments/{shipment_code}` on `https://cargo.cadios.app` (see courier-labels `docs/trepan.md`). **Pricing** is expected to be a different endpoint.

## Worker endpoint

| Item | Value |
|------|--------|
| URL | `POST /trepan/calculate` (or `POST /api/calculate` with `"courier": "trepan"`) |
| Auth | `Authorization: Bearer <API_BEARER_TOKEN>` |

### Request example (courier-prices)

```bash
curl -X POST 'http://localhost:8787/trepan/calculate' \
  --header 'Authorization: Bearer YOUR_API_TOKEN' \
  --header 'Content-Type: application/json' \
  --data '{
    "optionData": {},
    "data": {},
    "context": {
      "currency_code": "clp",
      "shipping_address": {
        "country_code": "cl",
        "province": "cl-rm",
        "city": "Santiago"
      },
      "items": []
    }
  }'
```

Until implementation lands, the response is **501** with `"status": "error"` and a message pointing here.

## Provider API (TODO)

| Item | Value |
|------|--------|
| Base URL | `https://cargo.cadios.app` (expected) |
| Endpoint | _TBD_ (not `GET /api/v1/shipments/{id}` — that is shipment detail for labels) |
| Auth | Worker secret `TREPAN_API_TOKEN` (`Authorization: Bearer <token>`) |

### Map Medusa `context` → Cadios request

| Medusa / Worker field | Cadios field | Notes |
|----------------------|--------------|--------|
| `context.from_location.address` | _TBD_ | Origin |
| `context.shipping_address` | _TBD_ | Destination comuna / address |
| `context.items` | _TBD_ | Packages / weight |
| `optionData` | _TBD_ | Service level |

### Map Cadios response → Medusa price

| Cadios field | Worker / Medusa field |
|--------------|------------------------|
| _TBD_ | `calculated_amount` |
| _TBD_ | `is_calculated_price_tax_inclusive` |
| _TBD_ | `currency_code` (envelope) |

### Provider `curl` example (TODO)

```bash
# Replace when the Cadios pricing endpoint is documented.
```