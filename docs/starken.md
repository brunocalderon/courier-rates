# Starken pricing

Starken **labels** are documented in courier-labels (`impresionByOrdenFlete`). **Pricing** uses `consultarTarifas` on the REST services host.

## Worker endpoint

| Item | Value |
|------|--------|
| URL | `POST /starken/calculate` (or `POST /api/calculate` with `"courier": "starken"`) |
| Auth | `Authorization: Bearer <API_BEARER_TOKEN>` |

Medusa v2 calls a fulfillment provider’s `calculatePrice(optionData, data, context)`. A Starken integration POSTs that same trio to courier-prices (see [medusajs-shipping-api-contract.md](./medusajs-shipping-api-contract.md)). Map a successful Worker body to Medusa’s `CalculatedShippingOptionPrice` using `calculated_amount` and `is_calculated_price_tax_inclusive`.

Weights and dimensions on line items are **grams** and **millimeters** (Medusa catalog units). The Worker converts to Starken **kilos** and **centimeters**.

Chile checkout addresses: put the **commune** in `shipping_address.city` and the **region ISO code** in `shipping_address.province` (e.g. `Providencia` + `cl-rm`), matching [starken_medusa_localities.csv](./starken_medusa_localities.csv).

### Example: Medusa checkout → `POST /starken/calculate`

Typical calculated-shipping call when the cart ships from the default warehouse (Wrangler `STARKEN_CODIGO_CIUDAD_ORIGEN` / `STARKEN_CODIGO_AGENCIA_ORIGEN`; no `from_location` in context):

```bash
curl -sS -X POST 'http://localhost:8787/starken/calculate' \
  -H 'Authorization: Bearer YOUR_API_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "optionData": {
      "id": "starken_standard",
      "carrier_id": "starken",
      "carrier_service_code": "standard"
    },
    "data": {},
    "context": {
      "id": "cart_01ABC",
      "currency_code": "clp",
      "region_id": "reg_chile",
      "customer_id": "cus_01ABC",
      "shipping_address": {
        "address_1": "Avenida Providencia 1500",
        "city": "Providencia",
        "province": "cl-rm",
        "country_code": "cl"
      },
      "items": [
        {
          "id": "cali_01ABC",
          "variant_id": "variant_01ABC",
          "quantity": 1,
          "variant": {
            "sku": "OPT-EXAMPLE",
            "weight": 1000,
            "length": 260,
            "width": 230,
            "height": 90
          }
        }
      ]
    }
  }'
```

### Example: Medusa context with stock location origin

When Medusa passes `from_location`, origin `codigoCiudadOrigen` is resolved from that address (CSV lookup) instead of `STARKEN_CODIGO_CIUDAD_ORIGEN`:

```bash
curl -sS -X POST 'http://localhost:8787/starken/calculate' \
  -H 'Authorization: Bearer YOUR_API_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "optionData": {},
    "data": {},
    "context": {
      "currency_code": "clp",
      "from_location": {
        "id": "sloc_warehouse",
        "name": "Optima HQ",
        "address": {
          "address_1": "Santa Rosa",
          "city": "Santiago",
          "province": "cl-rm",
          "country_code": "cl"
        }
      },
      "shipping_address": {
        "address_1": "Avenida Providencia 1500",
        "city": "Providencia",
        "province": "cl-rm",
        "country_code": "cl"
      },
      "items": [
        {
          "quantity": 3,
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
  }'
```

### Example: unified Medusa entry `POST /api/calculate`

Same Medusa payload with `courier` set (one HTTP entry for multi-carrier fulfillment modules):

```bash
curl -sS -X POST 'http://localhost:8787/api/calculate' \
  -H 'Authorization: Bearer YOUR_API_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "courier": "starken",
    "optionData": {},
    "data": {},
    "context": {
      "currency_code": "clp",
      "shipping_address": {
        "city": "La Serena",
        "province": "cl-co",
        "country_code": "cl"
      },
      "items": [
        {
          "quantity": 2,
          "variant": {
            "weight": 500,
            "length": 150,
            "width": 120,
            "height": 80
          }
        }
      ]
    }
  }'
```

### Example: optional customer RUT on `data`

Forwarded to Starken as `rutCliente` when present:

```bash
curl -sS -X POST 'http://localhost:8787/starken/calculate' \
  -H 'Authorization: Bearer YOUR_API_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "optionData": {},
    "data": {
      "rut_cliente": "12345678-9"
    },
    "context": {
      "currency_code": "clp",
      "shipping_address": {
        "city": "Providencia",
        "province": "cl-rm",
        "country_code": "cl"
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
  }'
```

