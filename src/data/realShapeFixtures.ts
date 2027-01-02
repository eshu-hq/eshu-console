// SPDX-License-Identifier: MIT
// 100% synthetic demo fixtures structured to match canonical Eshu /api/v0/* wire shapes.

import type {
  ProvenanceRulePack,
  RulePackDetail,
  RulePackSummary,
  TruthLevel,
} from "../api/client";
import type { OnCallResponder } from "../utils/exportDossier";

export interface ServiceEnvironmentRow {
  readonly env: string;
  readonly lane: string;
  readonly runtimeOrEndpoint: string;
  readonly legacyWarning?: string;
  readonly securityStatus: string;
  readonly securityTone: "proven" | "warn" | "neutral";
  readonly mode: "Active" | "Hybrid";
}

export interface ServiceApiEndpoint {
  readonly id: string;
  readonly path: string;
  readonly methods: readonly string[];
  readonly operationId: string;
  readonly specPath: string;
}

export interface ServiceStoryFixture {
  readonly serviceId: string;
  readonly name: string;
  readonly repoId: string;
  readonly repoSlug: string;
  readonly domain: string;
  readonly category: string;
  readonly framework: string;
  readonly migrationBadge?: string;
  readonly truthLevel: TruthLevel;
  readonly freshness: string;
  readonly latencyMs: number;
  readonly summary: string;
  readonly stats: {
    readonly endpointCount: number;
    readonly methodCount: number;
    readonly operationIdCount: number;
    readonly consumerRepoCount: number;
    readonly dependentCount: number;
    readonly upstreamDepCount: number;
    readonly artifactCount: number;
    readonly uncorrelatedCloudCount: number;
    readonly evidenceNodes: number;
    readonly evidenceEdges: number;
    readonly fileCount: number;
    readonly entityCount: number;
    readonly languageCount: number;
    readonly apiSpecCount: number;
    readonly deliveryPaths: number;
  };
  readonly hostnames: readonly string[];
  readonly ingressPosture: {
    readonly tlsTermination: "proven" | "unproven";
    readonly wafCoverage: "proven" | "unproven";
    readonly edgeCount: number;
  };
  readonly environments: readonly ServiceEnvironmentRow[];
  readonly topConsumers: readonly string[];
  readonly topUpstream: readonly string[];
  readonly apiEndpoints: readonly ServiceApiEndpoint[];
  readonly liveKubernetes: readonly {
    readonly kind: string;
    readonly name: string;
    readonly namespace: string;
    readonly cluster: string;
    readonly status: string;
  }[];
  readonly uncorrelatedCloudSamples: readonly {
    readonly type: string;
    readonly name: string;
    readonly region: string;
    readonly reason: string;
  }[];
  readonly security: {
    readonly totalFindings: number;
    readonly affectedFindings: number;
    readonly kevFindings: number;
    readonly reachableFindings: number;
    readonly bySeverity: { critical: number; high: number; medium: number; low: number };
    readonly dependabotOpen: number;
    readonly codeScanningOpen: number;
    readonly codeScanningTotal: number;
  };
}

// Single shared synthetic fleet summary used across Atlas, Security, Repos, Infra, and System.
export const SYNTHETIC_FLEET = {
  repositories: 420,
  workloads: 148,
  instances: 312,
  graphNodes: 64_200,
  relationships: 920_000,
  codeTotalFindings: 18_400,
  codeAffectedExact: 4_620,
  codeRuledOut: 13_780,
  codeAffectedRepos: 214,
  codeAffectedPackages: 380,
  provenServiceCves: 2,
  freshnessSeconds: 12,
  truthLevel: "partial" as TruthLevel,
};

