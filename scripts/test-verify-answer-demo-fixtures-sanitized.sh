#!/usr/bin/env bash
#
# test-verify-answer-demo-fixtures-sanitized.sh -- mirror test for
# verify-answer-demo-fixtures-sanitized.sh (ported from eshu@f9521eed58,
# #7918).
#
# Seeds each scrubber pattern arm in a throwaway repo and pins the widened
# target list: a real-name fixture fails in every covered directory, while
# the generic same-shape replacements stay green.
#
# Standalone-repo port notes: the monorepo seeded apps/console/src and
# apps/console/prototype; here the repo root IS the console, so seeds use
# src and prototype. The monorepo's gates-02.yaml trigger-sync section is
# replaced by a wiring check that .github/workflows/ci.yml references both
# this mirror and the gate (so a renamed script cannot silently lose CI
# selection) and that package.json exposes both as npm scripts.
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
  # $1 = case name, $2 = expected exit (0|1), $3 = actual exit
  if [ "$2" != "$3" ]; then
    printf 'FAIL %s: exit=%s want=%s\n' "$1" "$3" "$2" >&2
    failures=$((failures + 1))
  else
    printf 'ok   %s\n' "$1"
  fi
}

gate_targets() {
  # The gate script's scan targets, one per line, parsed from its targets
  # array so this skeleton cannot drift from the gate (#7918 P2): adding a
  # target to the gate without updating this mirror changes the parse output
  # the skeleton is built from, never a hardcoded list. Only lines starting
  # with optional whitespace plus a quote are target lines: a future comment
  # containing quotes must not inject a phantom skeleton target.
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
  # the prototype directory target anchors the parse output.
  if [ ! -d "$dir/prototype" ]; then
    printf 'FAIL skeleton: prototype missing, gate targets parse changed\n' >&2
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
  # $1 = repo dir.
  local rc
  set +e
  ESHU_FIXTURE_SCRUBBER_ROOT="$1" bash "$gate" >/dev/null 2>&1
  rc=$?
  set -e
  printf '%s' "$rc"
}

# 1. RED: the api-node- convention name in a covered console fixture.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-node-boats",'
check "api-node- name under src is RED" 1 "$(run_gate "$repo")"

# 2. RED: the same name in prototype.
repo="$(new_repo)"
seed "$repo" prototype/packet.test.ts '"service_name": "api-node-boats",'
check "api-node- name under prototype is RED" 1 "$(run_gate "$repo")"

# 3. RED: a machine user path in a covered fixture.
repo="$(new_repo)"
seed "$repo" src/e2e/route.test.ts 'url: "http://localhost/@fs/Users/operator/tree/node_modules/vite/env.mjs",'
check "/Users/ path under src is RED" 1 "$(run_gate "$repo")"

# 4. RED: the environment-token arm still applies inside fixture trees. The
# token is assembled at runtime: this mirror's own added lines must not
# carry the literal (the identifier gate scans added lines).
env_prefix="ops-"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "// measured on ${env_prefix}qa in staging"
check "environment token under prototype is RED" 1 "$(run_gate "$repo")"

# 5. RED: the TF__XX environment-token arm. Assembled at runtime like # 4.
tf_a="TF__"
tf_b="AB"
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts "label: \"${tf_a}${tf_b} token\","
check "TF__XX token under src is RED" 1 "$(run_gate "$repo")"

# 6. RED: the @scope/ organization-scope arm. Assembled at runtime like # 4.
scope_a="@ab"
scope_b="c/pkg"
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts "dep: \"${scope_a}${scope_b}\","
check "@scope/ package under src is RED" 1 "$(run_gate "$repo")"

