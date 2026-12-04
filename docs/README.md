# Courier pricing integration docs

How to obtain shipping quotes from each supported carrier and map them to this Worker’s Medusa-aligned responses.

| Courier | Document | Provider pricing API |
|---------|----------|----------------------|
| Starken | [starken.md](./starken.md) | `POST …/consultarTarifas` |
| Trepan (Cadios) | [trepan.md](./trepan.md) | **TBD** |

Label printing for the same carriers lives in the sibling **[courier-labels](https://github.com/)** project (ZPL APIs, not quotes).

This Worker exposes a unified JSON API for calculated prices; see each doc for `curl` examples against both the **provider** (once documented) and **courier-prices**.

**courier-prices auth:** set Worker secret `API_BEARER_TOKEN` and send `Authorization: Bearer <token>` on all routes except `GET /` and `GET /api/health`.