export const SERVICE_STORIES: readonly ServiceStoryFixture[] = [
  {
    serviceId: "workload:repository:r_10000001:checkout-api",
    name: "checkout-api",
    repoId: "repository:r_10000001",
    repoSlug: "acme-org/checkout-api",
    domain: "core-platform",
    category: "openapi",
    framework: "OpenAPI · Node",
    migrationBadge: "Hybrid Migration: ECS → EKS",
    truthLevel: "derived",
    freshness: "fresh",
    latencyMs: 184,
    summary:
      "Catalog and order checkout API serving 42 OpenAPI endpoints across 4 environments during an ECS to EKS GitOps migration, consumed by 24 downstream repositories.",
    stats: {
      endpointCount: 42,
      methodCount: 48,
      operationIdCount: 36,
      consumerRepoCount: 24,
      dependentCount: 10,
      upstreamDepCount: 28,
      artifactCount: 32,
      uncorrelatedCloudCount: 18,
      evidenceNodes: 26,
      evidenceEdges: 19,
      fileCount: 540,
      entityCount: 4820,
      languageCount: 6,
      apiSpecCount: 12,
      deliveryPaths: 410,
    },
    hostnames: ["checkout-api.prod.example.test", "checkout-api.staging.example.test"],
    ingressPosture: { tlsTermination: "unproven", wafCoverage: "unproven", edgeCount: 0 },
    environments: [
      {
        env: "dev",
        lane: "ECS Terraform",
        runtimeOrEndpoint: "node14",
        legacyWarning: "Legacy Runtime",
        securityStatus: "—",
        securityTone: "neutral",
        mode: "Active",
      },
      {
        env: "staging",
        lane: "K8s GitOps + ECS",
        runtimeOrEndpoint: "checkout-api.staging.example.test",
        securityStatus: "TLS: Unproven",
        securityTone: "warn",
        mode: "Hybrid",
      },
      {
        env: "ops-staging",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "cluster-staging-us",
        securityStatus: "Live K8s",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "prod",
        lane: "K8s GitOps + ECS",
        runtimeOrEndpoint: "checkout-api.prod.example.test",
        securityStatus: "WAF: Unproven",
        securityTone: "warn",
        mode: "Hybrid",
      },
    ],
    topConsumers: [
      "storefront-web",
      "mobile-bff-ios",
      "feed-aggregator",
      "edge-ab-proxy",
      "partner-portal",
      "search-indexer",
    ],
    topUpstream: [
      "orders-db-primary",
      "cart-cache-redis",
      "pricing-engine",
      "identity-broker",
      "media-bucket",
      "catalog-search",
    ],
    apiEndpoints: [
      {
        id: "ep-1",
        path: "/_version",
        methods: ["GET"],
        operationId: "getVersion",
        specPath: "openapi/catalog.yaml",
      },
      {
        id: "ep-2",
        path: "/_specs",
        methods: ["GET"],
        operationId: "getSpecs",
        specPath: "openapi/index.yaml",
      },
      {
        id: "ep-3",
        path: "/v1/orders",
        methods: ["GET", "POST"],
        operationId: "listOrders",
        specPath: "openapi/catalog.yaml",
      },
      {
        id: "ep-4",
        path: "/v1/orders/{id}",
        methods: ["GET", "PATCH", "DELETE"],
        operationId: "getOrderById",
        specPath: "openapi/catalog.yaml",
      },
      {
        id: "ep-5",
        path: "/v1/merchants/{id}/inventory",
        methods: ["GET"],
        operationId: "listMerchantInventory",
        specPath: "openapi/index.yaml",
      },
      {
        id: "ep-6",
        path: "/v1/pricing/quotes",
        methods: ["POST"],
        operationId: "computeQuote",
        specPath: "openapi/index.yaml",
      },
    ],
    liveKubernetes: [
      {
        kind: "Deployment",
        name: "checkout-api",
        namespace: "commerce",
        cluster: "cluster-staging-us",
        status: "3 / 3 ready",
      },
      {
        kind: "ApplicationSet",
        name: "commerce-checkout-api",
        namespace: "argocd",
        cluster: "cluster-prod-us",
        status: "GitOps Synced",
      },
    ],
    uncorrelatedCloudSamples: [
      {
        type: "AWS SSM Parameter",
        name: "/commerce/prod/db-pool-size",
        region: "us-east-1",
        reason: "No Terraform state link observed",
      },
      {
        type: "AWS SecretsManager",
        name: "prod/checkout-api/partner-key",
        region: "us-east-1",
        reason: "Referenced in ECS task def only",
      },
      {
        type: "AWS SQS Queue",
        name: "commerce-order-events-dlq",
        region: "us-east-1",
        reason: "IaC module unlinked",
      },
    ],
    security: {
      totalFindings: 320,
      affectedFindings: 118,
      kevFindings: 1,
      reachableFindings: 14,
      bySeverity: { critical: 12, high: 96, medium: 148, low: 64 },
      dependabotOpen: 44,
      codeScanningOpen: 0,
      codeScanningTotal: 0,
    },
  },
  {
    serviceId: "workload:repository:r_10000002:edge-ab-proxy",
    name: "edge-ab-proxy",
    repoId: "repository:r_10000002",
    repoSlug: "acme-org/edge-ab-proxy",
    domain: "experimentation",
    category: "edge-proxy",
    framework: "Node · Express",
    migrationBadge: "Live K8s Attached",
    truthLevel: "derived",
    freshness: "fresh",
    latencyMs: 142,
    summary:
      "Multi-brand traffic experimentation proxy routing 12 public and internal hostnames across 9 network paths with attached ArgoCD ApplicationSet live state.",
    stats: {
      endpointCount: 4,
      methodCount: 12,
      operationIdCount: 8,
      consumerRepoCount: 11,
      dependentCount: 7,
      upstreamDepCount: 9,
      artifactCount: 18,
      uncorrelatedCloudCount: 6,
      evidenceNodes: 20,
      evidenceEdges: 14,
      fileCount: 240,
      entityCount: 2150,
      languageCount: 5,
      apiSpecCount: 4,
      deliveryPaths: 190,
    },
    hostnames: [
      "www.storefront-a.example.test",
      "www.storefront-b.example.test",
      "storefront-web.svc.cluster.local",
    ],
    ingressPosture: { tlsTermination: "proven", wafCoverage: "proven", edgeCount: 9 },
    environments: [
      {
        env: "dev",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "dev-alb-proxy",
        securityStatus: "Live K8s",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "staging",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "staging-alb-proxy",
        securityStatus: "TLS + WAF",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "ops-staging",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "cluster-staging-us / argocd",
        securityStatus: "AppSet Attached",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "prod",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "12 public hostnames",
        securityStatus: "TLS + WAF",
        securityTone: "proven",
        mode: "Active",
      },
    ],
    topConsumers: ["storefront-web", "edge-workers", "seo-sitemap-service"],
    topUpstream: ["experiment-flags-redis", "checkout-api", "analytics-collector"],
    apiEndpoints: [
      {
        id: "ab-1",
        path: "/healthz",
        methods: ["GET"],
        operationId: "healthCheck",
        specPath: "openapi.yaml",
      },
      {
        id: "ab-2",
        path: "/v1/assign",
        methods: ["POST"],
        operationId: "assignBucket",
        specPath: "openapi.yaml",
      },
      {
        id: "ab-3",
        path: "/v1/experiments",
        methods: ["GET"],
        operationId: "listExperiments",
        specPath: "openapi.yaml",
      },
    ],
    liveKubernetes: [
      {
        kind: "ApplicationSet",
        name: "appset-edge-ab-proxy",
        namespace: "argocd",
        cluster: "cluster-staging-us",
        status: "GitOps Synced",
      },
      {
        kind: "Deployment",
        name: "edge-ab-proxy",
        namespace: "edge",
        cluster: "cluster-prod-us",
        status: "5 / 5 ready",
      },
    ],
    uncorrelatedCloudSamples: [
      {
        type: "AWS ALB TargetGroup",
        name: "tg-ab-proxy-legacy",
        region: "us-east-1",
        reason: "Legacy listener rule",
      },
    ],
    security: {
      totalFindings: 140,
      affectedFindings: 48,
      kevFindings: 0,
      reachableFindings: 1,
      bySeverity: { critical: 3, high: 38, medium: 69, low: 30 },
      dependabotOpen: 22,
      codeScanningOpen: 0,
      codeScanningTotal: 0,
    },
  },
  {
    serviceId: "workload:repository:r_10000003:feed-aggregator",
    name: "feed-aggregator",
    repoId: "repository:r_10000003",
    repoSlug: "acme-org/feed-aggregator",
    domain: "core-platform",
    category: "bff-aggregator",
    framework: "Node · TypeScript",
    migrationBadge: "2 Open CodeQL Alerts",
    truthLevel: "derived",
    freshness: "fresh",
    latencyMs: 210,
    summary:
      "Backend-for-frontend aggregator fanning out across 14 upstream services across 4 Kubernetes environments with active OpenTelemetry instrumentation.",
    stats: {
      endpointCount: 16,
      methodCount: 22,
      operationIdCount: 16,
      consumerRepoCount: 4,
      dependentCount: 4,
      upstreamDepCount: 14,
      artifactCount: 16,
      uncorrelatedCloudCount: 5,
      evidenceNodes: 22,
      evidenceEdges: 18,
      fileCount: 380,
      entityCount: 3420,
      languageCount: 5,
      apiSpecCount: 16,
      deliveryPaths: 290,
    },
    hostnames: ["feed-aggregator.prod.example.test", "otel-collector.monitoring.svc.cluster.local"],
    ingressPosture: { tlsTermination: "proven", wafCoverage: "unproven", edgeCount: 2 },
    environments: [
      {
        env: "dev",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "cluster-dev-us",
        securityStatus: "Live K8s",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "staging",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "cluster-staging-us",
        securityStatus: "OTel Active",
        securityTone: "proven",
        mode: "Active",
      },
      {
        env: "prod",
        lane: "K8s GitOps",
        runtimeOrEndpoint: "feed-aggregator.prod.example.test",
        securityStatus: "WAF: Unproven",
        securityTone: "warn",
        mode: "Active",
      },
    ],
    topConsumers: ["storefront-web", "mobile-bff-android", "mobile-bff-ios", "partner-widget"],
    topUpstream: ["checkout-api", "pricing-engine", "user-profile-service", "merchant-directory"],
    apiEndpoints: [
      {
        id: "ag-1",
        path: "/v2/home-feed",
        methods: ["GET"],
        operationId: "getHomeFeed",
        specPath: "openapi.yaml",
      },
      {
        id: "ag-2",
        path: "/v2/order-bundle/{id}",
        methods: ["GET"],
        operationId: "getOrderBundle",
        specPath: "openapi.yaml",
      },
    ],
    liveKubernetes: [
      {
        kind: "Deployment",
        name: "feed-aggregator",
        namespace: "core",
        cluster: "cluster-staging-us",
        status: "2 / 2 ready",
      },
    ],
    uncorrelatedCloudSamples: [
      {
        type: "AWS SSM Parameter",
        name: "/core/aggregator/feature-flags",
        region: "us-east-1",
        reason: "Managed outside Terraform",
      },
    ],
    security: {
      totalFindings: 210,
      affectedFindings: 76,
      kevFindings: 0,
      reachableFindings: 2,
      bySeverity: { critical: 6, high: 58, medium: 98, low: 48 },
      dependabotOpen: 31,
      codeScanningOpen: 2,
      codeScanningTotal: 5,
    },
  },
];

