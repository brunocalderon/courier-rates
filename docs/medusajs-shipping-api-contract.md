# MedusaJS v2 — Shipping Rate API Contract

## 1. Scope

This document specifies Medusa's native fulfillment-provider contract for calculated shipping prices and the HTTP contract used by **courier-prices** (the external rate service).

Medusa does not impose an HTTP API on couriers. A custom fulfillment provider adapts its native TypeScript interface to the external service. The shipping option must use `price_type: "calculated"`.

## 2. Native fulfillment provider contract

```typescript
import type {
  CalculateShippingOptionPriceDTO,
  CalculatedShippingOptionPrice,
} from "@medusajs/framework/types"

// Method on a subclass of AbstractFulfillmentProviderService
async calculatePrice(
  optionData: CalculateShippingOptionPriceDTO["optionData"],
  data: CalculateShippingOptionPriceDTO["data"],
  context: CalculateShippingOptionPriceDTO["context"]
): Promise<CalculatedShippingOptionPrice>
```

The fulfillment module's `CalculateShippingOptionPriceDTO` also carries `id` (shipping option ID) and `provider_id` (fulfillment provider ID). These are not separate positional arguments to the provider method.

| Argument | Type / source | Purpose |
| --- | --- | --- |
| `optionData` | `Record<string, unknown>` | Shipping option's stored `data`; carrier and service configuration. |
| `data` | `Record<string, unknown>` | Shipping method-specific data, including custom values supplied by the client. |
| `context` | `CalculateShippingOptionPriceDTO["context"]` | Checkout and pricing context, including origin, destination and items. |

The documented context combines `CartPropsForFulfillment`, optional `from_location` (`StockLocationDTO`), `CalculatedRMAShippingContext`, and additional keys. Use the installed Medusa package's types as the authoritative full schema.

### 2.1. Example input

The following JSON envelope represents the three method arguments for readability; it is not a native HTTP request. It is an illustrative subset, not an exhaustive or guaranteed context schema. `optionData` and `data` keys are provider-defined.

