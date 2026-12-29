import type React from "react";
import { useEffect, useRef, useState } from "react";

import { LAYER_COLORS, type GraphEdge, type GraphNode, type NodeLayer } from "../data/mockGraph";

interface Props {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly activeLayers: ReadonlySet<NodeLayer>;
  readonly selectedId: string;
  readonly autoRotate: boolean;
  readonly zoom: number;
  readonly onSelect: (node: GraphNode) => void;
  readonly onFocusGraph: (node: GraphNode) => void;
  readonly onZoomChange: (next: number) => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjectedNode {
  node: GraphNode;
  sx: number;
  sy: number;
  z: number;
  scale: number;
}

function latLonToVec3(latDeg: number, lonDeg: number, r = 1): Vec3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  return {
    x: r * Math.cos(lat) * Math.sin(lon),
    y: -r * Math.sin(lat),
    z: r * Math.cos(lat) * Math.cos(lon),
  };
}

function rotatePoint(p: Vec3, rotY: number, rotX: number): Vec3 {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;

  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;
  return { x: x1, y: y2, z: z2 };
}

export function KnowledgeGlobe({
  nodes,
  edges,
  activeLayers,
  selectedId,
  autoRotate,
  zoom,
  onSelect,
  onFocusGraph,
  onZoomChange,
}: Props): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotRef = useRef({
    y: 1.25,
    x: 0.35,
    targetY: null as number | null,
    targetX: null as number | null,
  });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0, moved: false });
  const projectedRef = useRef<ProjectedNode[]>([]);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const [hovered, setHovered] = useState<{ node: GraphNode; x: number; y: number } | null>(null);

  // Attach native non-passive wheel listener so preventDefault works without browser warnings.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = Math.max(0.7, Math.min(1.65, zoomRef.current - e.deltaY * 0.0008));
      onZoomChangeRef.current(next);
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  // Smoothly fly camera toward newly selected node
  useEffect(() => {
    const selected = nodes.find((n) => n.id === selectedId);
    if (!selected) return;
    rotRef.current.targetY = -(selected.lon * Math.PI) / 180;
    rotRef.current.targetX = ((selected.lat * Math.PI) / 180) * 0.65;
  }, [selectedId, nodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let t = 0;

    const visibleNodes = nodes.filter((n) => activeLayers.has(n.layer));
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
    const nodeById = new Map(visibleNodes.map((n) => [n.id, n]));

    const render = () => {
      t += 0.008;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (
        canvas.width !== Math.floor(rect.width * dpr) ||
        canvas.height !== Math.floor(rect.height * dpr)
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      // Update rotation (fly-to target or gentle auto-orbit)
      const rot = rotRef.current;
      if (!dragRef.current.active) {
        if (rot.targetY !== null && rot.targetX !== null) {
          const dy = Math.atan2(Math.sin(rot.targetY - rot.y), Math.cos(rot.targetY - rot.y));
          const dx = rot.targetX - rot.x;
          rot.y += dy * 0.08;
          rot.x += dx * 0.08;
          if (Math.abs(dy) < 0.006 && Math.abs(dx) < 0.006) {
            rot.targetY = null;
            rot.targetX = null;
          }
        } else if (autoRotate) {
          rot.y += 0.0022;
        }
      }

      const cx = w / 2;
      const cy = h / 2 + 6;
      const radius = Math.min(w, h) * 0.34 * zoom;

      // Outer atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.24);
      halo.addColorStop(0, "rgba(34, 211, 238, 0.04)");
      halo.addColorStop(0.65, "rgba(34, 211, 238, 0.06)");
      halo.addColorStop(1, "rgba(9, 9, 11, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.24, 0, Math.PI * 2);
      ctx.fill();

      // Core dark sphere fill
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.25,
        cy - radius * 0.25,
        radius * 0.1,
        cx,
        cy,
        radius,
      );
      sphereGrad.addColorStop(0, "rgba(24, 24, 30, 0.92)");
      sphereGrad.addColorStop(0.7, "rgba(13, 13, 18, 0.94)");
      sphereGrad.addColorStop(1, "rgba(9, 9, 12, 0.98)");
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Sphere rim
      ctx.strokeStyle = "rgba(63, 63, 70, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const project = (p: Vec3) => {
        const r = rotatePoint(p, rot.y, rot.x);
        const persp = 2.9 / (2.9 - r.z * 0.55);
        return {
          sx: cx + r.x * radius * persp,
          sy: cy + r.y * radius * persp,
          z: r.z,
          scale: persp,
        };
      };

      // Latitude & Longitude wireframe hairlines
      ctx.strokeStyle = "rgba(161, 161, 170, 0.11)";
      ctx.lineWidth = 0.85;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 8) {
          const p = project(latLonToVec3(lat, lon));
          if (p.z < -0.15) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -84; lat <= 84; lat += 8) {
          const p = project(latLonToVec3(lat, lon));
          if (p.z < -0.15) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
        ctx.stroke();
      }

      // Draw curved geodesic arcs
      for (let idx = 0; idx < visibleEdges.length; idx++) {
        const edge = visibleEdges[idx];
        const a = nodeById.get(edge.source);
        const b = nodeById.get(edge.target);
        if (!a || !b) continue;

        const va = latLonToVec3(a.lat, a.lon);
        const vb = latLonToVec3(b.lat, b.lon);
        const mid = {
          x: (va.x + vb.x) * 0.5,
          y: (va.y + vb.y) * 0.5,
          z: (va.z + vb.z) * 0.5,
        };
        const len = Math.hypot(mid.x, mid.y, mid.z) || 1;
        const lift = 1.24;
        const ctrl = { x: (mid.x / len) * lift, y: (mid.y / len) * lift, z: (mid.z / len) * lift };

        const pa = project(va);
        const pb = project(vb);
        const pc = project(ctrl);

        const isHighlighted = edge.source === selectedId || edge.target === selectedId;
        const frontAlpha = Math.max(0.08, ((pa.z + pb.z) * 0.5 + 1.1) * 0.32);

        ctx.strokeStyle = isHighlighted
          ? edge.verb === "AFFECTS"
            ? "rgba(251, 113, 133, 0.85)"
            : "rgba(34, 211, 238, 0.78)"
          : `rgba(148, 163, 184, ${frontAlpha.toFixed(2)})`;
        ctx.lineWidth = isHighlighted ? 1.8 : 0.9;
        ctx.beginPath();
        ctx.moveTo(pa.sx, pa.sy);
        ctx.quadraticCurveTo(pc.sx, pc.sy, pb.sx, pb.sy);
        ctx.stroke();

        // Animated pulse dot along highlighted or front arcs
        if (isHighlighted || (pa.z > 0.1 && pb.z > 0.1)) {
          const u = (t * 0.9 + idx * 0.17) % 1;
          const inv = 1 - u;
          const px = inv * inv * pa.sx + 2 * inv * u * pc.sx + u * u * pb.sx;
          const py = inv * inv * pa.sy + 2 * inv * u * pc.sy + u * u * pb.sy;
          ctx.fillStyle = isHighlighted ? "#22d3ee" : "rgba(226, 232, 240, 0.6)";
          ctx.beginPath();
          ctx.arc(px, py, isHighlighted ? 2.6 : 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Project & depth-sort nodes
      const projected: ProjectedNode[] = visibleNodes
        .map((node) => {
          const p = project(latLonToVec3(node.lat, node.lon));
          return { node, ...p };
        })
        .sort((a, b) => a.z - b.z);
      projectedRef.current = projected;

      // Render nodes and crisp front-hemisphere labels
      for (const item of projected) {
        const { node, sx, sy, z, scale } = item;
        const color = LAYER_COLORS[node.layer];
        const isSelected = node.id === selectedId;
        const alpha = z < -0.15 ? 0.24 : Math.min(1, 0.55 + (z + 0.2) * 0.55);
        const r = (isSelected ? 7.2 : node.tier === "tier-1" ? 5.6 : 4.5) * Math.min(1.2, scale);

        if (isSelected) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.45 + Math.sin(t * 5) * 0.2;
          ctx.beginPath();
          ctx.arc(sx, sy, r + 7, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.globalAlpha = alpha;
        ctx.shadowColor = color;
        ctx.shadowBlur = isSelected ? 16 : 8;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = "#09090b";
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.36, 0, Math.PI * 2);
        ctx.fill();

        if (isSelected || z > 0.28) {
          ctx.globalAlpha = isSelected ? 0.98 : Math.min(0.86, (z - 0.1) * 1.1);
          ctx.font = `${isSelected ? "600 " : "500 "}11px "Geist Mono", ui-monospace, monospace`;
          const text = node.name;
          const tw = ctx.measureText(text).width;
          const lx = sx + r + 8;
          const ly = sy - 9;

          ctx.fillStyle = "rgba(12, 12, 16, 0.86)";
          ctx.strokeStyle = isSelected ? color : "rgba(63, 63, 70, 0.7)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(lx - 5, ly - 10, tw + 10, 18, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isSelected ? "#fafafa" : "#d4d4d8";
          ctx.fillText(text, lx, ly + 3);
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [nodes, edges, activeLayers, selectedId, autoRotate, zoom]);

  const hitTest = (clientX: number, clientY: number): ProjectedNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // Check front-most first
    for (let i = projectedRef.current.length - 1; i >= 0; i--) {
      const item = projectedRef.current[i];
      if (item.z < -0.35) continue;
      if (Math.hypot(item.sx - x, item.sy - y) <= 15) {
        return item;
      }
    }
    return null;
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className="globe-canvas"
        onPointerDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false };
          rotRef.current.targetY = null;
          rotRef.current.targetX = null;
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragRef.current.active) {
            const dx = e.clientX - dragRef.current.lastX;
            const dy = e.clientY - dragRef.current.lastY;
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragRef.current.moved = true;
            rotRef.current.y += dx * 0.0065;
            rotRef.current.x = Math.max(-1.1, Math.min(1.1, rotRef.current.x + dy * 0.0065));
            dragRef.current.lastX = e.clientX;
            dragRef.current.lastY = e.clientY;
            setHovered(null);
            return;
          }
          const hit = hitTest(e.clientX, e.clientY);
          const rect = canvasRef.current?.getBoundingClientRect();
          if (hit && rect) {
            setHovered({
              node: hit.node,
              x: Math.min(rect.width - 210, e.clientX - rect.left + 14),
              y: Math.max(60, e.clientY - rect.top - 10),
            });
          } else {
            setHovered(null);
          }
        }}
        onPointerUp={(e) => {
          const wasMoved = dragRef.current.moved;
          dragRef.current.active = false;
          if (!wasMoved) {
            const hit = hitTest(e.clientX, e.clientY);
            if (hit) onSelect(hit.node);
          }
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
        onDoubleClick={(e) => {
          const hit = hitTest(e.clientX, e.clientY);
          if (hit) onFocusGraph(hit.node);
        }}
      />
      {hovered ? (
        <div className="hover-tooltip" style={{ left: hovered.x, top: hovered.y }}>
          <div className="tt-title">
            <span className="layer-dot" style={{ background: LAYER_COLORS[hovered.node.layer] }} />
            {hovered.node.name}
          </div>
          <div className="tt-meta">
            {hovered.node.kind} · {hovered.node.region} · {hovered.node.latencyMs}ms
          </div>
          <div className="tt-meta">Click to inspect · Double-click to open graph</div>
        </div>
      ) : null}
    </>
  );
}
