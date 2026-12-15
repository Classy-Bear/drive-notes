import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Network, Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { extractWikiLinks, normalizeLinkKey } from '@/lib/markdown';
import type { NoteItem } from '@/types';

interface GraphViewModalProps {
  open: boolean;
  notes: NoteItem[];
  contentMap: Record<string, string>;
  activeNoteId: string | null;
  onClose: () => void;
  onSelectNote: (noteId: string) => void;
  onFollowWikiLink: (title: string) => void;
}

interface GraphNode {
  id: string;
  title: string;
  noteId?: string;
  isGhost: boolean;
  degree: number;
  x: number;
  y: number;
}

interface GraphEdge {
  source: string;
  target: string;
}

const WIDTH = 780;
const HEIGHT = 480;

function computeGraphLayout(
  notes: NoteItem[],
  contentMap: Record<string, string>
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodesByKey = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeSet = new Set<string>();

  for (const note of notes) {
    const key = normalizeLinkKey(note.title);
    nodesByKey.set(key, {
      id: key,
      title: note.title,
      noteId: note.id,
      isGhost: false,
      degree: 0,
      x: WIDTH / 2,
      y: HEIGHT / 2,
    });
  }

  for (const note of notes) {
    const sourceKey = normalizeLinkKey(note.title);
    const text = contentMap[note.id] ?? note.content ?? '';
    const links = extractWikiLinks(text);
    for (const targetTitle of links) {
      const targetKey = normalizeLinkKey(targetTitle);
      if (targetKey === sourceKey) continue;
      if (!nodesByKey.has(targetKey)) {
        nodesByKey.set(targetKey, {
          id: targetKey,
          title: targetTitle,
          isGhost: true,
          degree: 0,
          x: WIDTH / 2,
          y: HEIGHT / 2,
        });
      }
      const edgeKey = [sourceKey, targetKey].sort().join('::');
      if (!edgeSet.has(edgeKey)) {
        edgeSet.add(edgeKey);
        edges.push({ source: sourceKey, target: targetKey });
        nodesByKey.get(sourceKey)!.degree += 1;
        nodesByKey.get(targetKey)!.degree += 1;
      }
    }
  }

  const nodes = Array.from(nodesByKey.values());
  const n = nodes.length;
  if (n === 0) return { nodes, edges };

  // Seed deterministic circle layout
  const radius = Math.min(WIDTH, HEIGHT) * 0.34;
  nodes.forEach((node, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    node.x = WIDTH / 2 + Math.cos(angle) * radius;
    node.y = HEIGHT / 2 + Math.sin(angle) * radius;
  });

  // Lightweight deterministic force relaxation
  const indexMap = new Map(nodes.map((node, i) => [node.id, i]));
  const vx = new Array<number>(n).fill(0);
  const vy = new Array<number>(n).fill(0);

  for (let step = 0; step < 75; step++) {
    // Repulsion
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = nodes[j].x - nodes[i].x;
        const dy = nodes[j].y - nodes[i].y;
        const distSq = dx * dx + dy * dy + 0.01;
        const dist = Math.sqrt(distSq);
        const force = 3200 / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        vx[i] -= fx;
        vy[i] -= fy;
        vx[j] += fx;
        vy[j] += fy;
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const a = indexMap.get(edge.source);
      const b = indexMap.get(edge.target);
      if (a === undefined || b === undefined) continue;
      const dx = nodes[b].x - nodes[a].x;
      const dy = nodes[b].y - nodes[a].y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const ideal = 120;
      const force = (dist - ideal) * 0.04;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      vx[a] += fx;
      vy[a] += fy;
      vx[b] -= fx;
      vy[b] -= fy;
    }

    // Center gravity & damping
    for (let i = 0; i < n; i++) {
      vx[i] += (WIDTH / 2 - nodes[i].x) * 0.015;
      vy[i] += (HEIGHT / 2 - nodes[i].y) * 0.015;
      vx[i] *= 0.82;
      vy[i] *= 0.82;
      nodes[i].x = Math.max(54, Math.min(WIDTH - 54, nodes[i].x + vx[i]));
      nodes[i].y = Math.max(44, Math.min(HEIGHT - 44, nodes[i].y + vy[i]));
    }
  }

  return { nodes, edges };
}