export const SECURITY_REAL_DATA = {
  posture: {
    codeTotalFindings: SYNTHETIC_FLEET.codeTotalFindings,
    codeAffectedExact: SYNTHETIC_FLEET.codeAffectedExact,
    codeRuledOut: SYNTHETIC_FLEET.codeRuledOut,
    codeAffectedRepos: SYNTHETIC_FLEET.codeAffectedRepos,
    codeAffectedPackages: SYNTHETIC_FLEET.codeAffectedPackages,
    cloudFindingsTotal: 1_840,
    cloudBySource: { inspector2: 1_320, securityhub: 410, guardduty: 110 },
    cloudExploitAvailable: 312,
    cloudFixAvailable: 1_490,
    toxicHostsTotalFindings: 64,
    toxicHostsUnique: 58,
    toxicHostsCritical: 5,
    hardcodedSecretsCount: 42,
    securityGroupsMatched: 218,
    computeTotalResources: 1_240,
    computeTotalFindings: 28_500,
    computeCriticalExploitFix: 640,
    computeFixBuckets: {
      osUpdate: 12_400,
      kernelReboot: 7_200,
      appDepUpgrade: 7_600,
      noFixYet: 1_300,
    },
    trustedAdvisor: {
      totalChecks: 840,
      errorChecks: 48,
      errorResources: 390,
      warningChecks: 162,
      warningResources: 2_140,
    },
    correlationCoverage: [
      { label: "OCI Image Digests", pct: 98.2, detail: "825 / 840", tone: "emerald" as const },
      { label: "Cloud → IaC Owned", pct: 24.5, detail: "3,185 / 13,000", tone: "amber" as const },
      { label: "K8s Workloads Linked", pct: 18.4, detail: "148 / 804", tone: "amber" as const },
      {
        label: "SBOM Attestations",
        pct: 4.2,
        detail: "35 attached / 840 digests",
        tone: "rose" as const,
      },
      {
        label: "Dependabot Reconciled",
        pct: null,
        detail: "Degraded · pending reconciliation",
        tone: "amber" as const,
      },
    ],
  },
  topActions: [
    {
      rank: 1,
      actionId: "host:internet_exposed_waf_gap_egress_broad_iam",
      category: "Host Posture",
      score: 1840,
      tone: "rose" as const,
      impactText: "34 toxic hosts",
      title:
        "Internet-exposed host without effective L7 WAF allows unrestricted egress and holds broad IAM privileges",
    },
    {
      rank: 2,
      actionId: "dep:CVE-2026-00420",
      category: "Dependency",
      score: 210,
      tone: "amber" as const,
      impactText: "6 cloud · 2 toxic hosts",
      title:
        "Upgrade vulnerable runtime library across 6 AWS Inspector2 findings and 2 toxic compute hosts",
    },
    {
      rank: 3,
      actionId: "host:internet_exposed_imdsv1_broad_iam",
      category: "Toxic Host",
      score: 95,
      tone: "rose" as const,
      impactText: "prod-web · 5 risk factors",
      title: "Enforce IMDSv2 and scope IAM instance profile on internet-exposed compute instance",
    },
    {
      rank: 4,
      actionId: "CVE-2026-00912 · axios 1.7.2",
      category: "Transitive Dep",
      score: 58,
      tone: "cyan" as const,
      impactText: "Upgrade @acme/http-client → 1.13.5",
      title: "Transitive peer dependency at depth 2 requires parent upgrade in checkout-api",
    },
  ],
  findings: [
    {
      id: "f-1",
      cveId: "CVE-2026-00101",
      ghsaId: "GHSA-0001-demo-0101",
      packageName: "jackson-databind",
      ecosystem: "maven",
      observedVersion: "2.9.6",
      cvss: 9.8,
      severity: "critical" as const,
      impactStatus: "affected_exact" as const,
      directDependency: true,
      exploitAvailable: true,
      fixAvailable: true,
      repoSlug: "acme-org/billing-worker",
      serviceName: "billing-worker",
      remediation: "Upgrade jackson-databind >= 2.9.7",
      correlatesCodeAndCloud: true,
    },
    {
      id: "f-2",
      cveId: "CVE-2026-00912",
      ghsaId: "GHSA-0002-demo-0912",
      packageName: "axios",
      ecosystem: "npm",
      observedVersion: "1.7.2",
      cvss: 7.5,
      severity: "high" as const,
      impactStatus: "affected_exact" as const,
      directDependency: false,
      exploitAvailable: false,
      fixAvailable: true,
      repoSlug: "acme-org/checkout-api",
      serviceName: "checkout-api",
      remediation: "Upgrade parent @acme/http-client → axios 1.13.5 (depth 2 peer)",
      correlatesCodeAndCloud: false,
    },
    {
      id: "f-3",
      cveId: "CVE-2026-00304",
      ghsaId: "NVD-2026-00304",
      packageName: "linux-aws",
      ecosystem: "os-kernel",
      observedVersion: "6.1.94",
      cvss: 9.1,
      severity: "critical" as const,
      impactStatus: "affected_exact" as const,
      directDependency: true,
      exploitAvailable: true,
      fixAvailable: true,
      repoSlug: "aws-inspector2 / prod-core",
      serviceName: "cluster-prod-us",
      remediation: "Kernel patch + node rotation (Inspector2)",
      correlatesCodeAndCloud: true,
    },
    {
      id: "f-4",
      cveId: "CVE-2025-00210",
      ghsaId: "GHSA-0004-demo-0210",
      packageName: "semver",
      ecosystem: "npm",
      observedVersion: "5.7.1",
      cvss: 7.5,
      severity: "high" as const,
      impactStatus: "not_affected" as const,
      directDependency: false,
      exploitAvailable: false,
      fixAvailable: true,
      repoSlug: "acme-org/checkout-api",
      serviceName: "checkout-api",
      remediation: "Ruled out (not_affected in production build)",
      correlatesCodeAndCloud: false,
    },
  ],
  cveCorrelations: [
    {
      cveId: "CVE-2026-00101",
      ghsaId: "GHSA-0001-demo-0101",
      packageLabel: "jackson-databind · maven",
      sources: "NVD, OSV (48 facts · 14 products · 18 refs)",
      epss: "9.68% (95.8th pct)",
      fixedVersions: "2.7.9.5 / 2.8.11.3 / 2.9.7",
      correlatesCodeAndCloud: true,
      latencyMs: 312,
      affectedServiceId: "workload:repository:r_10000003:feed-aggregator",
      affectedServiceLabel: "feed-aggregator",
      codeRepos: [
        { name: "billing-worker", detail: "Proven via pom.xml" },
        { name: "messaging-lib", detail: "Proven via pom.xml" },
        { name: "portal-java-api", detail: "Proven via pom.xml" },
        { name: "doc-renderer", detail: "Proven via pom.xml" },
      ],
      providerAlert: { provider: "GitHub Dependabot Alert", state: "Fixed", count: 1 },
      containers: { count: 4, label: "4 OCI Images (doc-renderer)", sbomCount: 0 },
      cloudRuntime: { source: "AWS Inspector2 Finding", status: "Active", count: 1 },
      blastRadiusHost: {
        hostId: "i-0000000000000001",
        riskScore: 75,
        account: "prod-core (us-east-1)",
      },
      missingBridges: [
        {
          code: "no_sbom_attachment",
          explanation:
            "4 OCI images matched, but 0 verified CycloneDX/SPDX SBOMs are attached to prove package versions inside image digests.",
        },
        {
          code: "no_direct_code_to_cloud_artifact_bridge",
          explanation:
            "Both code repositories and AWS Inspector2 report CVE-2026-00101, but no CI/CD build provenance links those repos directly to the running EC2 AMI.",
        },
      ],
      remediationCmd: "Upgrade jackson-databind >= 2.9.7 in pom.xml and rebuild OCI images",
    },
    {
      cveId: "CVE-2026-00912",
      ghsaId: "GHSA-0002-demo-0912",
      packageLabel: "axios 1.7.2 · npm (transitive depth 2)",
      sources: "OSV, NVD (18 facts)",
      epss: "2.14% (71.2nd pct)",
      fixedVersions: "1.13.5",
      correlatesCodeAndCloud: false,
      latencyMs: 245,
      affectedServiceId: "workload:repository:r_10000001:checkout-api",
      affectedServiceLabel: "checkout-api",
      codeRepos: [
        { name: "checkout-api", detail: "peer dep via @acme/http-client" },
        { name: "edge-ab-proxy", detail: "lockfile observed" },
      ],
      providerAlert: { provider: "GitHub Dependabot Alert", state: "Open", count: 2 },
      containers: { count: 2, label: "2 OCI Images (checkout-api)", sbomCount: 0 },
      cloudRuntime: { source: "AWS Inspector2", status: "Not observed", count: 0 },
      blastRadiusHost: {
        hostId: "No EC2 finding",
        riskScore: 0,
        account: "K8s runtime reachability: unknown",
      },
      missingBridges: [
        {
          code: "no_sbom_attachment",
          explanation:
            "Container images lack verified SBOM attestations linking npm lockfile entries to deployed digests.",
        },
        {
          code: "package_api_unknown",
          explanation:
            "Static call-graph reachability for the vulnerable axios API symbol has not been confirmed.",
        },
      ],
      remediationCmd: "npm install @acme/http-client@latest  # lifts transitive axios >= 1.13.5",
    },
  ],
  toxicHosts: [
    {
      uid: "tcf-1",
      ruleId: "internet_exposed_imdsv1_broad_iam",
      severity: "critical",
      riskScore: 95,
      factorCount: 5,
      host: "i-0000000000000002",
      account: "prod-web",
      region: "us-east-1",
      profile: "web-ec2-broad-role",
    },
    {
      uid: "tcf-2",
      ruleId: "internet_exposed_waf_gap_egress_broad_iam",
      severity: "critical",
      riskScore: 91,
      factorCount: 4,
      host: "i-0000000000000003",
      account: "prod-core",
      region: "us-east-1",
      profile: "core-legacy-ec2",
    },
  ],
  secretsAndCodeql: [
    {
      id: "sec-1",
      kind: "Secret Scanning",
      tool: "GitHub Secret Scanning",
      ruleId: "example_api_key",
      severity: "HIGH",
      repoSlug: "acme-org/config-store",
      filePath: "config/runtime/service.json",
      line: 142,
      meta: "validity: inactive · metadata_only",
    },
    {
      id: "sec-2",
      kind: "CodeQL",
      tool: "CodeQL 2.27",
      ruleId: "actions/unpinned-tag",
      severity: "MEDIUM",
      repoSlug: "acme-org/edge-redirects",
      filePath: ".github/workflows/deploy.yml",
      line: 24,
      meta: "open · GitHub Actions",
    },
    {
      id: "sec-3",
      kind: "Hardcoded Secret",
      tool: "Static Scanner",
      ruleId: "generic_api_token",
      severity: "HIGH",
      repoSlug: "acme-org/storefront-web",
      filePath: "cypress/support/commands.ts",
      line: 42,
      meta: "test/e2e path (filtered when noise toggle on)",
    },
    {
      id: "sec-4",
      kind: "Hardcoded Secret",
      tool: "Static Scanner",
      ruleId: "password_literal",
      severity: "HIGH",
      repoSlug: "acme-org/checkout-api",
      filePath: "src/auth/login.test.ts",
      line: 88,
      meta: "unit test path (filtered when noise toggle on)",
    },
  ],
  securityGroups: [
    {
      id: "sg-0000000000000001",
      name: "example-public-api-gateway",
      account: "prod-edge",
      region: "us-east-1",
      attachedEnis: 0,
      internetIngress: 5,
      internetEgress: 2,
      riskFlags: 3,
    },
    {
      id: "sg-0000000000000002",
      name: "eks-prod-worker-ingress",
      account: "prod-core",
      region: "us-east-1",
      attachedEnis: 42,
      internetIngress: 0,
      internetEgress: 1,
      riskFlags: 0,
    },
  ],
};

