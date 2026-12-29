import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import type React from "react";

import { LAYER_COLORS, type GraphNode } from "../data/mockGraph";

interface Props {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly nodes: readonly GraphNode[];
  readonly onJump: (node: GraphNode) => void;
}

export function CommandPalette({ open, onOpenChange, nodes, onJump }: Props): React.JSX.Element {
  const [query, setQuery] = useState("");

  useShortcut("mod+k", (e) => {
    e.preventDefault();
    onOpenChange(!open);
  });

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter((n) =>
      [n.name, n.kind, n.domain, n.region, n.owner, n.layer].join(" ").toLowerCase().includes(q),
    );
  }, [nodes, query]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
    >
      <DialogBackdrop className="dialog-backdrop" />
      <DialogViewport className="dialog-viewport">
        <DialogContent className="dialog-content">
          <DialogTitle className="sr-only">Jump to any node in Eshu Atlas</DialogTitle>
          <div className="cmd-input-wrap">
            <Search size={15} color="#71717a" />
            <input
              autoFocus
              aria-label="Search nodes in Eshu Atlas"
              className="cmd-input"
              placeholder="Jump to service, repo, cloud cluster, CVE, or region…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span className="kbd">ESC</span>
          </div>
          <div className="cmd-results">
            {matches.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  textAlign: "center",
                  fontSize: 12.5,
                  color: "var(--text-subtle)",
                }}
              >
                No matching nodes in the spatial graph.
              </div>
            ) : (
              matches.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className="cmd-item"
                  onClick={() => {
                    onJump(node);
                    onOpenChange(false);
                    setQuery("");
                  }}
                >
                  <div className="cmd-item-left">
                    <span className="layer-dot" style={{ background: LAYER_COLORS[node.layer] }} />
                    <div>
                      <div style={{ fontWeight: 500 }}>{node.name}</div>
                      <div className="cmd-item-sub">
                        {node.kind} · {node.domain} · {node.region}
                      </div>
                    </div>
                  </div>
                  <span className="pill">{node.owner}</span>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}
