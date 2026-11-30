#!/usr/bin/env bash
# Checks that the capability policy (platform/core/capabilities/capabilities.json)
# gives each package exactly the capabilities its shipped code uses and lists
# exactly the network addresses it names, and that every address has a kind
# and a reason. Code that reaches for something new adds it there, which the
# security gate holds for approval.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
POLICY="$ROOT/../../platform/core/capabilities/capabilities.json"
want="$(bun "$ROOT/src/tree-capabilities.ts" | jq -S .)"
have="$(jq -S . "$POLICY")"
failed=0
if [ "$want" != "$have" ]; then
  echo "FAIL: the capability policy differs from the code (< code, > file):"
  diff <(printf '%s\n' "$want") <(printf '%s\n' "$have")
  echo "Regenerate: bun test/security/src/tree-capabilities.ts > capabilities.json.new && mv capabilities.json.new platform/core/capabilities/capabilities.json"
  failed=1
fi

# One row per package and address.
uses='[to_entries[] | .key as $p | (.value.endpoints // {}) | to_entries[] | {name: "\(.key) in \($p)", kind: .value.kind, why: .value.why, anyhost: (.key | test("^[a-z]+://[^/]*\\{\\}"))}]'

unexplained="$(jq -r "$uses"' | .[] | select((.why | test("^\\s*$")) or .kind == "") | .name' "$POLICY")"
if [ -n "$unexplained" ]; then
  echo "FAIL: give each of these a kind (fetched, opened, not-fetched or build-only) and say why it is reached and what it carries:"
  printf '%s\n' "$unexplained" | sed 's/^/  /'
  failed=1
fi

# A fetched address is what the run-time choke point allows, so it has to name
# its host: one built at run time would let the desktop reach anywhere.
wildcard="$(jq -r "$uses"' | .[] | select(.anyhost and .kind == "fetched") | .name' "$POLICY")"
if [ -n "$wildcard" ]; then
  echo "FAIL: a fetched address must name its host; these build it at run time:"
  printf '%s\n' "$wildcard" | sed 's/^/  /'
  failed=1
fi

[ "$failed" = 0 ] && echo "ok: the capability policy matches and explains the $(jq length "$POLICY") packages' code"
exit "$failed"