```json
{
  "optionData": {
    "carrier_id": "starken",
    "carrier_service_code": "standard"
  },
  "data": {},
  "context": {
    "currency_code": "clp",
    "from_location": {
      "id": "sloc_123",
      "name": "Optima HQ",
      "address": {
        "address_1": "Avenida Santa Rosa 1000",
        "city": "Santiago",
        "province": "cl-rm",
        "country_code": "cl",
        "postal_code": null
      }
    },
    "shipping_address": {
      "address_1": "Avenida Providencia 1500",
      "address_2": null,
      "city": "Providencia",
      "province": "cl-rm",
      "country_code": "cl",
      "postal_code": null
    },
    "items": [
      {
        "id": "cali_123",
        "variant_id": "variant_123",
        "quantity": 3,
        "variant": {
          "id": "variant_123",
          "sku": "OPTCDPM1K",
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

### 2.2. Expected provider response

```json
{
  "calculated_amount": 4500,
  "is_calculated_price_tax_inclusive": true
}
```

| Field | Meaning |
| --- | --- |
| `calculated_amount` | Monetary amount in the checkout currency; for CLP, `4500` means CLP 4,500. |
| `is_calculated_price_tax_inclusive` | Whether applicable taxes are already included in the returned amount. |

Return one price for the requested shipping option, not an array of carrier rates. Currency is taken from the pricing context rather than returned in this object. Do not return zero to represent an unavailable quote: zero is a valid free-shipping price. If a price cannot be resolved, throw an appropriate error instead.

## 3. Native Store API

These are Medusa-facing checkout endpoints, not courier-facing endpoints.

### 3.1. List eligible options

```http
GET /store/shipping-options?cart_id=cart_123
```

### 3.2. Calculate one shipping option

```http
POST /store/shipping-options/so_123/calculate
Content-Type: application/json
x-publishable-api-key: <publishable_api_key>
```

```json
{
  "cart_id": "cart_123",
  "data": {
    "quote_id": "quote_123"
  }
}
```

The optional `data` object is provider-specific. Medusa resolves the cart context and invokes the provider. The response contains a `shipping_option` object with the resolved price. An illustrative partial response is:

```json
{
  "shipping_option": {
    "id": "so_123",
    "name": "Standard Shipping",
    "price_type": "calculated",
    "amount": 4500
  }
}
```

The full Store API response contains additional fields; refer to the Store API reference for the schema.

### 3.3. Select shipping method

```http
POST /store/carts/cart_123/shipping-methods
Content-Type: application/json
x-publishable-api-key: <publishable_api_key>
```

```json
{
  "option_id": "so_123",
  "data": {
    "quote_id": "quote_123"
  }
}
```

The endpoint returns the updated cart. The client cannot set the shipping amount through a native `amount` input.

## 4. Courier-prices HTTP contract

This section is not a Medusa-defined standard. The fulfillment provider POSTs the same three native arguments to **courier-prices** without a separate flattened rate schema.

Per-carrier route:

```http
POST /starken/calculate
Content-Type: application/json
Authorization: Bearer <API_BEARER_TOKEN>
```

Unified multi-carrier route — same body plus top-level `courier`:

```http
POST /api/calculate
Content-Type: application/json
Authorization: Bearer <API_BEARER_TOKEN>
```

### 4.1. Request body

`POST /starken/calculate` accepts `optionData`, `data`, and `context` (same shape as §2.1). For `POST /api/calculate`, add `"courier": "starken"` at the top level.

```json
{
  "optionData": {
    "carrier_id": "starken",
    "carrier_service_code": "standard"
  },
  "data": {},
  "context": {
    "currency_code": "clp",
    "from_location": {
      "id": "sloc_123",
      "name": "Optima HQ",
      "address": {
        "address_1": "Avenida Santa Rosa 1000",
        "city": "Santiago",
        "province": "cl-rm",
        "country_code": "cl",
        "postal_code": null
      }
    },
    "shipping_address": {
      "address_1": "Avenida Providencia 1500",
      "address_2": null,
      "city": "Providencia",
      "province": "cl-rm",
      "country_code": "cl",
      "postal_code": null
    },
    "items": [
      {
        "id": "cali_123",
        "variant_id": "variant_123",
        "quantity": 3,
        "variant": {
          "id": "variant_123",
          "sku": "OPTCDPM1K",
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

`optionData` keys such as `carrier_id`, `carrier_service_code`, and Medusa fulfillment option `id` (e.g. `starken_standard` for Starken) are provider-defined shipping-option metadata. Chile addresses: put the **commune** in `city` and a normalized region ISO code in `province` (e.g. `cl-rm`). Line-item `weight`, `length`, `width`, and `height` on the item or nested `variant` are **grams** and **millimeters** (per unit). Omit optional context fields when unavailable.

### 4.2. Successful response — HTTP 200

Success echoes `optionData` carrier fields (`carrier_id`, `carrier_service_code` when present) plus price fields. Successful bodies omit `message`. Errors use the same carrier fields when available and include `message`:

```json
{
  "status": "success",
  "carrier_id": "starken",
  "carrier_service_code": "standard",
  "calculated_amount": 4500,
  "is_calculated_price_tax_inclusive": true,
  "currency_code": "clp"
}
```

### 4.3. Response mapping

```typescript
// After validating status === "success":
return {
  calculated_amount: body.calculated_amount,
  is_calculated_price_tax_inclusive: body.is_calculated_price_tax_inclusive,
}
```

### 4.4. Error response

HTTP status reflects the failure (e.g. 400, 401, 502). The body uses the same envelope with `status: "error"`:

```json
{
  "status": "error",
  "carrier_id": "starken",
  "carrier_service_code": "standard",
  "calculated_amount": 0,
  "is_calculated_price_tax_inclusive": false,
  "currency_code": "clp",
  "message": "The selected service does not cover this destination."
}
```

Use `message` for operator-facing detail. Handle timeouts and upstream failures explicitly in the provider.

## 5. Implementation constraints

- A calculated shipping option represents one rate. If an external service returns multiple rates, map each service to a predefined option or build a custom discovery endpoint.
- Rate calculation may be invoked repeatedly, including during cart refreshes. Keep quote retrieval safe to retry and avoid purchasing shipping labels during pricing.
- Medusa uses the stored shipping method price at cart completion. Implement final quote validation if the external rate expires or needs revalidation.
- Do not trust client-supplied prices, quote IDs or administrative override flags. Validate them against server-side state and authorization.
- Missing addresses, dimensions or weights must be handled explicitly according to the courier's requirements; do not invent physical measurements.
- Quote metadata can be persisted separately or via the provider's shipping-method data validation workflow. It is not part of the native price return contract.
- This specification covers rate calculation, not shipment creation, cancellation, label generation or tracking.

## 6. References

- [Medusa — CalculateShippingOptionPriceDTO](https://docs.medusajs.com/resources/references/fulfillment/interfaces/fulfillment.CalculateShippingOptionPriceDTO)
- [Medusa — CalculatedShippingOptionPrice](https://docs.medusajs.com/resources/references/fulfillment/types/fulfillment.CalculatedShippingOptionPrice)
- [Medusa — Shipping Options and Calculated Prices](https://docs.medusajs.com/resources/commerce-modules/fulfillment/shipping-option)
- [Medusa — ShipStation Fulfillment Integration](https://docs.medusajs.com/resources/integrations/guides/shipstation)
- [Medusa — Physical and Customs Attributes](https://docs.medusajs.com/resources/commerce-modules/product/physical-customs-attributes)
- [Medusa — Calculate Shipping Option Price Store API](https://docs.medusajs.com/api/store/shipping-options/calculate-shipping-option-price)
- [Medusa — Storefront Shipping Checkout](https://docs.medusajs.com/resources/storefront-development/checkout/shipping)

The examples use illustrative identifiers, addresses, rates and service codes. The native interface was checked against public Medusa documentation, but the examples have not been executed against Optima's deployed Medusa instance or a courier API.
