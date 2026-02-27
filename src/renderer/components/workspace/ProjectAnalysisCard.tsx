import React from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Code2,
  Database,
  Server,
  ArrowRightLeft,
} from 'lucide-react';
import type { WorkspaceProject } from '../../types/workspace';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '../ui/collapsible';

interface ProjectAnalysisCardProps {
  workspaceProject: WorkspaceProject;
  onAnalyze: (workspaceProjectId: string, projectPath: string) => void;
  onRemove: (workspaceProjectId: string) => void;
}

export function ProjectAnalysisCard({
  workspaceProject,
  onAnalyze,
  onRemove,
}: ProjectAnalysisCardProps) {
  const { project, latestAnalysis, role } = workspaceProject;
  const isAnalyzing = latestAnalysis?.status === 'analyzing';

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <h4 className="truncate font-medium">{project.name}</h4>
          {role && (
            <Badge variant="outline" className="shrink-0 text-xs">
              {role}
            </Badge>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAnalyze(workspaceProject.id, project.path)}
            disabled={isAnalyzing}
            title={isAnalyzing ? 'Analyzing...' : 'Analyze project'}
          >
            {isAnalyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onRemove(workspaceProject.id)}
            className="text-muted-foreground hover:text-destructive"
            title="Remove from workspace"
          >
            &times;
          </Button>
        </div>
      </div>

      {/* Path */}
      <p className="truncate text-xs text-muted-foreground" title={project.path}>
        {project.path}
      </p>

      {/* Analysis status */}
      {!latestAnalysis && <p className="text-sm italic text-muted-foreground">Not analyzed yet</p>}

      {latestAnalysis?.status === 'failed' && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          Analysis failed
        </div>
      )}

      {latestAnalysis?.status === 'analyzing' && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Analyzing project...
        </div>
      )}

      {latestAnalysis?.status === 'complete' && (
        <div className="space-y-2">
          {/* Commit SHA */}
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3 w-3 text-green-500" />
            <span className="font-mono text-xs text-muted-foreground">
              {latestAnalysis.commitSha.slice(0, 8)}
            </span>
          </div>

          {/* Summary */}
          <p className="text-sm">{latestAnalysis.summary}</p>

          {/* Framework badges */}
          {latestAnalysis.frameworks.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {latestAnalysis.frameworks.map((fw) => (
                <Badge key={fw.name} variant="secondary" className="text-xs">
                  {fw.name}
                  {fw.version && <span className="ml-1 opacity-60">{fw.version}</span>}
                </Badge>
              ))}
            </div>
          )}

          {/* Stats row */}
          <div className="flex gap-4 text-xs text-muted-foreground">
            {latestAnalysis.endpoints.length > 0 && (
              <span className="flex items-center gap-1">
                <Code2 className="h-3 w-3" />
                {latestAnalysis.endpoints.length} endpoints
              </span>
            )}
            {latestAnalysis.dataStores.length > 0 && (
              <span className="flex items-center gap-1">
                <Database className="h-3 w-3" />
                {latestAnalysis.dataStores.length} data stores
              </span>
            )}
            {latestAnalysis.infrastructure.length > 0 && (
              <span className="flex items-center gap-1">
                <Server className="h-3 w-3" />
                {latestAnalysis.infrastructure.length} infra
              </span>
            )}
            {latestAnalysis.dataFlows.length > 0 && (
              <span className="flex items-center gap-1">
                <ArrowRightLeft className="h-3 w-3" />
                {latestAnalysis.dataFlows.length} flows
              </span>
            )}
          </div>

          {/* Expandable details */}
          {latestAnalysis.endpoints.length > 0 && (
            <Collapsible>
              <CollapsibleTrigger className="text-xs text-muted-foreground hover:text-foreground">
                Show endpoints
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto font-mono text-xs">
                  {latestAnalysis.endpoints.map((ep, i) => (
                    <div key={i} className="flex gap-2">
                      <span className="w-12 shrink-0 text-right text-blue-400">{ep.method}</span>
                      <span className="truncate">{ep.path}</span>
                    </div>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

          {latestAnalysis.components.length > 0 && (
            <Collapsible>
              <CollapsibleTrigger className="text-xs text-muted-foreground hover:text-foreground">
                Show components ({latestAnalysis.components.length})
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-xs">
                  {latestAnalysis.components.map((comp, i) => (
                    <div key={i} className="flex gap-2">
                      <Badge variant="outline" className="shrink-0 px-1 py-0 text-xs">
                        {comp.type}
                      </Badge>
                      <span className="truncate">{comp.name}</span>
                    </div>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}
    </div>
  );
}
