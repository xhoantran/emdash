import React, { useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Plus, Loader2, Network, Pencil, Check, X } from 'lucide-react';
import { ProjectAnalysisCard } from './ProjectAnalysisCard';
import { ArchitectureOverview } from './ArchitectureOverview';
import type { Workspace, WorkspaceProject } from '../../types/workspace';
import type { Project } from '../../types/app';
import type { SystemArchitecture } from '@shared/workspace';

interface WorkspaceViewProps {
  workspace: Workspace;
  workspaceProjects: WorkspaceProject[];
  architecture: SystemArchitecture | null;
  allProjects: Project[];
  isLoading: boolean;
  onUpdateWorkspace: (id: string, data: { name?: string; description?: string }) => void;
  onAnalyzeProject: (workspaceProjectId: string, projectPath: string) => void;
  onAddProject: (project: Project, role?: string) => void;
  onRemoveProject: (workspaceProjectId: string) => void;
}

export function WorkspaceView({
  workspace,
  workspaceProjects,
  architecture,
  allProjects,
  isLoading,
  onUpdateWorkspace,
  onAnalyzeProject,
  onAddProject,
  onRemoveProject,
}: WorkspaceViewProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(workspace.name);
  const [showAddProject, setShowAddProject] = useState(false);

  // Projects not yet in this workspace
  const availableProjects = allProjects.filter(
    (p) => !workspaceProjects.some((wp) => wp.projectId === p.id)
  );

  const handleSaveName = () => {
    if (editName.trim() && editName.trim() !== workspace.name) {
      onUpdateWorkspace(workspace.id, { name: editName.trim() });
    }
    setIsEditingName(false);
  };

  const handleAnalyzeAll = () => {
    for (const wp of workspaceProjects) {
      onAnalyzeProject(wp.id, wp.project.path);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
        {/* Header */}
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <Network className="h-6 w-6 text-muted-foreground" />
            {isEditingName ? (
              <div className="flex items-center gap-2">
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-auto py-1 text-xl font-semibold"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') setIsEditingName(false);
                  }}
                />
                <Button variant="ghost" size="sm" onClick={handleSaveName}>
                  <Check className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setIsEditingName(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <h2
                className="cursor-pointer text-xl font-semibold hover:text-muted-foreground"
                onClick={() => {
                  setEditName(workspace.name);
                  setIsEditingName(true);
                }}
              >
                {workspace.name}
                <Pencil className="ml-2 inline h-3 w-3 opacity-0 group-hover:opacity-100" />
              </h2>
            )}
          </div>
          {workspace.description && (
            <p className="text-sm text-muted-foreground">{workspace.description}</p>
          )}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">
              {workspaceProjects.length} project{workspaceProjects.length !== 1 ? 's' : ''}
            </Badge>
            {architecture && architecture.nodes.length > 0 && (
              <Badge variant="secondary">
                {architecture.nodes.length} node{architecture.nodes.length !== 1 ? 's' : ''}
              </Badge>
            )}
          </div>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {!isLoading && (
          <>
            {/* Projects Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Projects
                </h3>
                <div className="flex gap-2">
                  {workspaceProjects.length > 0 && (
                    <Button variant="outline" size="sm" onClick={handleAnalyzeAll}>
                      Analyze All
                    </Button>
                  )}
                  {availableProjects.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowAddProject(!showAddProject)}
                    >
                      <Plus className="mr-1 h-4 w-4" />
                      Add Project
                    </Button>
                  )}
                </div>
              </div>

              {/* Add project inline */}
              {showAddProject && (
                <AddProjectInline
                  availableProjects={availableProjects}
                  onAdd={(project, role) => {
                    onAddProject(project, role);
                    setShowAddProject(false);
                  }}
                  onCancel={() => setShowAddProject(false)}
                />
              )}

              {workspaceProjects.length === 0 && !showAddProject && (
                <p className="py-4 text-sm italic text-muted-foreground">
                  No projects yet. Add existing projects to this workspace to start building
                  context.
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {workspaceProjects.map((wp) => (
                  <ProjectAnalysisCard
                    key={wp.id}
                    workspaceProject={wp}
                    onAnalyze={onAnalyzeProject}
                    onRemove={onRemoveProject}
                  />
                ))}
              </div>
            </section>

            {/* Architecture Section — derived from analysis */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Architecture
                </h3>
              </div>
              <ArchitectureOverview
                nodes={architecture?.nodes ?? []}
                edges={architecture?.edges ?? []}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

// ── Inline Add Project ────────────────────────────────────────────────

function AddProjectInline({
  availableProjects,
  onAdd,
  onCancel,
}: {
  availableProjects: Project[];
  onAdd: (project: Project, role?: string) => void;
  onCancel: () => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [role, setRole] = useState('');

  const selectedProject = availableProjects.find((p) => p.id === selectedId);

  return (
    <div className="flex items-end gap-2 rounded-md border bg-muted/30 p-3">
      <div className="flex-1 space-y-1">
        <label className="text-xs font-medium">Project</label>
        <Select value={selectedId} onValueChange={setSelectedId}>
          <SelectTrigger>
            <SelectValue placeholder="Select a project..." />
          </SelectTrigger>
          <SelectContent>
            {availableProjects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="w-40 space-y-1">
        <label className="text-xs font-medium">Role (optional)</label>
        <Input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="e.g., api-gateway"
        />
      </div>
      <Button
        size="sm"
        onClick={() => selectedProject && onAdd(selectedProject, role || undefined)}
        disabled={!selectedProject}
      >
        Add
      </Button>
      <Button variant="ghost" size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