### Example: deployed Worker

Replace the host; secrets and vars come from Cloudflare, not the curl:

```bash
curl -sS -X POST 'https://YOUR-WORKER.workers.dev/starken/calculate' \
  -H 'Authorization: Bearer YOUR_API_TOKEN' \
  -H 'Content-Type: application/json' \
  -d @- <<'EOF'
{
  "optionData": {},
  "data": {},
  "context": {
    "currency_code": "clp",
    "shipping_address": {
      "city": "Providencia",
      "province": "cl-rm",
      "country_code": "cl"
    },
    "items": [
      {
        "quantity": 1,
        "variant": {
          "weight": 1000,
          "length": 260,
          "width": 230,
          "height": 90
        }
      }
    ]
  }
}
EOF
```

### Example: success response (map to Medusa)

HTTP **200** — echoes `optionData` carrier fields; no `message` on success:

```json
{
  "status": "success",
  "carrier_id": "starken",
  "carrier_service_code": "standard",
  "calculated_amount": 11900,
  "is_calculated_price_tax_inclusive": true,
  "currency_code": "clp"
}
```

(`calculated_amount` comes from Starken `listaTarifas[].costoTotal` — e.g. 11830 rounded **up** to 11900 CLP.)

In the fulfillment provider:

```typescript
return {
  calculated_amount: body.calculated_amount,
  is_calculated_price_tax_inclusive: body.is_calculated_price_tax_inclusive,
}
```

### Example: error response (unmapped commune)

HTTP **422** when the destination commune is not in the CSV or `matched` is false:

```json
{
  "status": "error",
  "carrier_id": "starken",
  "carrier_service_code": "standard",
  "calculated_amount": 0,
  "is_calculated_price_tax_inclusive": false,
  "currency_code": "clp",
  "message": "Starken does not service Destination commune \"Ollagüe\" in region \"cl-an\""
}
```

### Wrangler vars (non-secret)

Set in [wrangler.jsonc](../wrangler.jsonc) (override per environment as needed):

| Var | Purpose |
| --- | --- |
| `STARKEN_CUENTA_CORRIENTE` | `cuentaCorriente` |
| `STARKEN_CUENTA_CORRIENTE_DV` | `cuentaCorrienteDV` |
| `STARKEN_CODIGO_CIUDAD_ORIGEN` | `codigoCiudadOrigen` when `context.from_location` is absent (e.g. `1` for Santiago RM) |
| `STARKEN_CODIGO_AGENCIA_ORIGEN` | `codigoAgenciaOrigen` (e.g. `1197`) |

### Secret `STARKEN_BASIC_AUTH`

JSON string (not Base64 Basic auth):

```json
{"rut":"YOUR_STARKEN_RUT","clave":"YOUR_STARKEN_CLAVE"}
```

Sent to Starken as HTTP headers `rut` and `clave`.

## Commune → Starken city code

Mapping table: [starken_medusa_localities.csv](./starken_medusa_localities.csv). Regenerate the Worker index after CSV changes:

```bash
npm run generate:starken-localities
```

Lookup key: Medusa `shipping_address.city` (Chile **commune** name) + `shipping_address.province` (region ISO, e.g. `cl-rm`). Example: Providencia + `cl-rm` → `codigoCiudadDestino` **1**.

Unmatched communes (no Starken service) return HTTP **422**.

## Provider API

| Item | Value |
|------|--------|
| Base URL | `https://restservices.starken.cl` |
| Endpoint | `POST /apiprd/starkenservices/rest/consultarTarifas` |
| Auth | HTTP headers `rut` and `clave` |
| Content type | `application/json` |

### Request body (`consultarTarifas`)

| Field | Type | Notes |
|-------|------|--------|
| `codigoCiudadOrigen` | number | Starken city code for origin |
| `codigoCiudadDestino` | number | Starken city code for destination |
| `codigoAgenciaOrigen` | number | Origin agency code (`STARKEN_CODIGO_AGENCIA_ORIGEN`) |
| `codigoAgenciaDestino` | number | Destination agency code (`0` if not branch-specific) |
| `alto` | number | Height (cm) |
| `ancho` | number | Width (cm) |
| `largo` | number | Length (cm) |
| `kilos` | number | Weight (kg) |
| `cuentaCorriente` | string | Current account number |
| `cuentaCorrienteDV` | string | Current account check digit |
| `rutCliente` | string | Optional; from request `data.rut_cliente` or empty |

### Map Medusa `context` → Starken request