export const REPOSITORIES_REAL_DATA = {
  total: SYNTHETIC_FLEET.repositories,
  withCodeowners: 392,
  withAffectedDeps: SYNTHETIC_FLEET.codeAffectedRepos,
  totalLanguages: 28,
  languages: [
    { language: "raw_text", files: 1420, repos: 380, isNonCode: true, color: "#52525b" },
    { language: "codeowners", files: 392, repos: 392, isNonCode: true, color: "#71717a" },
    { language: "yaml", files: 6840, repos: 340, isNonCode: false, color: "#fbbf24" },
    { language: "typescript", files: 5910, repos: 185, isNonCode: false, color: "#3b82f6" },
    { language: "javascript", files: 4120, repos: 162, isNonCode: false, color: "#eab308" },
    { language: "go", files: 3680, repos: 96, isNonCode: false, color: "#22d3ee" },
    { language: "python", files: 2490, repos: 88, isNonCode: false, color: "#34d399" },
    { language: "hcl", files: 1940, repos: 74, isNonCode: false, color: "#a78bfa" },
  ],
  items: [
    {
      id: "repository:r_10000001",
      slug: "acme-org/checkout-api",
      serviceId: "workload:repository:r_10000001:checkout-api",
      framework: "OpenAPI · Node",
      languages: ["typescript", "javascript", "yaml", "dockerfile", "codeowners"],
      workloads: 4,
      files: 540,
      entities: 4820,
      apiSpecs: 12,
      graphEdges: 19,
      deliveryPaths: 410,
      cves: 118,
      dependabot: 44,
      codeql: 0,
      secrets: 0,
      hasOpenApi: true,
      status: "Indexed",
    },
    {
      id: "repository:r_10000003",
      slug: "acme-org/feed-aggregator",
      serviceId: "workload:repository:r_10000003:feed-aggregator",
      framework: "Node · TS",
      languages: ["typescript", "yaml", "dockerfile"],
      workloads: 3,
      files: 380,
      entities: 3420,
      apiSpecs: 16,
      graphEdges: 18,
      deliveryPaths: 290,
      cves: 76,
      dependabot: 31,
      codeql: 2,
      secrets: 0,
      hasOpenApi: true,
      status: "Indexed",
    },
    {
      id: "repository:r_10000002",
      slug: "acme-org/edge-ab-proxy",
      serviceId: "workload:repository:r_10000002:edge-ab-proxy",
      framework: "Node · Express",
      languages: ["typescript", "yaml", "dockerfile"],
      workloads: 4,
      files: 240,
      entities: 2150,
      apiSpecs: 4,
      graphEdges: 14,
      deliveryPaths: 190,
      cves: 48,
      dependabot: 22,
      codeql: 0,
      secrets: 0,
      hasOpenApi: true,
      status: "Indexed",
    },
    {
      id: "repository:r_10000004",
      slug: "acme-org/config-store",
      serviceId: null,
      framework: "Go · Config",
      languages: ["go", "json", "yaml"],
      workloads: 2,
      files: 410,
      entities: 2180,
      apiSpecs: 2,
      graphEdges: 21,
      deliveryPaths: 120,
      cves: 12,
      dependabot: 4,
      codeql: 0,
      secrets: 1,
      hasOpenApi: false,
      status: "Indexed",
    },
    {
      id: "repository:r_10000005",
      slug: "acme-org/edge-redirects",
      serviceId: null,
      framework: "Python · AWS",
      languages: ["python", "hcl", "yaml"],
      workloads: 1,
      files: 84,
      entities: 410,
      apiSpecs: 0,
      graphEdges: 7,
      deliveryPaths: 42,
      cves: 4,
      dependabot: 2,
      codeql: 1,
      secrets: 0,
      hasOpenApi: false,
      status: "Indexed",
    },
  ],
};