export const GraphViewModal: React.FC<GraphViewModalProps> = ({
  open,
  notes,
  contentMap,
  activeNoteId,
  onClose,
  onSelectNote,
  onFollowWikiLink,
}) => {
  const [filter, setFilter] = useState('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const dragRef = useRef<{ id: string; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const graph = useMemo(
    () => (open ? computeGraphLayout(notes, contentMap) : { nodes: [], edges: [] }),
    [open, notes, contentMap]
  );

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, { x: number; y: number }> = {};
    for (const node of graph.nodes) {
      initial[node.id] = { x: node.x, y: node.y };
    }
    setPositions(initial);
    setHoveredId(null);
    setFilter('');
  }, [open, graph]);

  const connectedToHovered = useMemo(() => {
    if (!hoveredId) return null;
    const set = new Set<string>([hoveredId]);
    for (const e of graph.edges) {
      if (e.source === hoveredId) set.add(e.target);
      if (e.target === hoveredId) set.add(e.source);
    }
    return set;
  }, [hoveredId, graph.edges]);

  const activeKey = useMemo(() => {
    const active = notes.find((n) => n.id === activeNoteId);
    return active ? normalizeLinkKey(active.title) : null;
  }, [notes, activeNoteId]);

  const query = filter.trim().toLowerCase();

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * HEIGHT;
    dragRef.current.moved = true;
    const nodeId = dragRef.current.id;
    setPositions((prev) => ({
      ...prev,
      [nodeId]: {
        x: Math.max(36, Math.min(WIDTH - 36, x)),
        y: Math.max(30, Math.min(HEIGHT - 30, y)),
      },
    }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(860px,calc(100vw-2rem))] p-0 overflow-hidden">
        <DialogHeader className="px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-7">
            <div>
              <DialogTitle>
                <Network className="h-4 w-4 text-primary" />
                <span>Knowledge Graph</span>
                <Badge variant="secondary" className="ml-1 font-normal">
                  {graph.nodes.length} nodes · {graph.edges.length} links
                </Badge>
              </DialogTitle>
              <DialogDescription className="mt-0.5">
                Hover a node to trace connections, drag to rearrange, or click any note to open it.
              </DialogDescription>
            </div>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Highlight node…"
                className="h-7 pl-8 text-xs"
              />
            </div>
          </div>
        </DialogHeader>

        <div className="relative bg-background">
          {graph.nodes.length === 0 ? (
            <div className="flex h-[380px] items-center justify-center text-sm text-muted-foreground">
              Create notes and link them with <code>[[wiki-links]]</code> to populate your graph.
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              className="h-[min(520px,62vh)] w-full select-none"
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
            >
              {/* Subtle dot grid */}
              <defs>
                <pattern id="graph-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1" fill="currentColor" className="text-border" opacity="0.55" />
                </pattern>
              </defs>
              <rect width={WIDTH} height={HEIGHT} fill="url(#graph-dots)" />

              {/* Edges */}
              {graph.edges.map((edge) => {
                const p1 = positions[edge.source];
                const p2 = positions[edge.target];
                if (!p1 || !p2) return null;
                const isHighlighted =
                  hoveredId && (edge.source === hoveredId || edge.target === hoveredId);
                const dimmed = hoveredId && !isHighlighted;
                return (
                  <line
                    key={`${edge.source}-${edge.target}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="currentColor"
                    strokeWidth={isHighlighted ? 2 : 1.15}
                    className={
                      isHighlighted
                        ? 'text-primary transition-all'
                        : 'text-muted-foreground/35 transition-all'
                    }
                    opacity={dimmed ? 0.14 : isHighlighted ? 0.9 : 0.55}
                  />
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((node) => {
                const pos = positions[node.id] ?? { x: node.x, y: node.y };
                const isActive = node.id === activeKey;
                const matchesQuery = !query || node.title.toLowerCase().includes(query);
                const isDimmed =
                  (connectedToHovered && !connectedToHovered.has(node.id)) ||
                  (query.length > 0 && !matchesQuery);
                const r = Math.min(14, 6 + node.degree * 1.4);

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    className="cursor-pointer"
                    opacity={isDimmed ? 0.2 : 1}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragRef.current = { id: node.id, moved: false };
                    }}
                    onClick={() => {
                      if (dragRef.current?.moved) return;
                      if (node.noteId) {
                        onSelectNote(node.noteId);
                      } else {
                        onFollowWikiLink(node.title);
                      }
                      onClose();
                    }}
                  >
                    {isActive && (
                      <circle
                        r={r + 5}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.5}
                        className="text-primary"
                        opacity={0.55}
                      />
                    )}
                    <circle
                      r={r}
                      fill="currentColor"
                      stroke="currentColor"
                      strokeWidth={node.isGhost ? 1.5 : 0}
                      strokeDasharray={node.isGhost ? '3 2' : undefined}
                      className={
                        node.isGhost
                          ? 'text-muted-foreground/30 stroke-primary/70'
                          : isActive || hoveredId === node.id
                            ? 'text-primary'
                            : 'text-foreground/75'
                      }
                    />
                    <text
                      y={r + 14}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isActive || hoveredId === node.id ? 600 : 500}
                      fill="currentColor"
                      className="text-foreground pointer-events-none"
                    >
                      {node.title.length > 22 ? `${node.title.slice(0, 21)}…` : node.title}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
