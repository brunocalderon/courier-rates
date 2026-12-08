# Trepan (Cadios / Optima) pricing

> **Status:** Implemented with **static** commune rates bundled in the Worker (no live Cadios quote API).

Trepan **labels** use `GET /api/v1/shipments/{shipment_code}` on `https://cargo.cadios.app` (see courier-labels `docs/trepan.md`). **Pricing** in this Worker reads [`chile_trepan_static_rates.csv`](./chile_trepan_static_rates.csv) (generated into `src/lib/trepan-rates.generated.ts`).

## Rate rules

| Rule | Value |
|------|--------|
| Lookup key | `shipping_address.city` (commune) + `shipping_address.province` (region ISO, e.g. `cl-rm`) |
| Price column | CLP **per box** for that commune |
| Box weight break | **20 kg** per box (ceil: 1–20 kg → 1 box, 21–40 kg → 2 boxes, …) |
| Weight input | Sum of line items: `weight` (grams) × `quantity` on each item or variant |
| Tax | `is_calculated_price_tax_inclusive: true` (CLP) |

The CSV `weight_break_kg` column reflects the import template (23); billing uses **20 kg** boxes in code (`TREPAN_BOX_WEIGHT_KG`).

Regenerate after CSV changes:

```bash
npm run generate:trepan-rates
```

## Worker endpoint

| Item | Value |
|------|--------|
| URL | `POST /trepan/calculate` (or `POST /api/calculate` with `"courier": "trepan"`) |
| Auth | `Authorization: Bearer <API_BEARER_TOKEN>` |
| Worker secret | `TREPAN_API_TOKEN` must be set (reserved for future Cadios APIs; static pricing does not call Cadios) |

### Request example (courier-rates)

```bash
curl -X POST 'http://localhost:8787/trepan/calculate' \
  --header 'Authorization: Bearer YOUR_API_TOKEN' \
  --header 'Content-Type: application/json' \
  --data '{
    "optionData": { "carrier_id": "trepan", "carrier_service_code": "standard" },
    "data": {},
    "context": {
      "currency_code": "clp",
      "shipping_address": {
        "country_code": "cl",
        "province": "cl-rm",
        "city": "Providencia"
      },
      "items": [
        { "quantity": 2, "variant": { "weight": 6000 } }
      ]
    }
  }'
```

Example: 12 kg total → 1 box × 3600 = **3600** CLP for Providencia. 25 kg → 2 boxes × 3600 = **7200** CLP.

### Success response shape

Same envelope as other couriers: `status: "success"`, `calculated_amount`, `is_calculated_price_tax_inclusive`, `currency_code`, echoed `optionData` carrier fields.

## Medusa mapping

| Medusa / Worker field | Trepan logic |
|----------------------|--------------|
| `context.shipping_address.city` | Commune name (must match CSV `city`) |
| `context.shipping_address.province` | Region code (`cl-rm`; `rm` normalized to `cl-rm`) |
| `context.items` | Total weight → box count at 20 kg |
| `optionData` | Echoed only; no service matrix yet |