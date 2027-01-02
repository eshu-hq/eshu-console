// SPDX-License-Identifier: MIT
import type { EshuTruth, ProvenanceRulePack, TruthLevel } from "../api/client";
import type { WorkspaceId } from "../appRoutePaths";
import { fixtureRulePackProvenance, SYNTHETIC_FLEET } from "./realShapeFixtures";

export type { TruthLevel, WorkspaceId };

export type NodeLayer = "service" | "repo" | "cloud" | "security" | "incident";

export interface ProvenanceHop {
  readonly label: string;
  readonly status: "proven" | "not_observed";
  readonly detail: string;
  readonly rulePack?: ProvenanceRulePack;
}

export interface GraphNode {
  readonly id: string;
  readonly name: string;
  readonly layer: NodeLayer;
  readonly kind: string;
  readonly domain: string;
  readonly region: string;
  readonly owner: string;
  readonly tier?: "tier-1" | "tier-2" | "tier-3";
  readonly replicas?: string;
  readonly lat: number;
  readonly lon: number;
  readonly truthLevel: TruthLevel;
  readonly latencyMs: number;
  readonly summary: string;
  readonly provenCves: number;
  readonly rawFindings: number;
  readonly provenance: readonly ProvenanceHop[];
  readonly metadata: Readonly<Record<string, string>>;
  readonly truth?: EshuTruth | null;
  readonly rulePack?: ProvenanceRulePack;
}

export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly verb: "BUILDS" | "RUNS_ON" | "ROUTES_TO" | "DEPENDS_ON" | "AFFECTS" | "ON_CALL";
  readonly confidence: "exact" | "inferred";
  readonly truthLevel?: TruthLevel;
  readonly rulePack?: ProvenanceRulePack;
}

export interface CorrelationBridge {
  readonly id: string;
  readonly label: string;
  readonly matched: number;
  readonly total: number;
  readonly status: "healthy" | "degraded" | "missing";
}

export const LAYER_COLORS: Record<NodeLayer, string> = {
  service: "#22d3ee",
  repo: "#a78bfa",
  cloud: "#34d399",
  security: "#fb7185",
  incident: "#fbbf24",
};

export const LAYER_LABELS: Record<NodeLayer, string> = {
  service: "Services",
  repo: "Repositories",
  cloud: "Cloud & K8s",
  security: "Security",
  incident: "On-Call",
};

// Derived from SYNTHETIC_FLEET so Atlas and Security workspaces stay strictly consistent.
export const FLEET_TRUTH = {
  repositories: SYNTHETIC_FLEET.repositories,
  workloads: SYNTHETIC_FLEET.workloads,
  instances: SYNTHETIC_FLEET.instances,
  graphNodes: SYNTHETIC_FLEET.graphNodes,
  relationships: SYNTHETIC_FLEET.relationships,
  provenServiceCves: SYNTHETIC_FLEET.provenServiceCves,
  rawPackageFindings: SYNTHETIC_FLEET.codeTotalFindings,
  affectedPackageFindings: SYNTHETIC_FLEET.codeAffectedExact,
  ruledOutFindings: SYNTHETIC_FLEET.codeRuledOut,
  freshnessSeconds: SYNTHETIC_FLEET.freshnessSeconds,
  truthLevel: "partial" as TruthLevel,
};

export const CORRELATION_BRIDGES: readonly CorrelationBridge[] = [
  { id: "oci-digest", label: "OCI Image Digests", matched: 825, total: 840, status: "healthy" },
  {
    id: "iac-owner",
    label: "Cloud Resource → IaC",
    matched: 3185,
    total: 13000,
    status: "degraded",
  },
  { id: "k8s-linked", label: "K8s Workloads Linked", matched: 148, total: 804, status: "degraded" },
  { id: "sbom", label: "OCI Digest → Verified SBOM", matched: 35, total: 840, status: "missing" },
  {
    id: "dependabot",
    label: "Provider Alert → Canonical Finding",
    matched: 0,
    total: 420,
    status: "missing",
  },
];

