#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# ---------------------------------------------------------------------------
# Load .env.prod if present (values are NOT exported to the shell by default,
# docker compose will read the file itself via --env-file)
# ---------------------------------------------------------------------------
ENV_FILE="$ROOT/.env.prod"
ENV_FILE_ARG=()
if [[ -f "$ENV_FILE" ]]; then
  echo "Loading environment from .env.prod"
  set -a
  # shellcheck source=/dev/null
  source "$ENV_FILE"
  set +a
  ENV_FILE_ARG=(--env-file "$ENV_FILE")
fi

# ---------------------------------------------------------------------------
# Validate required environment variables
# ---------------------------------------------------------------------------
required_vars=(
  DATABASE_URL
  GCS_QUARANTINE_BUCKET
  GCS_PUBLIC_BUCKET
)

missing=()
for var in "${required_vars[@]}"; do
  if [[ -z "${!var:-}" ]]; then
    missing+=("$var")
  fi
done

if [[ ${#missing[@]} -gt 0 ]]; then
  echo "ERROR: The following required environment variables are not set:"
  printf '  - %s\n' "${missing[@]}"
  echo ""
  echo "Set them in the environment or create a .env.prod file at the project root."
  exit 1
fi

# ---------------------------------------------------------------------------
# GCS authentication
# If GOOGLE_APPLICATION_CREDENTIALS is set, the file must exist
# ---------------------------------------------------------------------------
if [[ -n "${GOOGLE_APPLICATION_CREDENTIALS:-}" ]]; then
  if [[ ! -f "$GOOGLE_APPLICATION_CREDENTIALS" ]]; then
    echo "ERROR: GOOGLE_APPLICATION_CREDENTIALS is set but file does not exist:"
    echo "  $GOOGLE_APPLICATION_CREDENTIALS"
    exit 1
  fi
fi

echo "Starting image moderation system (production)..."
echo "  Storage:    GCS (quarantine=${GCS_QUARANTINE_BUCKET}, public=${GCS_PUBLIC_BUCKET})"
echo "  Moderation: mock (replace with real API when ready)"
echo "  Database:   ${DATABASE_URL%%@*}@..."
echo ""

docker compose \
  -f docker-compose.prod.yml \
  "${ENV_FILE_ARG[@]}" \
  up --build "$@"