| Medusa / Worker field | Starken field | Notes |
|----------------------|---------------|--------|
| `context.from_location.address` | `codigoCiudadOrigen` | CSV lookup on city + province |
| `STARKEN_CODIGO_CIUDAD_ORIGEN` | `codigoCiudadOrigen` | Wrangler var when no `from_location` |
| `STARKEN_CODIGO_AGENCIA_ORIGEN` | `codigoAgenciaOrigen` | Wrangler var |
| `context.shipping_address` | `codigoCiudadDestino`, `codigoAgenciaDestino` | CSV lookup; agency `0` |
| `context.items` | `alto`, `ancho`, `largo`, `kilos` | Total weight; max dimensions per axis (single bulto) |
| Wrangler vars | `cuentaCorriente`, `cuentaCorrienteDV` | Account |
| `data.rut_cliente` | `rutCliente` | Optional |
| `optionData.carrier_service_code` or `optionData.id` | — | Selects a row from Starken `listaTarifas` (see below). `id` values like `starken_standard` map to service code `standard`. |

### Map Starken response → Medusa price

| Worker field | Notes |
|--------------|--------|
| `calculated_amount` | Matching `listaTarifas[].costoTotal`, rounded **up** to the next 100 CLP (11830 → 11900) |
| `is_calculated_price_tax_inclusive` | `true` (CLP quotes) |
| `currency_code` | From `context.currency_code`, default `clp` |

When `optionData.carrier_service_code` or `optionData.id` is set, the Worker picks one `listaTarifas` row instead of comparing all quotes (`carrier_service_code` takes precedence; `starken_<code>` ids strip the `starken_` prefix):

| `carrier_service_code` | `tipoEntrega.codigoTipoEntrega` | `tipoServicio.codigoTipoServicio` | Starken delivery |
|------------------------|---------------------------------|-----------------------------------|------------------|
| `standard` | `2` | `0` | DOMICILIO, NORMAL |

If neither field is set but `listaTarifas` is present, the Worker falls back to the largest `costoTotal` in the list. Unknown service codes or no matching row return HTTP **422**.

### Provider `curl` example

```bash
curl --location 'https://restservices.starken.cl/apiprd/starkenservices/rest/consultarTarifas' \
  --header 'rut: YOUR_STARKEN_RUT' \
  --header 'clave: YOUR_STARKEN_CLAVE' \
  --header 'Accept: application/json' \
  --header 'Content-Type: application/json' \
  --data '{
    "codigoCiudadOrigen": 1,
    "codigoCiudadDestino": 121,
    "codigoAgenciaDestino": 0,
    "codigoAgenciaOrigen": 1197,
    "alto": 26,
    "ancho": 23,
    "largo": 9,
    "kilos": 1,
    "cuentaCorriente": "776460",
    "cuentaCorrienteDV": "0",
    "rutCliente": ""
  }'
```

### Example: `consultarTarifas` response

HTTP **200** from Starken (representative success body):

```json
{
  "type": "consultarCoberturaRespuesta",
  "codigoRespuesta": 1,
  "mensajeRespuesta": "Busqueda exitosa.",
  "listaTarifas": [
    {
      "costoTotal": 11830.0,
      "diasEntrega": 2,
      "tipoEntrega": {
        "codigoTipoEntrega": 1,
        "descripcionTipoEntrega": "AGENCIA"
      },
      "tipoServicio": {
        "codigoTipoServicio": 0,
        "descripcionTipoServicio": "NORMAL"
      }
    },
    {
      "costoTotal": 11830.0,
      "diasEntrega": 2,
      "tipoEntrega": {
        "codigoTipoEntrega": 2,
        "descripcionTipoEntrega": "DOMICILIO"
      },
      "tipoServicio": {
        "codigoTipoServicio": 0,
        "descripcionTipoServicio": "NORMAL"
      }
    }
  ]
}
```

| Field | Notes |
|-------|--------|
| `type` | `consultarCoberturaRespuesta` |
| `codigoRespuesta` | `1` = success (confirm other codes with Starken) |
| `mensajeRespuesta` | Human-readable status |
| `listaTarifas` | One row per delivery option |
| `listaTarifas[].costoTotal` | Quote in CLP (Worker source for `calculated_amount`) |
| `listaTarifas[].diasEntrega` | Estimated delivery days |
| `listaTarifas[].tipoEntrega` | AGENCIA (`codigoTipoEntrega` 1) or DOMICILIO (2), etc. |
| `listaTarifas[].tipoServicio` | e.g. NORMAL (`codigoTipoServicio` 0) |