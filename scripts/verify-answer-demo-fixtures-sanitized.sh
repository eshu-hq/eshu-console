#!/usr/bin/env bash
#
# Fixture sanitization scan for the answer-demo fixture directories.
#
# Default public-CI scope (synthetic-shape hygiene only):
# Forbids generic repository-prefix shapes (`api-node-`), machine user paths
# (`/Users/`), generic Terraform/scoped-package shapes (`TF__XX`, `@xxx/`),
# and synthetic private-tenant example tokens from
# scripts/lib/private-identifier-pattern.sh.
#
# Organization-specific real identifiers are never committed to this public
# repository and are NOT covered by default public CI when
# ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE is unset. Real-identifier detection
# is operator-owned: supply a private denylist outside git (locally or via
# a private CI secret):
#
#   ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE=/path/outside/git/denylist.txt
#
# The file holds one ripgrep regex fragment per line; blank lines and lines
# starting with '#' are ignored. When the variable is unset or empty, only
# the public-safe generic and synthetic patterns apply. When it is set to a
# path that is missing or unreadable, this gate fails closed with exit 2
# rather than silently scanning without the denylist.
#
# CI runs this in .github/workflows/ci.yml's "Answer demo fixtures sanitized"
# step. The seeded RED/GREEN mirror is
# scripts/test-verify-answer-demo-fixtures-sanitized.sh.
#
# ESHU_FIXTURE_SCRUBBER_ROOT overrides the repository root for the test
# mirror only; production runs always scan the checkout holding this script.
set -euo pipefail

CALLER_PWD="$PWD"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${ESHU_FIXTURE_SCRUBBER_ROOT:-$(cd "${SCRIPT_DIR}/.." && pwd)}"
cd "$ROOT"

# shellcheck source=scripts/lib/private-identifier-pattern.sh
source "${SCRIPT_DIR}/lib/private-identifier-pattern.sh"

targets=(
	"src"
)

pattern='api-node-|/Users/|TF__[A-Z]{2}\b|@[[:lower:]]{3}/|'"${PRIVATE_IDENTIFIER_PATTERN}"

# Optional external denylist: fail closed when explicitly configured but
# unreadable, and never treat an empty denylist file as a silent pass of
# its own loading step (an empty file simply adds no extra patterns).
if [ -n "${ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE:-}" ]; then
	denylist_file="${ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE}"
	case "$denylist_file" in
		/*) ;;
		*) denylist_file="${CALLER_PWD}/${denylist_file}" ;;
	esac
	if [ ! -f "$denylist_file" ] || [ ! -r "$denylist_file" ]; then
		printf 'answer demo fixture sanitization: ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE is set but not readable: %s\n' "$denylist_file" >&2
		exit 2
	fi
	extra=""
	while IFS= read -r line || [ -n "$line" ]; do
		line="${line%$'\r'}"
		trimmed="${line#"${line%%[![:space:]]*}"}"
		case "$trimmed" in
			''|'#'*) continue ;;
		esac
		if [ -n "$extra" ]; then
			extra="${extra}|${line}"
		else
			extra="${line}"
		fi
	done <"$denylist_file"
	if [ -n "$extra" ]; then
		pattern="${pattern}|(?:${extra})"
	fi
fi

# Fail closed: rg exits 1 for "no match" and 2 or more for an error, and an
# error is a failure, never a clean scan. A missing target directory must
# not read as a pass.
scan_out=""
rc=0
scan_out="$(rg -n -e "$pattern" -- "${targets[@]}")" || rc=$?
if [ "$rc" -eq 0 ]; then
	printf '%s\n' "$scan_out"
	printf 'answer demo fixture sanitization check failed\n' >&2
	exit 1
elif [ "$rc" -gt 1 ]; then
	printf 'answer demo fixture sanitization: ripgrep failed (exit %d); content was not verified\n' "$rc" >&2
	exit 2
fi

printf 'answer demo fixture sanitization check passed\n'