export const INFRA_K8S_REAL_DATA = {
  totalK8sObjects: 18_420,
  totalKinds: 32,
  totalNodes: 196,
  totalImages: 840,
  exactDigestImages: 825,
  ociSourceLabeledImages: 142,
  argocdAppSets: 84,
  argocdApps: 62,
  gitopsSynced: 612,
  sbomCoveragePct: 4.2,
  clusters: [
    { id: "all", label: "All Clusters", count: 18_420 },
    { id: "cluster-prod-us", label: "cluster-prod-us", count: 11_240 },
    { id: "cluster-staging-us", label: "cluster-staging-us", count: 5_980 },
    { id: "cluster-dev-us", label: "cluster-dev-us", count: 1_200 },
  ],
  kinds: [
    { kind: "Deployment", count: 380 },
    { kind: "Pod", count: 8_420 },
    { kind: "ReplicaSet", count: 4_810 },
    { kind: "Job", count: 2_190 },
    { kind: "Service", count: 410 },
    { kind: "Node", count: 196 },
    { kind: "ApplicationSet", count: 84 },
    { kind: "ExternalSecret", count: 64 },
    { kind: "Ingress", count: 18 },
  ],
  workloads: [
    {
      id: "k8s-1",
      name: "appset-edge-ab-proxy",
      kind: "ApplicationSet",
      namespace: "argocd",
      cluster: "cluster-staging-us",
      status: "GitOps Synced",
      tone: "proven" as const,
      linkage: "4 envs · Linked",
      gitCommit: "1111aaaa",
      digest: "sha256:00001111…",
      serviceId: "workload:repository:r_10000002:edge-ab-proxy",
      sbomObserved: false,
    },
    {
      id: "k8s-2",
      name: "checkout-api",
      kind: "Deployment",
      namespace: "commerce",
      cluster: "cluster-prod-us",
      status: "3 / 3 ready",
      tone: "proven" as const,
      linkage: "sha256:00002222… · Exact Digest",
      gitCommit: "2222bbbb",
      digest: "sha256:00002222…",
      serviceId: "workload:repository:r_10000001:checkout-api",
      sbomObserved: false,
    },
    {
      id: "k8s-3",
      name: "feed-aggregator",
      kind: "Deployment",
      namespace: "core",
      cluster: "cluster-staging-us",
      status: "2 / 2 ready",
      tone: "proven" as const,
      linkage: "2 CodeQL · Linked",
      gitCommit: "3333cccc",
      digest: "sha256:00003333…",
      serviceId: "workload:repository:r_10000003:feed-aggregator",
      sbomObserved: false,
    },
    {
      id: "k8s-4",
      name: "cert-manager",
      kind: "Deployment",
      namespace: "cert-manager",
      cluster: "cluster-dev-us",
      status: "2 / 2 ready",
      tone: "proven" as const,
      linkage: "owning_repo: Unlinked",
      gitCommit: "upstream",
      digest: "sha256:00004444…",
      serviceId: null,
      sbomObserved: false,
    },
    {
      id: "k8s-5",
      name: "storefront-web",
      kind: "OCI Image",
      namespace: "us-east-1",
      cluster: "cluster-prod-us",
      status: "OCI Source Label",
      tone: "cyan" as const,
      linkage: "sha256:00005555… · commit 5555eeee",
      gitCommit: "5555eeee",
      digest: "sha256:00005555…",
      serviceId: null,
      sbomObserved: false,
    },
  ],
  cloudResources: [
    {
      name: "eks-prod-us-east",
      provider: "aws",
      type: "AWS EKS",
      account: "prod-core",
      region: "us-east-1",
      iacRepo: "infra-eks-platform",
      drift: "Drifted",
    },
    {
      name: "rds-orders-primary",
      provider: "aws",
      type: "AWS RDS",
      account: "prod-core",
      region: "us-east-1",
      iacRepo: "infra-data-rds",
      drift: "Synced",
    },
    {
      name: "cf-zone-primary",
      provider: "cloudflare",
      type: "Cloudflare Zone",
      account: "edge-global",
      region: "global",
      iacRepo: "infra-edge-dns",
      drift: "Synced",
    },
    {
      name: "gke-analytics-mesh",
      provider: "gcp",
      type: "GCP GKE",
      account: "analytics-prod",
      region: "us-west-2",
      iacRepo: "infra-gcp-ml",
      drift: "Synced",
    },
    {
      name: "rds-analytics-ro",
      provider: "aws",
      type: "AWS RDS",
      account: "prod-core",
      region: "ap-northeast-1",
      iacRepo: "—",
      drift: "Unmanaged",
    },
  ],
  driftDiff: [
    { sign: "-", text: "desired_capacity = 36" },
    { sign: "-", text: 'node_instance_type = "m6i.xlarge"' },
    { sign: "+", text: "desired_capacity = 42" },
    { sign: "+", text: 'node_instance_type = "m6i.2xlarge"' },
  ],
};

