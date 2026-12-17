#!/usr/bin/env bash
# Compare each pinned image to main, even if several releases skipped that app.
set -euo pipefail
cd "$(dirname "$0")/.."
infra=${1:-../sc-spellbook}
git fetch -q origin main
git -C "$infra" fetch -q origin main
target=$(git rev-parse origin/main)
release=$(git -C "$infra" rev-parse origin/main)
pins=$(git -C "$infra" show "$release:versions/production.env")

needs_build() {
  local key=$1 base status
  shift
  base=$(sed -n "s/^# Frontend source ($key): //p" <<< "$pins")
  if ! [[ $base =~ ^[0-9a-f]{40}$ ]]; then
    echo "Missing or ambiguous source for $key" >&2
    exit 1
  fi
  git diff --quiet "$base" "$target" -- \
    .dockerignore package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json \
    packages .github/actions/build-image "$@" && return 1
  status=$?
  if (( status != 1 )); then exit "$status"; fi
  return 0
}

public=()
if needs_build public apps/barbershop apps/blog/assets i18n.config.ts .github/workflows/build-public-content-images.yml; then
  public+=(barbershop)
fi
if needs_build blog apps/blog apps/barbershop/assets i18n.config.ts .github/workflows/build-public-content-images.yml; then
  public+=(blog)
fi
echo "Frontend $target vs spellbook $release (check that the pinned release succeeded)"
case ${#public[@]} in
  2) echo 'Build public content images: both' ;;
  1) echo "Build public content images: ${public[0]}" ;;
  0) echo 'Skip public content images' ;;
esac
if needs_build admin apps/backoffice .github/workflows/build-backoffice-image.yml; then
  echo 'Build backoffice image'
else
  echo 'Skip backoffice image'
fi
# The shop session tests also read the admin auth utilities and plugin.
if needs_build shop apps/shop i18n.config.ts golar.config.ts .github/workflows/build-shop-image.yml \
  'apps/backoffice/utils/session*.ts' apps/backoffice/plugins/session-sync.client.ts; then
  echo 'Build Shop image'
else
  echo 'Skip Shop image'
fi
