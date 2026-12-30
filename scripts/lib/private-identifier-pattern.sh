# shellcheck shell=bash
# private-identifier-pattern.sh: public-safe synthetic identifiers that must
# not appear in fixture-bearing trees. Sourced by
# scripts/verify-answer-demo-fixtures-sanitized.sh.
#
# The value is a Rust-regex alternation for ripgrep. Case sensitivity is set
# inside the pattern, so call `rg -e "$PRIVATE_IDENTIFIER_PATTERN"` without -i.
#
# This file intentionally contains only generic synthetic example tokens
# (for example "acme-corp-internal" and "example-private-tenant"). Real
# tenant, environment, or organization identifiers must never be committed
# here. Operators who need to block real identifiers supply them through an
# optional external denylist file outside git, named by
# ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE (see
# scripts/verify-answer-demo-fixtures-sanitized.sh). That file is loaded at
# runtime and is never part of this repository.
#
# Deliberately NOT matched: generic repository-id shapes and plain digit
# runs. Both are dominated by synthetic and golden-corpus values, so a shape
# guard would block legitimate fixtures. Real values belong only in the
# external denylist described above.
# shellcheck disable=SC2034 # consumed by the scripts that source this file
PRIVATE_IDENTIFIER_PATTERN='(?i:acme-corp-internal|example-private-tenant)'