// Generates relative shift windows so fixture on-call demo never expires over time.
export function buildSyntheticOnCallRows(nowMs: number = Date.now()): readonly OnCallResponder[] {
  const futureIso = new Date(nowMs + 8 * 3600 * 1000).toISOString();
  const expiredIso = new Date(nowMs - 48 * 3600 * 1000).toISOString();
  return [
    {
      schedule: "Platform Primary",
      policy: "EP-Platform",
      level: "L1",
      responder: "Alex Rivera",
      untilIso: futureIso,
    },
    {
      schedule: "Platform Primary",
      policy: "EP-Platform",
      level: "L1",
      responder: "Alex Rivera",
      untilIso: futureIso,
    },
    {
      schedule: "Platform Primary",
      policy: "EP-Platform",
      level: "L1",
      responder: "Expired Responder",
      untilIso: expiredIso,
    },
    {
      schedule: "Payments Primary",
      policy: "EP-Payments",
      level: "L1",
      responder: "Priya Nair",
      untilIso: futureIso,
    },
    {
      schedule: "Discovery Primary",
      policy: "EP-Discovery",
      level: "L1",
      responder: "Sam Chen",
      untilIso: futureIso,
    },
  ];
}

export const SYSTEM_OPS_REAL_DATA = {
  collectorsTotal: 48,
  collectorsFresh: 34,
  collectorsCatchingUp: 10,
  collectorsStalled: 4,
  queueOutstanding: 14,
  queueInFlight: 3,
  queueDeadLetter: 4,
  graphNodes: SYNTHETIC_FLEET.graphNodes,
  graphEdges: SYNTHETIC_FLEET.relationships,
  apiSloPct: 99.6,
  changedSince: [
    {
      service: "checkout-api",
      version: "v2.4.1",
      env: "prod",
      commit: "2222bbb",
      build: "Build #4288",
      rollout: "14:22 UTC",
    },
    {
      service: "edge-ab-proxy",
      version: "v3.8.2",
      env: "staging",
      commit: "1111aaa",
      build: "Build #1904",
      rollout: "11:05 UTC",
    },
    {
      service: "feed-aggregator",
      version: "v4.11.0",
      env: "staging",
      commit: "3333ccc",
      build: "Build #882",
      rollout: "08:40 UTC",
    },
  ],
  observabilityMatrix: [
    {
      service: "checkout-api",
      prometheus: true,
      loki: true,
      tempo: true,
      dashboards: 4,
      alerts: 12,
    },
    {
      service: "edge-ab-proxy",
      prometheus: true,
      loki: true,
      tempo: true,
      dashboards: 3,
      alerts: 9,
    },
    {
      service: "feed-aggregator",
      prometheus: true,
      loki: true,
      tempo: true,
      dashboards: 5,
      alerts: 14,
    },
  ],
  collectors: [
    {
      name: "GitHub Repository Sync",
      promotion: "Implemented",
      freshness: "12s ago",
      backlog: 3,
      status: "Healthy",
    },
    {
      name: "Kubernetes Live Discovery",
      promotion: "Implemented",
      freshness: "18s ago",
      backlog: 0,
      status: "Healthy",
    },
    {
      name: "AWS Cloud & Inspector2",
      promotion: "Implemented",
      freshness: "4m ago",
      backlog: 7,
      status: "Catching Up",
    },
    {
      name: "Cloudflare Edge Telemetry",
      promotion: "Partial",
      freshness: "38s ago",
      backlog: 0,
      status: "Healthy",
    },
    {
      name: "SBOM Attestation Collector",
      promotion: "Blocked",
      freshness: "2h stale",
      backlog: 4,
      status: "Dead-Letter",
    },
    {
      name: "Terraform State Indexer",
      promotion: "Implemented",
      freshness: "1m ago",
      backlog: 0,
      status: "Healthy",
    },
  ],
  authProviders: [
    {
      name: "OIDC (SSO)",
      detail: "Primary SSO · MFA Enforced",
      state: "Active",
      tone: "proven" as const,
    },
    {
      name: "GitHub OAuth",
      detail: "Org SSO · JIT Provisioning",
      state: "Configured",
      tone: "cyan" as const,
    },
    {
      name: "Local Admin",
      detail: "Break-glass · CSRF session",
      state: "Enabled",
      tone: "warn" as const,
    },
  ],
};

