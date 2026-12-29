import type React from "react";

import { LAYER_COLORS, type GraphEdge, type GraphNode } from "../data/mockGraph";

interface Props {
  readonly focusNode: GraphNode;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly onSelectNode: (node: GraphNode) => void;
}

interface PlacedNode {
  node: GraphNode;
  x: number;
  y: number;
  w: number;
  h: number;
  role: "focal" | "upstream" | "downstream" | "impact";
}

export function ServiceBlastGraph({
  focusNode,
  nodes,
  edges,
  onSelectNode,
}: Props): React.JSX.Element {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const connectedEdges = edges.filter(
    (e) => e.source === focusNode.id || e.target === focusNode.id,
  );

  const upstream: GraphNode[] = [];
  const downstream: GraphNode[] = [];
  const impact: GraphNode[] = [];
  const seen = new Set<string>([focusNode.id]);

  for (const edge of connectedEdges) {
    const otherId = edge.source === focusNode.id ? edge.target : edge.source;
    if (seen.has(otherId)) continue;
    const other = nodeMap.get(otherId);
    if (!other) continue;
    seen.add(otherId);

    if (other.layer === "security" || other.layer === "incident") {
      impact.push(other);
    } else if (edge.target === focusNode.id || other.layer === "repo") {
      upstream.push(other);
    } else {
      downstream.push(other);
    }
  }

  const placed: PlacedNode[] = [];
  const cx = 480;
  const cy = 225;
  placed.push({ node: focusNode, x: cx - 138, y: cy - 50, w: 276, h: 100, role: "focal" });

  upstream.forEach((n, idx) => {
    const gap = 112;
    const startY = cy - ((upstream.length - 1) * gap) / 2;
    placed.push({ node: n, x: 44, y: startY + idx * gap - 40, w: 215, h: 80, role: "upstream" });
  });

  downstream.forEach((n, idx) => {
    const gap = 112;
    const startY = cy - ((downstream.length - 1) * gap) / 2;
    placed.push({ node: n, x: 705, y: startY + idx * gap - 40, w: 215, h: 80, role: "downstream" });
  });

  impact.forEach((n, idx) => {
    const gap = 270;
    const startX = cx - ((impact.length - 1) * gap) / 2;
    placed.push({ node: n, x: startX + idx * gap - 115, y: 425, w: 230, h: 78, role: "impact" });
  });

  const placedMap = new Map(placed.map((p) => [p.node.id, p]));

  return (
    <div className="graph-wrap">
      <svg
        className="graph-svg"
        viewBox="0 0 960 540"
        role="img"
        aria-label={`Provenance graph for ${focusNode.name}`}
      >
        <defs>
          <filter id="focal-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Edges */}
        {connectedEdges.map((edge) => {
          const a = placedMap.get(edge.source);
          const b = placedMap.get(edge.target);
          if (!a || !b) return null;

          const aCx = a.x + a.w / 2;
          const aCy = a.y + a.h / 2;
          const bCx = b.x + b.w / 2;
          const bCy = b.y + b.h / 2;

          let x1 = aCx;
          let y1 = aCy;
          let x2 = bCx;
          let y2 = bCy;

          if (Math.abs(bCx - aCx) > Math.abs(bCy - aCy)) {
            x1 = bCx > aCx ? a.x + a.w : a.x;
            x2 = bCx > aCx ? b.x : b.x + b.w;
          } else {
            y1 = bCy > aCy ? a.y + a.h : a.y;
            y2 = bCy > aCy ? b.y : b.y + b.h;
          }

          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          const c1x = Math.abs(bCx - aCx) > Math.abs(bCy - aCy) ? mx : x1;
          const c1y = Math.abs(bCx - aCx) > Math.abs(bCy - aCy) ? y1 : my;
          const c2x = Math.abs(bCx - aCx) > Math.abs(bCy - aCy) ? mx : x2;
          const c2y = Math.abs(bCx - aCx) > Math.abs(bCy - aCy) ? y2 : my;

          const stroke =
            edge.verb === "AFFECTS" ? "#fb7185" : edge.verb === "ON_CALL" ? "#fbbf24" : "#52525b";

          return (
            <g key={edge.id}>
              <path
                d={`M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`}
                fill="none"
                stroke={stroke}
                strokeWidth={edge.verb === "AFFECTS" ? 1.8 : 1.4}
                strokeDasharray={edge.confidence === "inferred" ? "4 4" : undefined}
              />
              <rect
                x={mx - 40}
                y={my - 10}
                width={80}
                height={20}
                rx={5}
                fill="#111115"
                stroke="#27272a"
              />
              <text
                x={mx}
                y={my + 3.5}
                textAnchor="middle"
                fill="#a1a1aa"
                fontSize="9.5"
                fontFamily="Geist Mono, ui-monospace, monospace"
              >
                {edge.verb}
              </text>
            </g>
          );
        })}

        {/* Nodes */}
        {placed.map(({ node, x, y, w, h, role }) => {
          const accent = LAYER_COLORS[node.layer];
          const isFocal = role === "focal";
          return (
            <g
              key={node.id}
              className="graph-node-card"
              role="button"
              tabIndex={0}
              aria-label={`Select ${node.name} (${node.kind})`}
              onClick={() => onSelectNode(node)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectNode(node);
                }
              }}
            >
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={11}
                fill={isFocal ? "#131720" : "#111115"}
                stroke={isFocal ? accent : "#27272a"}
                strokeWidth={isFocal ? 1.8 : 1.1}
                filter={isFocal ? "url(#focal-glow)" : undefined}
              />
              <rect x={x} y={y + 12} width={3} height={h - 24} rx={2} fill={accent} />

              <circle cx={x + 20} cy={y + 24} r={5} fill={accent} />
              <text
                x={x + 33}
                y={y + 28}
                fill="#fafafa"
                fontSize={isFocal ? "14" : "12.5"}
                fontWeight="600"
                fontFamily="Inter, sans-serif"
              >
                {node.name}
              </text>
              <text
                x={x + 33}
                y={y + 46}
                fill="#a1a1aa"
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {node.kind} · {node.region}
              </text>
              <text
                x={x + 18}
                y={y + h - 14}
                fill="#71717a"
                fontSize="10.5"
                fontFamily="Geist Mono, ui-monospace, monospace"
              >
                {isFocal
                  ? `${node.tier ?? "service"} · ${node.replicas ?? node.owner} · truth:${node.truthLevel}`
                  : `owner:${node.owner} · ${node.latencyMs}ms`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
