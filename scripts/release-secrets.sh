#!/usr/bin/env bash
# Upload Worker secrets from a local .env file (production deploy of secrets).
# wrangler secret bulk creates a new Worker version and deploys it immediately.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"

REQUIRED_SECRETS=(
  API_BEARER_TOKEN
  STARKEN_BASIC_AUTH
  TREPAN_API_TOKEN
)

read_env_var() {
  local key="$1"
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line//[[:space:]]/}" ]] && continue
    if [[ "$line" == "$key="* ]]; then
      printf '%s' "${line#"$key="}"
      return 0
    fi
  done < "$ENV_FILE"
  return 1
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: missing $ENV_FILE (copy from .env.example)" >&2
  exit 1
fi

missing=()
bulk_file="$(mktemp)"
trap 'rm -f "$bulk_file"' EXIT

for key in "${REQUIRED_SECRETS[@]}"; do
  if ! value="$(read_env_var "$key")"; then
    missing+=("$key")
    continue
  fi
  if [[ -z "$value" ]]; then
    missing+=("$key")
    continue
  fi
  printf '%s=%s\n' "$key" "$value" >> "$bulk_file"
done

if ((${#missing[@]} > 0)); then
  echo "error: unset or empty in $ENV_FILE: ${missing[*]}" >&2
  exit 1
fi

echo "Uploading ${#REQUIRED_SECRETS[@]} secrets from $ENV_FILE (wrangler secret bulk)..."
cd "$ROOT"
exec npx wrangler secret bulk "$bulk_file" "$@"