export const GRAPH_NODES: readonly GraphNode[] = [
  {
    id: "svc:checkout-api",
    name: "checkout-api",
    layer: "service",
    kind: "Service Workload",
    domain: "Commerce",
    region: "us-east-1",
    owner: "core-platform",
    tier: "tier-1",
    replicas: "3 / 3 healthy",
    lat: 38.9,
    lon: -77.0,
    truthLevel: "partial",
    latencyMs: 184,
    summary: "Handles cart checkout, payment authorization orchestration, and order persistence.",
    provenCves: 1,
    rawFindings: 320,
    provenance: [
      { label: "Repo → Image", status: "proven", detail: "checkout-api@v2.4.1 → sha256:00002222…" },
      {
        label: "Image → K8s",
        status: "proven",
        detail: "cluster-prod-us/checkout (3 pods running)",
        rulePack: fixtureRulePackProvenance("k8s-workload-image", "exact", ["digest-pinned-image"]),
      },
      { label: "K8s → Cloud / Edge", status: "proven", detail: "alb-checkout-prod → orders-db" },
      {
        label: "SBOM Attestation",
        status: "not_observed",
        detail: "No verified CycloneDX attestation attached",
      },
    ],
    metadata: {
      Namespace: "commerce",
      Runtime: "Node 22 · EKS",
      Ingress: "alb-checkout-prod",
      Database: "orders-db (rds/pg16)",
      "On-Call": "Platform Primary",
    },
    truth: {
      level: "partial",
      capability: "atlas.node_story",
      profile: "fixtures",
      basis: "synthetic_fixture_graph",
      reason: "SBOM attestation not observed for the running image digest.",
      freshness: {
        state: "fresh",
        observed_at: "2026-12-29T00:42:18Z",
        detail: "Synthetic fixture generation",
      },
      rule_pack: fixtureRulePackProvenance("k8s-workload-image", "exact", ["digest-pinned-image"]),
    },
  },
  {
    id: "svc:payments-ledger",
    name: "payments-ledger",
    layer: "service",
    kind: "Service Workload",
    domain: "Commerce",
    region: "us-east-1",
    owner: "payments-eng",
    tier: "tier-1",
    replicas: "4 / 4 healthy",
    lat: 40.7,
    lon: -74.0,
    truthLevel: "exact",
    latencyMs: 112,
    summary: "Double-entry settlement ledger and webhook reconciliation worker.",
    provenCves: 0,
    rawFindings: 64,
    provenance: [
      {
        label: "Repo → Image",
        status: "proven",
        detail: "payments-ledger@v4.11.0 → sha256:00006666…",
      },
      {
        label: "Image → K8s",
        status: "proven",
        detail: "cluster-prod-us/payments-ledger (4 pods)",
      },
      { label: "K8s → Cloud / Edge", status: "proven", detail: "Internal NLB → ledger-aurora" },
      {
        label: "SBOM Attestation",
        status: "proven",
        detail: "Signed SLSA v1.0 provenance verified",
      },
    ],
    metadata: {
      Namespace: "payments",
      Runtime: "Go 1.24 · EKS",
      Ingress: "internal-nlb-ledger",
      Database: "ledger-aurora",
      "On-Call": "Payments Primary",
    },
  },
  {
    id: "svc:search-gateway",
    name: "search-gateway",
    layer: "service",
    kind: "Service Workload",
    domain: "Discovery",
    region: "eu-west-1",
    owner: "search-team",
    tier: "tier-1",
    replicas: "6 / 6 healthy",
    lat: 53.3,
    lon: -6.2,
    truthLevel: "exact",
    latencyMs: 96,
    summary: "Public catalog search, faceted filtering, and semantic query router.",
    provenCves: 1,
    rawFindings: 148,
    provenance: [
      {
        label: "Repo → Image",
        status: "proven",
        detail: "search-gateway@v3.8.2 → sha256:00007777…",
      },
      { label: "Image → K8s", status: "proven", detail: "cluster-eu-prod/search-gateway (6 pods)" },
      { label: "K8s → Cloud / Edge", status: "proven", detail: "Cloudflare Edge → eu-alb-search" },
      { label: "SBOM Attestation", status: "proven", detail: "SPDX 2.3 attached via CI" },
    ],
    metadata: {
      Namespace: "discovery-eu",
      Runtime: "Go 1.24 · EKS",
      Edge: "Cloudflare WAF + Proxied DNS",
      Store: "opensearch-eu-01",
      "On-Call": "Discovery Primary",
    },
  },
  {
    id: "svc:identity-broker",
    name: "identity-broker",
    layer: "service",
    kind: "Service Workload",
    domain: "Identity",
    region: "us-west-2",
    owner: "security-platform",
    tier: "tier-1",
    replicas: "3 / 3 healthy",
    lat: 45.5,
    lon: -122.6,
    truthLevel: "exact",
    latencyMs: 74,
    summary: "OIDC/SAML federation broker, session issuance, and token rotation service.",
    provenCves: 0,
    rawFindings: 31,
    provenance: [
      {
        label: "Repo → Image",
        status: "proven",
        detail: "identity-broker@v1.19.4 → sha256:00008888…",
      },
      { label: "Image → K8s", status: "proven", detail: "cluster-usw2/identity-broker (3 pods)" },
      { label: "K8s → Cloud / Edge", status: "proven", detail: "CloudFront → WAF → identity-alb" },
      { label: "SBOM Attestation", status: "proven", detail: "Signed Cosign attestation" },
    ],
    metadata: {
      Namespace: "identity",
      Runtime: "Go 1.24 · EKS",
      Secrets: "Vault IRSA Role",
      "On-Call": "Security Primary",
    },
  },
  {
    id: "svc:inventory-sync",
    name: "inventory-sync",
    layer: "service",
    kind: "Service Workload",
    domain: "Supply",
    region: "ap-northeast-1",
    owner: "supply-eng",
    tier: "tier-2",
    replicas: "2 / 2 healthy",
    lat: 35.6,
    lon: 139.7,
    truthLevel: "heuristic",
    latencyMs: 148,
    summary: "Partner feed ingestion and real-time catalog stock synchronization.",
    provenCves: 0,
    rawFindings: 88,
    provenance: [
      { label: "Repo → Image", status: "proven", detail: "inventory-sync@v2.0.7" },
      { label: "Image → K8s", status: "proven", detail: "cluster-ap-prod/inventory-sync" },
      {
        label: "K8s → Cloud / Edge",
        status: "not_observed",
        detail: "Outbound partner SQS queue unlinked",
      },
      { label: "SBOM Attestation", status: "not_observed", detail: "No SBOM emitted by build job" },
    ],
    metadata: {
      Namespace: "supply-ap",
      Runtime: "Python 3.13 · EKS",
      Queue: "sqs-partner-feeds",
      "On-Call": "Supply Secondary",
    },
  },
  {
    id: "svc:telemetry-ingester",
    name: "telemetry-ingester",
    layer: "service",
    kind: "Service Workload",
    domain: "Observability",
    region: "eu-central-1",
    owner: "sre-platform",
    tier: "tier-2",
    replicas: "5 / 5 healthy",
    lat: 50.1,
    lon: 8.6,
    truthLevel: "exact",
    latencyMs: 68,
    summary: "OTLP trace/metric collector gateway routing spans to Tempo and Mimir.",
    provenCves: 0,
    rawFindings: 19,
    provenance: [
      { label: "Repo → Image", status: "proven", detail: "otel-gateway@v0.118.0" },
      { label: "Image → K8s", status: "proven", detail: "cluster-eu-central/otel-gateway" },
      { label: "K8s → Cloud / Edge", status: "proven", detail: "Internal NLB → Mimir/Tempo" },
      { label: "SBOM Attestation", status: "proven", detail: "Upstream OCI SBOM verified" },
    ],
    metadata: {
      Namespace: "observability",
      Runtime: "Go · OTel Collector",
      "On-Call": "SRE Primary",
    },
  },
  {
    id: "repo:checkout-service",
    name: "checkout-service",
    layer: "repo",
    kind: "Git Repository",
    domain: "Commerce",
    region: "us-east-1",
    owner: "core-platform",
    lat: 43.6,
    lon: -79.3,
    truthLevel: "exact",
    latencyMs: 42,
    summary: "TypeScript/Node checkout API monorepo with GitHub Actions release pipeline.",
    provenCves: 1,
    rawFindings: 142,
    provenance: [
      { label: "Git HEAD Indexed", status: "proven", detail: "main · v2.4.1 (540 files parsed)" },
      {
        label: "CI/CD Workflow",
        status: "proven",
        detail: "GitHub Actions #4288 → build-and-deploy",
      },
      {
        label: "CODEOWNERS",
        status: "proven",
        detail: "@acme-org/core-platform",
        rulePack: fixtureRulePackProvenance("codeowners-ownership", "derived", [
          "root-catch-all",
          "longest-path-wins",
        ]),
      },
    ],
    metadata: {
      Branch: "main (v2.4.1)",
      Language: "TypeScript (84%)",
      "CI Runs": "GitHub Actions #4288",
    },
  },
  {
    id: "repo:search-gateway",
    name: "search-gateway-repo",
    layer: "repo",
    kind: "Git Repository",
    domain: "Discovery",
    region: "eu-west-1",
    owner: "search-team",
    lat: 51.5,
    lon: -0.1,
    truthLevel: "exact",
    latencyMs: 39,
    summary: "Go search router repository with OpenSearch query DSL and Cloudflare edge config.",
    provenCves: 1,
    rawFindings: 148,
    provenance: [
      { label: "Git HEAD Indexed", status: "proven", detail: "main · v3.8.2" },
      { label: "CI/CD Workflow", status: "proven", detail: "release-eu-west #1902" },
    ],
    metadata: { Branch: "main (v3.8.2)", Language: "Go (92%)" },
  },
  {
    id: "repo:infra-eks-platform",
    name: "infra-eks-platform",
    layer: "repo",
    kind: "IaC Repository",
    domain: "Platform",
    region: "us-west-2",
    owner: "sre-platform",
    lat: 37.7,
    lon: -122.4,
    truthLevel: "exact",
    latencyMs: 55,
    summary: "Terraform + ArgoCD ApplicationSets managing multi-region EKS clusters and RDS.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      {
        label: "Terraform State",
        status: "proven",
        detail: "Linked to 4 EKS clusters + 18 RDS instances",
      },
      { label: "ArgoCD Sync", status: "proven", detail: "Synced 4m ago" },
    ],
    metadata: { Modules: "114 TF modules", Clusters: "4 EKS spokes" },
  },
  {
    id: "cloud:eks-prod-us-east",
    name: "cluster-prod-us / checkout",
    layer: "cloud",
    kind: "K8s Deployment",
    domain: "Platform",
    region: "us-east-1",
    owner: "sre-platform",
    lat: 34.0,
    lon: -84.3,
    truthLevel: "exact",
    latencyMs: 63,
    summary: "Production EKS cluster hosting Commerce workloads across 3 AZs.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      { label: "Live K8s Collector", status: "proven", detail: "3/3 pods running · healthy" },
      { label: "Terraform Ownership", status: "proven", detail: "infra-eks-platform/us-east-1" },
    ],
    metadata: { Provider: "AWS EKS 1.32", Nodes: "42 Karpenter", AZs: "us-east-1a/b/c" },
  },
  {
    id: "cloud:alb-checkout-prod",
    name: "AWS ALB / CloudFront",
    layer: "cloud",
    kind: "Ingress / Edge",
    domain: "Edge",
    region: "us-east-1",
    owner: "sre-platform",
    lat: 25.7,
    lon: -80.1,
    truthLevel: "partial",
    latencyMs: 88,
    summary: "Public TLS edge routing checkout traffic to EKS with WAF inspection.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      { label: "AWS ELBv2 State", status: "proven", detail: "Target group healthy (3 targets)" },
      {
        label: "Cloudflare Edge Posture",
        status: "not_observed",
        detail: "Cloudflare edge collector not configured",
      },
    ],
    metadata: { Provider: "AWS + Edge", TLS: "TLS 1.3", "Origin Bypass": "protected" },
  },
  {
    id: "cloud:orders-db",
    name: "orders-db",
    layer: "cloud",
    kind: "RDS PostgreSQL",
    domain: "Commerce",
    region: "us-east-1",
    owner: "core-platform",
    lat: 32.7,
    lon: -96.8,
    truthLevel: "exact",
    latencyMs: 51,
    summary: "Primary PostgreSQL 16 Multi-AZ instance backing checkout-api.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      { label: "AWS RDS Collector", status: "proven", detail: "db.r6g.xlarge · encrypted" },
      { label: "Terraform State", status: "proven", detail: "module.orders_db" },
    ],
    metadata: { Engine: "PostgreSQL 16.4", Class: "db.r6g.xlarge", MultiAZ: "Enabled" },
  },
  {
    id: "cloud:cf-edge-eu",
    name: "Cloudflare Edge EU",
    layer: "cloud",
    kind: "Edge WAF & DNS",
    domain: "Edge",
    region: "eu-west-1",
    owner: "security-platform",
    lat: 48.8,
    lon: 2.3,
    truthLevel: "derived",
    latencyMs: 94,
    summary: "European Cloudflare zone, WAF rulesets, and origin routing.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      { label: "Cloud Resource Summary", status: "proven", detail: "1,120 edge records indexed" },
      {
        label: "DNS Record Drilldown",
        status: "not_observed",
        detail: "Cloudflare edge collector not configured",
      },
    ],
    metadata: { Provider: "Cloudflare", Zones: "8 active", WAF: "Managed OWASP" },
  },
  {
    id: "cloud:gke-analytics-sa",
    name: "gcp-analytics-mesh",
    layer: "cloud",
    kind: "GCP Cluster",
    domain: "Data",
    region: "southamerica-east1",
    owner: "data-eng",
    lat: -23.5,
    lon: -46.6,
    truthLevel: "exact",
    latencyMs: 79,
    summary: "Regional analytics cluster and BigQuery streaming sink.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      { label: "GCP Cloud Collector", status: "proven", detail: "Active generation synced" },
      {
        label: "Target Cloud Policy",
        status: "proven",
        detail: "Excluded from rogue when target=gcp",
      },
    ],
    metadata: { Provider: "GCP", Region: "southamerica-east1" },
  },
  {
    id: "sec:cve-2026-00101",
    name: "CVE-2026-00101",
    layer: "security",
    kind: "Confirmed Vulnerability",
    domain: "Security",
    region: "us-east-1",
    owner: "core-platform",
    lat: 19.4,
    lon: -99.1,
    truthLevel: "exact",
    latencyMs: 134,
    summary: "CVSS 9.8 — Proven reachable in checkout-api and search-gateway container images.",
    provenCves: 1,
    rawFindings: 1,
    provenance: [
      { label: "Advisory Match", status: "proven", detail: "affected_exact · CVSS 9.8 Critical" },
      {
        label: "Runtime Service Link",
        status: "proven",
        detail: "Matched to checkout-api (3 running pods)",
      },
    ],
    metadata: {
      Severity: "CRITICAL (9.8)",
      Package: "jackson-databind@2.9.6",
      Fix: "Upgrade >= 2.9.7",
    },
  },
  {
    id: "inc:platform-primary",
    name: "On-Call: Platform Primary",
    layer: "incident",
    kind: "PagerDuty Schedule",
    domain: "Operations",
    region: "us-east-1",
    owner: "sre-platform",
    lat: 37.3,
    lon: -121.9,
    truthLevel: "exact",
    latencyMs: 49,
    summary: "Deduplicated active L1 escalation policy for Commerce and Platform tier-1 services.",
    provenCves: 0,
    rawFindings: 0,
    provenance: [
      {
        label: "Active Shift Window",
        status: "proven",
        detail: "Expired shifts filtered · deduplicated",
      },
      { label: "Escalation Policy", status: "proven", detail: "L1 → L2 → Eng Manager" },
    ],
    metadata: {
      Rotation: "Primary L1",
      ActiveWindow: "Current shift only",
      Escalation: "5m ack SLA",
    },
  },
];

