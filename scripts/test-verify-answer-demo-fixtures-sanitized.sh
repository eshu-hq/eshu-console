#!/usr/bin/env bash
#
# test-verify-answer-demo-fixtures-sanitized.sh -- mirror test for
# verify-answer-demo-fixtures-sanitized.sh.
#
# Seeds each scrubber pattern arm in a throwaway repo and pins the target
# list: a forbidden fixture fails in every covered directory, while the
# generic same-shape replacements stay green. All seeded tokens are
# public-safe synthetic examples; no real private identifier is needed to
# prove the gate has teeth.
#
# The wiring check at the end asserts .github/workflows/ci.yml references
# both this mirror and the gate (so a renamed script cannot silently lose
# CI selection) and that package.json exposes both as npm scripts.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
gate="${script_dir}/verify-answer-demo-fixtures-sanitized.sh"
failures=0

tmp_list="$(mktemp)"
cleanup() {
  local d
  while IFS= read -r d; do
    [ -n "$d" ] && rm -rf "$d"
  done <"$tmp_list"
  rm -f "$tmp_list"
}
trap cleanup EXIT

check() {
  # $1 = case name, $2 = expected exit (0|1|2), $3 = actual exit
  if [ "$2" != "$3" ]; then
    printf 'FAIL %s: exit=%s want=%s\n' "$1" "$3" "$2" >&2
    failures=$((failures + 1))
  else
    printf 'ok   %s\n' "$1"
  fi
}

gate_targets() {
  # The gate script's scan targets, one per line, parsed from its targets
  # array so this skeleton cannot drift from the gate: adding a target to
  # the gate without updating this mirror changes the parse output the
  # skeleton is built from, never a hardcoded list. Only lines starting
  # with optional whitespace plus a quote are target lines.
  sed -n '/^targets=(/,/^)/p' "$gate" | rg '^[[:space:]]*"' | rg -o '"[^"]+"' | tr -d '"'
}

new_repo() {
  # A missing target is a gate error (exit 2), never a pass, so every temp
  # repo carries the full target skeleton before seeding. The skeleton is
  # derived from gate_targets, not restated, so coverage and mirror cannot
  # drift apart.
  local dir target
  dir="$(mktemp -d)"
  printf '%s\n' "$dir" >>"$tmp_list"
  while IFS= read -r target; do
    [ -n "$target" ] || continue
    case "$target" in
      *.go)
        mkdir -p "$dir/$(dirname "$target")"
        : >"$dir/$target"
        ;;
      *)
        mkdir -p "$dir/$target"
        ;;
    esac
  done < <(gate_targets)
  # An empty parse (gate format drift) must fail loudly, never seed silently:
  # the src directory target anchors the parse output.
  if [ ! -d "$dir/src" ]; then
    printf 'FAIL skeleton: src missing, gate targets parse changed\n' >&2
    return 1
  fi
  printf '%s\n' "$dir"
}

seed() {
  # $1 = repo, $2 = relative path, rest = content lines.
  local repo="$1" path="$2"
  shift 2
  mkdir -p "$repo/$(dirname "$path")"
  printf '%s\n' "$@" >"$repo/$path"
}

run_gate() {
  # $1 = repo dir. Extra env may be exported by the caller.
  local rc
  set +e
  ESHU_FIXTURE_SCRUBBER_ROOT="$1" bash "$gate" >/dev/null 2>&1
  rc=$?
  set -e
  printf '%s' "$rc"
}

# 1. RED: the api-node- convention name in a covered console fixture.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-node-acme-example",'
check "api-node- name under src is RED" 1 "$(run_gate "$repo")"

# 2. RED: a machine user path in a covered fixture.
repo="$(new_repo)"
seed "$repo" src/e2e/route.test.ts 'url: "http://localhost/@fs/Users/operator/tree/node_modules/vite/env.mjs",'
check "/Users/ path under src is RED" 1 "$(run_gate "$repo")"

# 3. RED: the synthetic private-tenant example token.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "example-private-tenant",'
check "example-private-tenant under src is RED" 1 "$(run_gate "$repo")"

# 4. RED: the synthetic internal-organization example token.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "acme-corp-internal",'
check "acme-corp-internal under src is RED" 1 "$(run_gate "$repo")"

# 5. RED: the TF__XX generic environment-token shape.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "TF__AB token",'
check "TF__XX token under src is RED" 1 "$(run_gate "$repo")"

# 6. RED: the @scope/ package-scope shape.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'dep: "@abc/pkg",'
check "@scope/ package under src is RED" 1 "$(run_gate "$repo")"

# 7. RED: an external denylist entry supplied outside git.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "secret-tenant-xyz-123",'
denylist="$(mktemp)"
printf '%s\n' "$denylist" >>"$tmp_list"
printf '%s\n' '# synthetic denylist for the mirror test' 'secret-tenant-xyz-123' >"$denylist"
check "external denylist token under src is RED" 1 "$(ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="$denylist" run_gate "$repo")"

# 8. GREEN: the same custom token is not flagged when no denylist is set,
# proving the committed gate stays public-safe by default.
check "custom token without denylist is GREEN" 0 "$(run_gate "$repo")"

# 9. Fail closed: a denylist path that is set but unreadable exits 2.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
check "unreadable denylist exits 2" 2 "$(ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="$repo/no-such-denylist.txt" run_gate "$repo")"

