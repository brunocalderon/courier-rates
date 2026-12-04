# MedusaJS v2 — Shipping Rate API Contract

## 1. Scope

This document specifies Medusa's native fulfillment-provider contract for calculated shipping prices and a proposed HTTP contract for an external courier-rate service.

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
    "id": "standard",
    "carrier": "blue-express",
    "service_code": "standard"
  },
  "data": {
    "quote_id": "quote_123"
  },
  "context": {
    "id": "cart_123",
    "currency_code": "clp",
    "region_id": "reg_123",
    "customer_id": "cus_123",
    "sales_channel_id": "sc_123",
    "from_location": {
      "id": "sloc_123",
      "name": "Optima HQ",
      "address": {
        "address_1": "Santa Rosa",
        "city": "Santiago",
        "province": "RM",
        "country_code": "cl"
      }
    },
    "shipping_address": {
      "address_1": "Avenida Providencia 1500",
      "city": "Providencia",
      "province": "RM",
      "country_code": "cl"
    },
    "items": [
      {
        "id": "cali_123",
        "variant_id": "variant_123",
        "quantity": 3,
        "unit_price": 10000,
        "variant": {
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

## 4. Proposed external courier-rate HTTP contract

This section is an Optima integration design, not a Medusa-defined standard. A provider adapter constructs this request from the three native arguments.

```http
POST /v1/rates
Content-Type: application/json
Authorization: Bearer <server_side_api_token>
```

### 4.1. Request body

```json
{
  "currency_code": "clp",
  "carrier": "blue-express",
  "service_code": "standard",
  "origin": {
    "country_code": "cl",
    "region_code": "cl-rm",
    "city": "Santiago",
    "address_1": "Santa Rosa"
  },
  "destination": {
    "country_code": "cl",
    "region_code": "cl-rm",
    "city": "Providencia",
    "address_1": "Avenida Providencia 1500"
  },
  "items": [
    {
      "sku": "OPTCDPM1K",
      "quantity": 3,
      "weight_g": 1000,
      "length_mm": 200,
      "width_mm": 100,
      "height_mm": 100,
      "unit_value": 10000
    }
  ],
  "context": {
    "cart_id": "cart_123",
    "customer_id": "cus_123",
    "sales_channel_id": "sc_123"
  }
}
```

Weights and dimensions are per unit, not per line. The proposed units are grams and millimeters. The adapter must verify and convert the actual units used by the product catalog. `unit_value` is in the request currency. Optional context identifiers should be omitted when unavailable or unnecessary. Region codes must be normalized by the adapter; `cl-rm` is a proposed canonical value, not a Medusa default.

### 4.2. Successful response — HTTP 200

```json
{
  "id": "quote_123",
  "carrier": "blue-express",
  "service_code": "standard",
  "currency_code": "clp",
  "amount": 4500,
  "tax_inclusive": true,
  "estimated_delivery": {
    "min_days": 1,
    "max_days": 2
  },
  "expires_at": "2026-12-04T16:00:00Z"
}
```

The essential response fields for price mapping are `currency_code`, `amount`, and `tax_inclusive`. Quote identifiers, expiry and delivery estimates are additional proposed integration fields. Medusa does not automatically persist them through the two-field pricing response.

### 4.3. Response mapping

```typescript
// After validating the external response's amount, currency and tax flag:
return {
  calculated_amount: quote.amount,
  is_calculated_price_tax_inclusive: quote.tax_inclusive,
}
```

### 4.4. Proposed error response — HTTP 422

```json
{
  "error": {
    "code": "SERVICE_UNAVAILABLE_FOR_DESTINATION",
    "message": "The selected service does not cover this destination."
  }
}
```

Use appropriate non-2xx responses for invalid requests, authentication failures and upstream failures. The provider should reject unavailable, invalid or expired rates, and handle timeouts explicitly.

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
