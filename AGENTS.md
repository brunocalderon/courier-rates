# AGENTS.md

A [Hono](https://hono.dev) v5 app on Cloudflare Workers. Default export: `src/index.ts` (`main` in `wrangler.jsonc`). Courier pricing HTTP API with shared JSON shape across carriers, aligned with Medusa v2 `CalculatedShippingOptionPrice`.

## Required skills

**You must** read and apply the matching skill (`SKILL.md` at the path below) before implementing or advising in that area. Do not skip them or substitute ad-hoc workflows.

| Skill | Path | Apply when |
|-------|------|------------|
| **cloudflare** | `~/.agents/skills/cloudflare/SKILL.md` | Cloudflare products, architecture, or platform docs. **This repo is Wrangler-only** — do not use `cf` CLI / `cloudflare.config.ts` unless the user requests migration. |
| **workers-best-practices** | `~/.agents/skills/workers-best-practices/SKILL.md` | Any Worker code change or review: bindings, `Env`, streaming, secrets, observability, anti-patterns. |
| **wrangler** | `~/.agents/skills/wrangler/SKILL.md` | `wrangler.jsonc`, deploy, secrets, generated types, and Wrangler CLI for this project. |
| **hono** | `~/.agents/skills/hono/SKILL.md` | Hono routes, middleware, handlers, validation; **must** verify with Hono CLI (`npx hono request … --runtime workerd`), not `wrangler dev`. |
| **git-commit** | `~/.agents/skills/git-commit/SKILL.md` | **Every** git commit the user requests or you create with approval — [Conventional Commits](https://www.conventionalcommits.org/) only; see [Git commits](#git-commits). |

## Run

Use npm unless the repo has another lockfile.

- `npm install`
- `npm run dev` — `wrangler dev` (for humans; do not start it to check agent work)
- `npm run build` — `wrangler deploy --dry-run --outdir dist`
- `npm run deploy` — `wrangler deploy`
- `npm run typecheck` — `wrangler types && tsc`

## Cloudflare (Wrangler)

- This project uses **Wrangler only** (`wrangler.jsonc`). There is no `cloudflare.config.ts` and no `cf` CLI.
- Bindings and vars live in `wrangler.jsonc`. After changes, run `npm run typecheck` (regenerates `worker-configuration.d.ts`) and use `AppEnv` from `src/lib/env.ts` (`Bindings: Env`); do not hand-write binding types.
- Secrets in `.env` (local) / `wrangler secret put` or `npm run release:secrets`: `API_BEARER_TOKEN` (this Worker’s `Authorization: Bearer` gate), `STARKEN_BASIC_AUTH`, `TREPAN_API_TOKEN`. Never commit `.env`. Do not use `.dev.vars` alongside `.env`.
- Protected routes require `Authorization: Bearer <API_BEARER_TOKEN>`. Public: `GET /`, `GET /api/health`. Hono CLI: `-H 'Authorization: Bearer …'`.
- Observability (logs/traces) is enabled in `wrangler.jsonc` with `nodejs_compat`.

## Hono CLI

Run `npx hono --help` first. Prefer Hono CLI over a dev server for route checks.

- `npx hono routes --runtime workerd`
- `npx hono request /path --runtime workerd` — entry comes from `wrangler.jsonc` `main`; local secrets load from `.env`

Hono v5 error handler: `app.onError(async (c, next) => { const err = c.error; ... })`.

## Git commits

Follow the **git-commit** skill in the table above end-to-end. Never commit `.env` or other secrets.

## Docs

Hono: fetch https://hono.dev/llms.txt, then pages with `Accept: text/markdown`.

Courier integration: [docs/](./docs/).

Cloudflare Workers / Wrangler: https://developers.cloudflare.com/llms.txt (same markdown header).

Medusa calculated shipping: https://docs.medusajs.com/resources/references/types/types/types.CalculatedShippingOptionPrice

## Learned User Preferences

- Use a **Wrangler-only** toolchain for this repo (not the Cloudflare `cf` CLI or `cloudflare.config.ts`).
- Courier endpoints must return a shared JSON shape across carriers: success echoes `optionData` (`carrier_id`, `carrier_service_code`) plus price fields (no `message`); errors add `message`.
- For agent verification, use **Hono CLI with `--runtime workerd`**, not `wrangler dev`.

## Learned Workspace Facts

- **Starken** — `POST /starken/calculate` (`src/routes/starken.ts`) and `POST /starken/frontend/calculate` (`src/routes/starken-frontend.ts`, JSON `comuna` + `weight` kg, default parcel 26×23×9 cm, `standard` service): both call `fetchStarkenPrice` → `consultarTarifas` in `src/lib/starken.ts`; net `costoTotal` × `STARKEN_IVA_MULTIPLIER` (Wrangler var, default `1.19`) then round up to next 100 CLP; `rutCliente` always `""`; `STARKEN_BASIC_AUTH` is JSON `rut`/`clave`; communes via `docs/chile_starken_localities.csv` → `starken-localities.generated.ts`, frontend resolves with `resolveCodigoCiudadByComuna` in `src/lib/starken-localities.ts`.
- **Trepan** — `POST /trepan/calculate` (`src/routes/trepan.ts`): static rates in `src/lib/trepan.ts` from `docs/chile_trepan_static_rates.csv` → `trepan-rates.generated.ts` (20 kg box break); `TREPAN_API_TOKEN` (required secret, unused for static pricing).
- **Medusa entry** — `POST /api/calculate` (`src/routes/api.ts`): body includes `courier`; dispatch via `src/lib/fetch-courier-rate.ts`.
- JSON envelope: `src/lib/courier-rate-response.ts`. Input types: `src/lib/medusa-types.ts`.
- Also: `GET /api`, `GET /api/health`, `GET /`.