# 9b. RED/GREEN: CRLF denylist entries still catch LF source matches, and
# whitespace-only / indented comment lines do not produce false positives.
repo="$(new_repo)"
denylist_crlf="$(mktemp)"
printf '%s\n' "$denylist_crlf" >>"$tmp_list"
printf '   # indented comment\r\n   \t  \r\ncustom-crlf-token\r\n' >"$denylist_crlf"
seed "$repo" src/api/fixture.test.ts $'   \t  label: "example-shop",' '   # indented comment'
check "whitespace-only and CRLF denylist stays GREEN on clean tree" 0 "$(ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="$denylist_crlf" run_gate "$repo")"
seed "$repo" src/api/fixture.test.ts 'label: "custom-crlf-token",'
check "CRLF denylist entry catches LF source match" 1 "$(ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="$denylist_crlf" run_gate "$repo")"

# 9c. Relative script invocation works when caller cwd differs from $ROOT
# (proves SCRIPT_DIR is captured before cd "$ROOT"; $repo has no scripts/lib).
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
rel_script_green_rc=0
(cd "$script_dir" && ESHU_FIXTURE_SCRUBBER_ROOT="$repo" bash ./verify-answer-demo-fixtures-sanitized.sh >/dev/null 2>&1) || rel_script_green_rc=$?
check "relative script invocation stays GREEN on clean tree" 0 "$rel_script_green_rc"
seed "$repo" src/api/fixture.test.ts 'label: "example-private-tenant",'
rel_script_red_rc=0
(cd "$script_dir" && ESHU_FIXTURE_SCRUBBER_ROOT="$repo" bash ./verify-answer-demo-fixtures-sanitized.sh >/dev/null 2>&1) || rel_script_red_rc=$?
check "relative script invocation catches lib pattern" 1 "$rel_script_red_rc"

# 9d. Relative ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE path (zero .. segments)
# resolves against caller cwd != $ROOT (proves CALLER_PWD is captured before
# cd "$ROOT" without POSIX ../ root-clamping aliasing).
repo="$(new_repo)"
caller_dir="$(mktemp -d)"
printf '%s\n' "$caller_dir" >>"$tmp_list"
printf 'custom-rel-token\n' >"$caller_dir/rel-denylist.txt"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
rel_deny_green_rc=0
(cd "$caller_dir" && ESHU_FIXTURE_SCRUBBER_ROOT="$repo" ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="rel-denylist.txt" bash "$gate" >/dev/null 2>&1) || rel_deny_green_rc=$?
check "relative denylist path from caller cwd stays GREEN on clean tree" 0 "$rel_deny_green_rc"
seed "$repo" src/api/fixture.test.ts 'label: "custom-rel-token",'
rel_deny_red_rc=0
(cd "$caller_dir" && ESHU_FIXTURE_SCRUBBER_ROOT="$repo" ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE="rel-denylist.txt" bash "$gate" >/dev/null 2>&1) || rel_deny_red_rc=$?
check "relative denylist path from caller cwd catches match" 1 "$rel_deny_red_rc"

# 10. RED: the diagnostic names the offending path.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-node-acme-example",'
set +e
out="$(ESHU_FIXTURE_SCRUBBER_ROOT="$repo" bash "$gate" 2>&1)"
rc=$?
set -e
check "offending-path diagnostic run is RED" 1 "$rc"
case "$out" in
  *src/api/fixture.test.ts*) printf 'ok   diagnostic names the offending path\n' ;;
  *) printf 'FAIL diagnostic names the offending path: got %q\n' "$out" >&2; failures=$((failures + 1)) ;;
esac

# 11. GREEN: the generic same-shape replacements stay green.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-demo-shop",' 'label: "iac-eks-gitops",' 'label: "terraform-stack-demo",'
seed "$repo" src/components/list.test.tsx 'node("viznode:source", "api-demo-shop", "source_repository");' 'node("viznode:target", "buyer-web", "workload");'
seed "$repo" src/e2e/route.test.ts 'url: "http://localhost/@fs/home/demo/fixture-worktree/node_modules/vite/env.mjs",'
seed "$repo" src/api/packet.test.ts '"service_id": "workload:api-demo-shop",'
seed "$repo" src/api/story.test.ts '"source_repo_name": "iac-eks-gitops",'
check "generic same-shape replacements are GREEN" 0 "$(run_gate "$repo")"

# 12. GREEN: a clean tree passes.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
check "clean tree is GREEN" 0 "$(run_gate "$repo")"

# 13. Fail closed: a missing target errors (exit 2), never passes.
repo="$(mktemp -d)"
printf '%s\n' "$repo" >>"$tmp_list"
check "missing target directory exits 2" 2 "$(run_gate "$repo")"

# 14. SYNC: both the gate and this mirror are referenced by the CI workflow,
# so a renamed script cannot silently lose CI selection, and both are
# exposed as npm scripts for local runs.
ci_yaml="${script_dir}/../.github/workflows/ci.yml"
pkg_json="${script_dir}/../package.json"
sync_failures=0
for script_name in verify-answer-demo-fixtures-sanitized.sh test-verify-answer-demo-fixtures-sanitized.sh; do
  if ! rg -q --fixed-strings -- "$script_name" "$ci_yaml"; then
    printf 'FAIL wiring sync: %s not referenced in .github/workflows/ci.yml\n' "$script_name" >&2
    sync_failures=$((sync_failures + 1))
  fi
  if ! rg -q --fixed-strings -- "$script_name" "$pkg_json"; then
    printf 'FAIL wiring sync: %s not referenced in package.json\n' "$script_name" >&2
    sync_failures=$((sync_failures + 1))
  fi
done
check "gate and mirror are wired into CI and npm scripts" 0 "$sync_failures"

if [ "$failures" -ne 0 ]; then
  printf '%s case(s) failed\n' "$failures" >&2
  exit 1
fi
printf 'answer-demo fixture scrubber mirror passed\n'