// ---------------------------------------------------------------------------
// Extensions & Rule Packs (GET /api/v0/rule-packs, GET /api/v0/rule-packs/{name})
// ---------------------------------------------------------------------------

// Synthetic rule-pack detail records shaped like the eshu-api rule-pack wire
// contract. Digests are synthetic and do not identify any published pack.
export const RULE_PACK_DETAILS: readonly RulePackDetail[] = [
  {
    name: "aws-ec2-uses-profile",
    version: "1.2.0",
    domain: "cloud.aws",
    source: "builtin",
    status: "active",
    pack_digest: "sha256:3f9a1c27b84e5d0a6c1f2e3d4b5a69788796a5b4c3d2e1f00112233445566778",
    evidence_source: "aws_cloud.ec2_instance",
    worker_lane: "reducer.cloud",
    provenance_prefix: "rule_pack:aws-ec2-uses-profile",
    description:
      "Links EC2 instances to the IAM instance profile they launch with, so blast radius follows the granted role.",
    granted_outputs: ["edge:USES_PROFILE"],
    updated_at: "2026-12-28T18:04:11Z",
    created_at: "2026-11-02T09:15:00Z",
    readiness_phase: "serving",
    rule_count: 3,
    inputs: ["aws_cloud.ec2_instance", "aws_cloud.iam_instance_profile"],
    grants: [{ output: "edge:USES_PROFILE", scope: "cloud.aws" }],
    rules: [
      { id: "instance-profile-arn-match", kind: "join" },
      { id: "instance-profile-name-match", kind: "join" },
      { id: "terminated-instance-skip", kind: "filter" },
    ],
    decision_counts: { admitted: 1184, rejected: 22, ambiguous: 3 },
  },
  {
    name: "aws-s3-logs-to",
    version: "0.9.1",
    domain: "cloud.aws",
    source: "builtin",
    status: "shadow",
    pack_digest: "sha256:a7c4e2f1093b6d5e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e",
    evidence_source: "aws_cloud.s3_bucket",
    worker_lane: "reducer.cloud",
    provenance_prefix: "rule_pack:aws-s3-logs-to",
    description:
      "Derives LOGS_TO edges from S3 server access logging targets. Runs in shadow mode until decision parity is proven.",
    granted_outputs: ["edge:LOGS_TO"],
    updated_at: "2026-12-27T07:41:52Z",
    created_at: "2026-12-01T12:00:00Z",
    readiness_phase: "shadow",
    rule_count: 2,
    inputs: ["aws_cloud.s3_bucket"],
    grants: [{ output: "edge:LOGS_TO", scope: "cloud.aws" }],
    rules: [
      { id: "access-log-target-bucket", kind: "join" },
      { id: "self-logging-skip", kind: "filter" },
    ],
    decision_counts: { admitted: 412, rejected: 9, ambiguous: 0 },
  },
  {
    name: "codeowners-ownership",
    version: "2.0.0",
    domain: "ownership",
    source: "builtin",
    status: "active",
    pack_digest: "sha256:5b2d8e4f6a1c3b7d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    evidence_source: "git.codeowners",
    worker_lane: "reducer.ownership",
    provenance_prefix: "rule_pack:codeowners-ownership",
    description:
      "Maps CODEOWNERS path patterns to owning teams for repositories and the workloads they build.",
    granted_outputs: { edges: ["OWNED_BY"], properties: ["owner_team"] },
    updated_at: "2026-12-29T00:12:40Z",
    created_at: "2026-10-14T16:30:00Z",
    readiness_phase: "serving",
    rule_count: 4,
    inputs: { facts: ["git.codeowners", "git.repository"] },
    grants: { OWNED_BY: "repository,workload", owner_team: "repository" },
    rules: [
      { id: "root-catch-all", kind: "match" },
      { id: "longest-path-wins", kind: "resolve" },
      { id: "team-handle-normalize", kind: "normalize" },
      { id: "empty-owner-skip", kind: "filter" },
    ],
    decision_counts: { admitted: 3104, rejected: 57, ambiguous: 18 },
  },
  {
    name: "k8s-workload-image",
    version: "1.4.3",
    domain: "kubernetes",
    source: "extension",
    status: "active",
    pack_digest: "sha256:c1e9d3b5a7f2e4c6b8d0a1f3e5c7b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3",
    evidence_source: "kubernetes_live.pod_spec",
    worker_lane: "reducer.kubernetes",
    provenance_prefix: "rule_pack:k8s-workload-image",
    description: "Binds running Kubernetes workloads to the OCI image digests in their pod specs.",
    granted_outputs: ["edge:RUNS_IMAGE", "property:image_digest"],
    updated_at: "2026-12-29T00:40:03Z",
    created_at: "2026-09-21T08:00:00Z",
    readiness_phase: "serving",
    rule_count: 3,
    inputs: ["kubernetes_live.pod_spec", "oci_registry.manifest"],
    grants: [
      { output: "edge:RUNS_IMAGE", scope: "kubernetes" },
      { output: "property:image_digest", scope: "kubernetes" },
    ],
    rules: [
      { id: "digest-pinned-image", kind: "join" },
      { id: "tag-resolved-digest", kind: "join" },
      { id: "init-container-skip", kind: "filter" },
    ],
    decision_counts: { admitted: 804, rejected: 31, ambiguous: 12 },
  },
];

