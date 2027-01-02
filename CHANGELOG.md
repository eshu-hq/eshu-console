# Changelog

All notable changes to Eshu Console are recorded here.

## [0.2.1] - 2027-01-02

### Fixed

- Parse structured `rule_pack_provenance` and flat `rule_pack` fields in
  `itemRulePack` so Atlas catalog and dependency-graph reads keep rule-pack
  provenance (with shared parsing for catalog, cloud, topology, and compare
  payload shapes) ([#23](https://github.com/eshu-hq/eshu-console/pull/23)).
- Keep API truth levels `fallback` and `missing_evidence` on badges and
  loaders instead of remapping them to `derived` or `not observed`.
- Render the empty service catalog path as code, without literal markdown
  backticks.

### Changed

- Remove the left-rail `ui-sdk` badge.
- Rewrite sign-in, rule-pack, and shell copy in plain operator language.
- Expand the README, and add `CONTRIBUTING.md`, this changelog, and `NOTICE`.

## [0.2.0] - 2027-01-01

### Added

- Rule-pack provenance on graph nodes, edges, and the inspector, plus the
  System workspace Extensions & Rule Packs tab
  ([#20](https://github.com/eshu-hq/eshu-console/pull/20)).

### Fixed

- Validate TruthBadge levels at runtime, scope inspector key-value CSS, and
  cover extra tabs in the accessibility suite
  ([#22](https://github.com/eshu-hq/eshu-console/pull/22)).
- Surface findings readiness, repository freshness, and older freshness
  tie-breaks ([#17](https://github.com/eshu-hq/eshu-console/pull/17)).

### Changed

- Compatible npm dependency updates, with incompatible major bumps pinned
  ([#18](https://github.com/eshu-hq/eshu-console/pull/18)).

## [0.1.0] - 2026-12-30

### Added

- First tagged console release: MIT license, SBOM and keyless Cosign signing,
  and Live API as the default mode
  ([#16](https://github.com/eshu-hq/eshu-console/pull/16)).
- Standalone React console, Go static server, and container image extracted
  from the Eshu tree.