# 7. RED: the mixed-case joined-name arm (first word capitalized, second any
# case). Assembled at runtime like # 4; only this arm matches the token.
mix_a="Op"
mix_b="sqa"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on ${mix_a}${mix_b} in staging"
check "mixed-case joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 8. RED: the tail-capital joined-name arm (lowercase first word, capital in
# the second). Assembled at runtime like # 4; only this arm matches.
tail_a="ops"
tail_b="Qa"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on ${tail_a}${tail_b} in staging"
check "tail-capital joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 9. RED: the all-lowercase joined-name arm with no hyphen before it.
# Assembled at runtime like # 4; only this arm matches the token.
lo_a="op"
lo_b="sqa"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on demo ${lo_a}${lo_b} here"
check "lowercase joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 10. RED: the hyphenated joined-name arm where the hyphen does not follow
# a digit. Assembled at runtime like # 4; only this arm matches.
h2_a="pre-op"
h2_b="sqa!"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on ${h2_a}${h2_b} in staging"
check "hyphenated joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 11. RED: the digit-hyphen joined-name arm with a non-hyphen trailer (the
# ledger hyphen-trailer spelling stays green by carve-out). Assembled at
# runtime like # 4; only this arm matches.
h3_a="1-op"
h3_b="sqa!"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on run ${h3_a}${h3_b} in staging"
check "digit-hyphen joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 12. RED: the letter-plus-digits-hyphen joined-name arm. Assembled at
# runtime like # 4; only this arm matches the token.
h4_a="s3-op"
h4_b="sqa-logs"
repo="$(new_repo)"
seed "$repo" prototype/story.test.ts "measured on ${h4_a}${h4_b} in staging"
check "letter-digits-hyphen joined name under prototype is RED" 1 "$(run_gate "$repo")"

# 13. RED: the environment-prefix arm. Assembled at runtime like # 4.
bg_a="bg-"
bg_b="prod"
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts "region ${bg_a}${bg_b} ready"
check "environment prefix under src is RED" 1 "$(run_gate "$repo")"

# 14. RED: the organization-name arm. Assembled at runtime like # 4 so the
# name never appears as a contiguous string in this mirror.
org_a="boa"
org_b="tsgr"
org_c="oup"
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts "vendor ${org_a}${org_b}${org_c} runner"
check "organization name under src is RED" 1 "$(run_gate "$repo")"

# 15. RED: the diagnostic names the offending path.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-node-boats",'
set +e
out="$(ESHU_FIXTURE_SCRUBBER_ROOT="$repo" bash "$gate" 2>&1)"
rc=$?
set -e
check "offending-path diagnostic run is RED" 1 "$rc"
case "$out" in
  *src/api/fixture.test.ts*) printf 'ok   diagnostic names the offending path\n' ;;
  *) printf 'FAIL diagnostic names the offending path: got %q\n' "$out" >&2; failures=$((failures + 1)) ;;
esac

# 16. GREEN: the generic same-shape replacements stay green.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "api-demo-shop",' 'label: "iac-eks-gitops",' 'label: "terraform-stack-demo",'
seed "$repo" src/components/list.test.tsx 'node("viznode:source", "api-demo-shop", "source_repository");' 'node("viznode:target", "buyer-web", "workload");'
seed "$repo" src/e2e/route.test.ts 'url: "http://localhost/@fs/home/demo/fixture-worktree/node_modules/vite/env.mjs",'
seed "$repo" prototype/packet.test.ts '"service_id": "workload:api-demo-shop",'
seed "$repo" prototype/story.test.ts '"source_repo_name": "iac-eks-gitops",'
check "generic same-shape replacements are GREEN" 0 "$(run_gate "$repo")"

# 17. GREEN: a clean tree passes.
repo="$(new_repo)"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
check "clean tree is GREEN" 0 "$(run_gate "$repo")"

# 18. Fail closed: a missing target errors (exit 2), never passes.
repo="$(mktemp -d)"
printf '%s\n' "$repo" >>"$tmp_list"
seed "$repo" src/api/fixture.test.ts 'label: "example-shop",'
check "missing target directory exits 2" 2 "$(run_gate "$repo")"

# 19. SYNC: both the gate and this mirror are referenced by the CI workflow,
# so a renamed script cannot silently lose CI selection, and both are
# exposed as npm scripts for local runs. (The monorepo checked
# gates-02.yaml triggers instead; this standalone repo has no gate
# registry, so the workflow file is the selection surface.)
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