export function toRulePackSummary(detail: RulePackDetail): RulePackSummary {
  return {
    name: detail.name,
    version: detail.version,
    domain: detail.domain,
    source: detail.source,
    status: detail.status,
    pack_digest: detail.pack_digest,
    evidence_source: detail.evidence_source,
    worker_lane: detail.worker_lane,
    provenance_prefix: detail.provenance_prefix,
    description: detail.description,
    granted_outputs: detail.granted_outputs,
    updated_at: detail.updated_at,
  };
}

export const RULE_PACK_SUMMARIES: readonly RulePackSummary[] =
  RULE_PACK_DETAILS.map(toRulePackSummary);

// Builds fixture provenance for a fact or edge produced by one of the
// synthetic rule packs above, so Atlas provenance and the rule-pack catalog
// always agree on name, version, digest, and evidence source.
export function fixtureRulePackProvenance(
  name: string,
  truthLevel: TruthLevel,
  matchedRules: readonly string[],
): ProvenanceRulePack {
  const pack = RULE_PACK_DETAILS.find((p) => p.name === name);
  if (!pack) throw new Error(`unknown fixture rule pack: ${name}`);
  return {
    name: pack.name,
    version: pack.version,
    pack_digest: pack.pack_digest,
    truth_level: truthLevel,
    evidence_source: pack.evidence_source,
    matched_rules: matchedRules,
  };
}
