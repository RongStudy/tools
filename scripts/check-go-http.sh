#!/usr/bin/env bash
set -euo pipefail

launcher=$1
site=$2
work=$(mktemp -d)
"$launcher" -addr 127.0.0.1:0 > "$work/server.log" 2>&1 &
forge_pid=$!
cleanup() {
  local status=$?
  if [[ $status -ne 0 ]]; then
    cat "$work/server.log" >&2
    if [[ -f "$work/headers" ]]; then cat "$work/headers" >&2; fi
  fi
  kill "$forge_pid" 2>/dev/null || true
  wait "$forge_pid" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

base=''
for ((attempt = 0; attempt < 50; attempt++)); do
  base=$(sed -n 's/^Forge: //p' "$work/server.log")
  if [[ -n "$base" ]]; then break; fi
  kill -0 "$forge_pid" 2>/dev/null || break
  sleep 0.1
done
if [[ -z "$base" ]]; then
  echo 'Forge did not start' >&2
  exit 1
fi

curl -fsS --max-time 10 "$base" -o "$work/index.html"
cmp "$site/index.html" "$work/index.html"

entries=("$site"/assets/forge-entry-*.js)
if [[ ${#entries[@]} -ne 1 || ! -f ${entries[0]} ]]; then
  echo 'Expected one built Web entry script' >&2
  exit 1
fi
entry=${entries[0]}
curl -fsS --max-time 10 --compressed -H 'Accept-Encoding: gzip' \
  -D "$work/headers" -o "$work/entry.js" "${base}assets/${entry##*/}"
grep -Eiq '^Content-Encoding: gzip[[:space:]]*$' "$work/headers"
grep -Eiq '^Vary: Accept-Encoding[[:space:]]*$' "$work/headers"
grep -Eiq '^Cache-Control: public, max-age=31536000, immutable[[:space:]]*$' "$work/headers"
cmp "$entry" "$work/entry.js"