export const GRAPH_EDGES: readonly GraphEdge[] = [
  {
    id: "e1",
    source: "repo:checkout-service",
    target: "svc:checkout-api",
    verb: "BUILDS",
    confidence: "exact",
    truthLevel: "derived",
    rulePack: fixtureRulePackProvenance("codeowners-ownership", "derived", [
      "longest-path-wins",
      "team-handle-normalize",
    ]),
  },
  {
    id: "e2",
    source: "svc:checkout-api",
    target: "cloud:eks-prod-us-east",
    verb: "RUNS_ON",
    confidence: "exact",
    truthLevel: "exact",
    rulePack: fixtureRulePackProvenance("k8s-workload-image", "exact", ["digest-pinned-image"]),
  },
  {
    id: "e3",
    source: "cloud:eks-prod-us-east",
    target: "cloud:alb-checkout-prod",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e4",
    source: "svc:checkout-api",
    target: "cloud:orders-db",
    verb: "DEPENDS_ON",
    confidence: "exact",
  },
  {
    id: "e5",
    source: "svc:checkout-api",
    target: "svc:payments-ledger",
    verb: "DEPENDS_ON",
    confidence: "exact",
  },
  {
    id: "e6",
    source: "sec:cve-2026-00101",
    target: "svc:checkout-api",
    verb: "AFFECTS",
    confidence: "exact",
  },
  {
    id: "e7",
    source: "svc:checkout-api",
    target: "inc:platform-primary",
    verb: "ON_CALL",
    confidence: "exact",
  },
  {
    id: "e8",
    source: "repo:search-gateway",
    target: "svc:search-gateway",
    verb: "BUILDS",
    confidence: "exact",
  },
  {
    id: "e9",
    source: "cloud:cf-edge-eu",
    target: "svc:search-gateway",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e10",
    source: "sec:cve-2026-00101",
    target: "svc:search-gateway",
    verb: "AFFECTS",
    confidence: "exact",
  },
  {
    id: "e11",
    source: "svc:search-gateway",
    target: "svc:checkout-api",
    verb: "DEPENDS_ON",
    confidence: "inferred",
    truthLevel: "heuristic",
  },
  {
    id: "e12",
    source: "repo:infra-eks-platform",
    target: "cloud:eks-prod-us-east",
    verb: "BUILDS",
    confidence: "exact",
  },
  {
    id: "e13",
    source: "repo:infra-eks-platform",
    target: "cloud:orders-db",
    verb: "BUILDS",
    confidence: "exact",
  },
  {
    id: "e14",
    source: "svc:identity-broker",
    target: "svc:checkout-api",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e15",
    source: "svc:identity-broker",
    target: "svc:payments-ledger",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e16",
    source: "svc:payments-ledger",
    target: "cloud:orders-db",
    verb: "DEPENDS_ON",
    confidence: "exact",
  },
  {
    id: "e17",
    source: "svc:inventory-sync",
    target: "svc:search-gateway",
    verb: "DEPENDS_ON",
    confidence: "inferred",
  },
  {
    id: "e18",
    source: "svc:telemetry-ingester",
    target: "cloud:eks-prod-us-east",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e19",
    source: "svc:telemetry-ingester",
    target: "cloud:cf-edge-eu",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e20",
    source: "svc:payments-ledger",
    target: "cloud:gke-analytics-sa",
    verb: "ROUTES_TO",
    confidence: "exact",
  },
  {
    id: "e21",
    source: "svc:identity-broker",
    target: "inc:platform-primary",
    verb: "ON_CALL",
    confidence: "exact",
  },
];
