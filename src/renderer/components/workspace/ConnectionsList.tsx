import React from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Trash2, ArrowRight } from 'lucide-react';
import type { WorkspaceConnection, WorkspaceProject } from '../../types/workspace';

interface ConnectionsListProps {
  connections: WorkspaceConnection[];
  workspaceProjects: WorkspaceProject[];
  onRemoveConnection: (id: string) => void;
}

const CONNECTION_TYPE_COLORS: Record<string, string> = {
  http: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  grpc: 'bg-purple-500/10 text-purple-500 border-purple-500/20',
  queue: 'bg-orange-500/10 text-orange-500 border-orange-500/20',
  database: 'bg-green-500/10 text-green-500 border-green-500/20',
  event: 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20',
  file: 'bg-gray-500/10 text-gray-500 border-gray-500/20',
};

export function ConnectionsList({
  connections,
  workspaceProjects,
  onRemoveConnection,
}: ConnectionsListProps) {
  const getProjectName = (wpId: string): string => {
    const wp = workspaceProjects.find((p) => p.id === wpId);
    return wp?.role || wp?.project.name || 'Unknown';
  };

  if (connections.length === 0) {
    return (
      <p className="py-2 text-sm italic text-muted-foreground">
        No connections defined. Add connections to map how projects interact.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {connections.map((conn) => (
        <div key={conn.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <span className="truncate font-medium">{getProjectName(conn.sourceProjectId)}</span>
          <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium">{getProjectName(conn.targetProjectId)}</span>
          <Badge
            variant="outline"
            className={`shrink-0 text-xs ${CONNECTION_TYPE_COLORS[conn.connectionType] ?? ''}`}
          >
            {conn.connectionType}
          </Badge>
          {conn.label && (
            <span className="truncate text-xs text-muted-foreground">{conn.label}</span>
          )}
          <div className="ml-auto shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRemoveConnection(conn.id)}
              className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
