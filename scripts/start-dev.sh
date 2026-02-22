#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "Starting image moderation system (development)..."
echo "  Storage:    in-memory"
echo "  Moderation: in-memory (always APPROVED)"
echo "  Database:   postgres (local container)"
echo ""

docker compose up --build "$@"
