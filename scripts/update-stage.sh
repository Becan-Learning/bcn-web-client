#!/usr/bin/env bash
# Moves the web client's pin of the Stage engine to a bcn-stage release.
#
#   scripts/update-stage.sh 0.2.0        (or: pnpm update-stage 0.2.0)
#
# Downloads becan-stage-<n>.tgz and becan-player-<n>.tgz of the GitHub Release v<n> of
# Becan-Learning/bcn-stage with your own `gh` login, replaces vendor/ with them, points package.json at
# them, runs pnpm install and refreshes public/stage-fonts/<n>/ (the Stage's own fonts, which the Session screen
# serves itself, in a folder named after the release so a browser never pairs a new engine with old cached
# fonts; the previous release's folder is removed). Then run `pnpm lint && pnpm type-check && pnpm test && pnpm build` and commit vendor/,
# package.json, pnpm-lock.yaml and public/stage-fonts/<n>/ together (ADR 0014).
set -euo pipefail

if [ $# -ne 1 ] || ! [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "usage: scripts/update-stage.sh <release number>   e.g. scripts/update-stage.sh 0.2.0" >&2
  exit 2
fi
n="$1"
repo="Becan-Learning/bcn-stage"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

command -v gh >/dev/null || { echo "the GitHub CLI (gh) is not installed: https://cli.github.com" >&2; exit 1; }
command -v pnpm >/dev/null || { echo "pnpm is not installed (see .nvmrc and package.json packageManager)" >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "downloading $repo v$n ..."
gh release download "v$n" -R "$repo" -D "$tmp" -p "becan-stage-$n.tgz" -p "becan-player-$n.tgz"
for f in "becan-stage-$n.tgz" "becan-player-$n.tgz"; do
  [ -s "$tmp/$f" ] || { echo "release v$n has no $f" >&2; exit 1; }
done

# replace vendor/ only after both files arrived
mkdir -p vendor
find vendor -maxdepth 1 -name '*.tgz' -delete
cp "$tmp/becan-stage-$n.tgz" "$tmp/becan-player-$n.tgz" vendor/

pnpm add "file:vendor/becan-stage-$n.tgz" "file:vendor/becan-player-$n.tgz"

# the Stage's fonts, served from this app's own origin (loadStageFonts in the Session screen) in public/stage-fonts/<n>/.
# The app reads <n> from package.json (src/lib/session/stage-version.ts) and next.config.ts serves the folder as immutable.
rm -rf public/stage-fonts
mkdir -p "public/stage-fonts/$n"
cp node_modules/@becan/stage/dist/fonts/* "public/stage-fonts/$n/"

echo
echo "the web client now pins bcn-stage $n (vendor/, package.json, pnpm-lock.yaml, public/stage-fonts/$n/)"
