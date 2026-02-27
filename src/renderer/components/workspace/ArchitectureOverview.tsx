import React from 'react';
import { Badge } from '../ui/badge';
import {
  Server,
  Database,
  Globe,
  Box,
  Layers,
  MonitorSmartphone,
  ArrowRight,
  MailOpen,
  Cloud,
} from 'lucide-react';
import type {
  ArchitectureNode,
  ArchitectureEdge,
  ArchitectureNodeKind,
  ArchitectureEdgeKind,
} from '@shared/workspace';

interface ArchitectureOverviewProps {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
}

export function ArchitectureOverview({ nodes, edges }: ArchitectureOverviewProps) {
  if (nodes.length === 0) {
    return (
      <p className="py-4 text-sm italic text-muted-foreground">
        No architecture data yet. Analyze projects to see the system topology.
      </p>
    );
  }

  // Separate nodes by kind
  const zones = nodes.filter((n) => n.kind === 'zone');
  const topLevelNodes = nodes.filter((n) => !n.parentId && n.kind !== 'zone');
  const childNodes = nodes.filter((n) => n.parentId);

  // Group children by parent
  const childrenByParent = new Map<string, ArchitectureNode[]>();
  for (const child of childNodes) {
    const list = childrenByParent.get(child.parentId!) ?? [];
    list.push(child);
    childrenByParent.set(child.parentId!, list);
  }

  return (
    <div className="space-y-4">
      {/* Zones with contained services */}
      {zones.map((zone) => {
        const children = childrenByParent.get(zone.id) ?? [];
        return (
          <ZoneCard key={zone.id} zone={zone} children={children} edges={edges} allNodes={nodes} />
        );
      })}

      {/* Top-level nodes not inside any zone */}
      {topLevelNodes.length > 0 && (
        <div className="space-y-2">
          {zones.length > 0 && (
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Standalone
            </h4>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {topLevelNodes.map((node) => (
              <NodeCard key={node.id} node={node} />
            ))}
          </div>
        </div>
      )}

      {/* Edges / Data Flow */}
      {edges.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Data Flow
          </h4>
          <div className="space-y-1">
            {edges.map((edge) => {
              const source = nodes.find((n) => n.id === edge.sourceId);
              const target = nodes.find((n) => n.id === edge.targetId);
              if (!source || !target) return null;
              return <EdgeRow key={edge.id} edge={edge} source={source} target={target} />;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Zone Card ────────────────────────────────────────────────────────────

function ZoneCard({
  zone,
  children,
  edges: _edges,
  allNodes: _allNodes,
}: {
  zone: ArchitectureNode;
  children: ArchitectureNode[];
  edges: ArchitectureEdge[];
  allNodes: ArchitectureNode[];
}) {
  return (
    <div className="rounded-lg border-2 border-dashed border-muted-foreground/20 bg-muted/10 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Layers className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{zone.label}</span>
        <Badge variant="outline" className="text-xs">
          zone
        </Badge>
        {typeof zone.meta.resourceCount === 'number' && zone.meta.resourceCount > 0 && (
          <span className="text-xs text-muted-foreground">
            {String(zone.meta.resourceCount)} resources
          </span>
        )}
      </div>

      {children.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {children.map((child) => (
            <NodeCard key={child.id} node={child} compact />
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-muted-foreground">No services placed in this zone</p>
      )}

      {/* Show compose services if present */}
      {Array.isArray(zone.meta.services) && (zone.meta.services as string[]).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {(zone.meta.services as string[]).map((svc) => (
            <Badge key={svc} variant="secondary" className="text-xs">
              {svc}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Node Card ────────────────────────────────────────────────────────────

function NodeCard({ node, compact }: { node: ArchitectureNode; compact?: boolean }) {
  const Icon = NODE_ICONS[node.kind] ?? Box;
  const colorClass = NODE_COLORS[node.kind] ?? 'text-muted-foreground';
  const frameworks = Array.isArray(node.meta.frameworks) ? (node.meta.frameworks as string[]) : [];
  const endpointCount = typeof node.meta.endpointCount === 'number' ? node.meta.endpointCount : 0;
  const dsType = typeof node.meta.type === 'string' ? node.meta.type : null;
  const connRef = typeof node.meta.connectionRef === 'string' ? node.meta.connectionRef : null;
  const resourceType = typeof node.meta.resourceType === 'string' ? node.meta.resourceType : null;

  return (
    <div className={`flex items-start gap-2 rounded-md border bg-card ${compact ? 'p-2' : 'p-3'}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${colorClass}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={`truncate font-medium ${compact ? 'text-xs' : 'text-sm'}`}>
            {node.label}
          </span>
          <Badge variant="outline" className="shrink-0 px-1 py-0 text-[10px]">
            {node.kind}
          </Badge>
        </div>

        {frameworks.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {frameworks.map((fw) => (
              <Badge key={fw} variant="secondary" className="px-1 py-0 text-[10px]">
                {fw}
              </Badge>
            ))}
          </div>
        )}

        {endpointCount > 0 && (
          <span className="mt-1 block text-[10px] text-muted-foreground">
            {endpointCount} endpoint(s)
          </span>
        )}

        {dsType && (node.kind === 'datastore' || node.kind === 'queue') && (
          <span className="mt-1 block text-[10px] text-muted-foreground">
            {dsType}
            {connRef ? ` (${connRef})` : ''}
          </span>
        )}

        {resourceType && (
          <span className="mt-1 block font-mono text-[10px] text-muted-foreground">
            {resourceType}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Edge Row ─────────────────────────────────────────────────────────────

function EdgeRow({
  edge,
  source,
  target,
}: {
  edge: ArchitectureEdge;
  source: ArchitectureNode;
  target: ArchitectureNode;
}) {
  const colorClass = EDGE_COLORS[edge.kind] ?? 'text-muted-foreground';

  return (
    <div className="flex items-center gap-2 py-0.5 text-xs">
      <span className="truncate font-medium">{source.label}</span>
      <ArrowRight className={`h-3 w-3 shrink-0 ${colorClass}`} />
      <span className="truncate font-medium">{target.label}</span>
      <Badge variant="outline" className={`shrink-0 px-1 py-0 text-[10px] ${colorClass}`}>
        {edge.kind.replace('_', ' ')}
      </Badge>
      {edge.label && (
        <span className="truncate text-[10px] text-muted-foreground">{edge.label}</span>
      )}
    </div>
  );
}

// ── Visual mappings ──────────────────────────────────────────────────────

const NODE_ICONS: Record<ArchitectureNodeKind, React.ElementType> = {
  service: Server,
  frontend: MonitorSmartphone,
  datastore: Database,
  queue: MailOpen,
  zone: Layers,
  gateway: Cloud,
  external: Globe,
};

const NODE_COLORS: Record<ArchitectureNodeKind, string> = {
  service: 'text-blue-500',
  frontend: 'text-purple-500',
  datastore: 'text-green-500',
  queue: 'text-orange-500',
  zone: 'text-muted-foreground',
  gateway: 'text-cyan-500',
  external: 'text-gray-400',
};

const EDGE_COLORS: Record<ArchitectureEdgeKind, string> = {
  http: 'text-blue-500',
  grpc: 'text-purple-500',
  ws: 'text-indigo-500',
  sql: 'text-green-500',
  nosql: 'text-emerald-500',
  cache: 'text-amber-500',
  queue_publish: 'text-orange-500',
  queue_consume: 'text-orange-400',
  file_io: 'text-gray-500',
  depends: 'text-muted-foreground',
};
