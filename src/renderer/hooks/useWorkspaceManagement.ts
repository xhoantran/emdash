import { useCallback, useState } from 'react';
import type {
  Workspace,
  WorkspaceProject,
  ProjectAnalysis,
  WorkspaceConnection,
} from '../types/workspace';
import { parseAnalysisRow } from '../types/workspace';
import type { Project } from '../types/app';
import type { SystemArchitecture } from '@shared/workspace';

interface UseWorkspaceManagementOptions {
  toast: (opts: any) => void;
}

export function useWorkspaceManagement(options: UseWorkspaceManagementOptions) {
  const { toast } = options;

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(null);
  const [workspaceProjects, setWorkspaceProjects] = useState<WorkspaceProject[]>([]);
  const [connections, setConnections] = useState<WorkspaceConnection[]>([]);
  const [architecture, setArchitecture] = useState<SystemArchitecture | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // ── Load workspaces ─────────────────────────────────────────────

  const loadWorkspaces = useCallback(async () => {
    try {
      const result = await window.electronAPI.workspaceGetAll();
      if (result.success && result.data) {
        setWorkspaces(result.data as Workspace[]);
      }
    } catch (err) {
      console.error('Failed to load workspaces:', err);
    }
  }, []);

  // ── Create workspace ────────────────────────────────────────────

  const createWorkspace = useCallback(
    async (name: string, description?: string): Promise<Workspace | null> => {
      try {
        const result = await window.electronAPI.workspaceCreate({ name, description });
        if (result.success && result.data) {
          const workspace = result.data as Workspace;
          setWorkspaces((prev) => [...prev, workspace]);
          toast({ title: `Workspace "${name}" created` });
          return workspace;
        } else {
          toast({
            title: 'Failed to create workspace',
            description: result.error,
            variant: 'destructive',
          });
          return null;
        }
      } catch (err) {
        console.error('Failed to create workspace:', err);
        return null;
      }
    },
    [toast]
  );

  // ── Delete workspace ────────────────────────────────────────────

  const deleteWorkspace = useCallback(
    async (id: string) => {
      try {
        const result = await window.electronAPI.workspaceDelete({ id });
        if (result.success) {
          setWorkspaces((prev) => prev.filter((w) => w.id !== id));
          if (selectedWorkspace?.id === id) {
            setSelectedWorkspace(null);
            setWorkspaceProjects([]);
            setConnections([]);
          }
          toast({ title: 'Workspace deleted' });
        }
      } catch (err) {
        console.error('Failed to delete workspace:', err);
      }
    },
    [selectedWorkspace, toast]
  );

  // ── Update workspace ────────────────────────────────────────────

  const updateWorkspace = useCallback(
    async (id: string, data: { name?: string; description?: string }) => {
      try {
        const result = await window.electronAPI.workspaceUpdate({ id, ...data });
        if (result.success) {
          setWorkspaces((prev) =>
            prev.map((w) =>
              w.id === id ? { ...w, ...data, updatedAt: new Date().toISOString() } : w
            )
          );
          if (selectedWorkspace?.id === id) {
            setSelectedWorkspace((prev) =>
              prev ? { ...prev, ...data, updatedAt: new Date().toISOString() } : prev
            );
          }
        }
      } catch (err) {
        console.error('Failed to update workspace:', err);
      }
    },
    [selectedWorkspace]
  );

  // ── Select workspace and load its data ──────────────────────────

  const selectWorkspace = useCallback(async (workspace: Workspace | null) => {
    setSelectedWorkspace(workspace);
    if (!workspace) {
      setWorkspaceProjects([]);
      setConnections([]);
      setArchitecture(null);
      return;
    }

    setIsLoading(true);
    try {
      const [projectsResult, connectionsResult, archResult] = await Promise.all([
        window.electronAPI.workspaceGetProjects({ workspaceId: workspace.id }),
        window.electronAPI.workspaceGetConnections({ workspaceId: workspace.id }),
        window.electronAPI.workspaceGetArchitecture({ workspaceId: workspace.id }),
      ]);

      if (projectsResult.success && projectsResult.data) {
        // Load latest analysis for each workspace project
        const wps: WorkspaceProject[] = await Promise.all(
          (projectsResult.data as any[]).map(async (wp) => {
            const analysisResult = await window.electronAPI.workspaceGetAnalysis({
              workspaceProjectId: wp.id,
            });
            return {
              ...wp,
              latestAnalysis:
                analysisResult.success && analysisResult.data
                  ? parseAnalysisRow(analysisResult.data)
                  : null,
            } as WorkspaceProject;
          })
        );
        setWorkspaceProjects(wps);
      }

      if (connectionsResult.success && connectionsResult.data) {
        setConnections(connectionsResult.data as WorkspaceConnection[]);
      }

      if (archResult.success && archResult.data) {
        setArchitecture(archResult.data);
      }
    } catch (err) {
      console.error('Failed to load workspace data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ── Refresh architecture (after analysis completes) ───────────

  const refreshArchitecture = useCallback(async () => {
    if (!selectedWorkspace) return;
    try {
      const result = await window.electronAPI.workspaceGetArchitecture({
        workspaceId: selectedWorkspace.id,
      });
      if (result.success && result.data) {
        setArchitecture(result.data);
      }
    } catch (err) {
      console.error('Failed to refresh architecture:', err);
    }
  }, [selectedWorkspace]);

  // ── Add project to workspace ────────────────────────────────────

  const addProject = useCallback(
    async (project: Project, role?: string) => {
      if (!selectedWorkspace) return;
      try {
        const result = await window.electronAPI.workspaceAddProject({
          workspaceId: selectedWorkspace.id,
          projectId: project.id,
          role,
        });
        if (result.success && result.data) {
          const wp: WorkspaceProject = {
            ...(result.data as any),
            project,
            latestAnalysis: null,
          };
          setWorkspaceProjects((prev) => [...prev, wp]);
          toast({ title: `Added "${project.name}" to workspace` });
        }
      } catch (err) {
        console.error('Failed to add project:', err);
      }
    },
    [selectedWorkspace, toast]
  );

  // ── Remove project from workspace ───────────────────────────────

  const removeProject = useCallback(async (workspaceProjectId: string) => {
    try {
      const result = await window.electronAPI.workspaceRemoveProject({ workspaceProjectId });
      if (result.success) {
        setWorkspaceProjects((prev) => prev.filter((wp) => wp.id !== workspaceProjectId));
      }
    } catch (err) {
      console.error('Failed to remove project:', err);
    }
  }, []);

  // ── Trigger project analysis ────────────────────────────────────

  const analyzeProject = useCallback(
    async (workspaceProjectId: string, projectPath: string): Promise<ProjectAnalysis | null> => {
      // Mark as analyzing in UI
      setWorkspaceProjects((prev) =>
        prev.map((wp) =>
          wp.id === workspaceProjectId
            ? {
                ...wp,
                latestAnalysis: {
                  id: 'pending',
                  workspaceProjectId,
                  commitSha: '',
                  status: 'analyzing' as const,
                  frameworks: [],
                  endpoints: [],
                  dataStores: [],
                  infrastructure: [],
                  dataFlows: [],
                  components: [],
                  summary: 'Analyzing...',
                  createdAt: new Date().toISOString(),
                },
              }
            : wp
        )
      );

      try {
        const result = await window.electronAPI.workspaceAnalyzeProject({
          workspaceProjectId,
          projectPath,
        });

        if (result.success && result.data) {
          // Re-fetch the analysis row for full data
          const analysisResult = await window.electronAPI.workspaceGetAnalysis({
            workspaceProjectId,
          });
          const analysis = analysisResult.success ? parseAnalysisRow(analysisResult.data) : null;

          setWorkspaceProjects((prev) =>
            prev.map((wp) =>
              wp.id === workspaceProjectId ? { ...wp, latestAnalysis: analysis } : wp
            )
          );

          toast({ title: 'Analysis complete' });
          // Refresh the derived architecture view
          refreshArchitecture();
          return analysis;
        } else {
          toast({
            title: 'Analysis failed',
            description: result.error,
            variant: 'destructive',
          });

          // Mark as failed
          setWorkspaceProjects((prev) =>
            prev.map((wp) =>
              wp.id === workspaceProjectId && wp.latestAnalysis
                ? {
                    ...wp,
                    latestAnalysis: { ...wp.latestAnalysis, status: 'failed' as const },
                  }
                : wp
            )
          );
          return null;
        }
      } catch (err) {
        console.error('Analysis error:', err);
        return null;
      }
    },
    [toast, refreshArchitecture]
  );

  // ── Add connection ──────────────────────────────────────────────

  const addConnection = useCallback(
    async (conn: {
      sourceProjectId: string;
      targetProjectId: string;
      connectionType: string;
      label?: string;
    }) => {
      if (!selectedWorkspace) return;
      try {
        const result = await window.electronAPI.workspaceAddConnection({
          workspaceId: selectedWorkspace.id,
          sourceProjectId: conn.sourceProjectId,
          targetProjectId: conn.targetProjectId,
          connectionType: conn.connectionType as any,
          label: conn.label,
        });
        if (result.success && result.data) {
          setConnections((prev) => [...prev, result.data as WorkspaceConnection]);
        }
      } catch (err) {
        console.error('Failed to add connection:', err);
      }
    },
    [selectedWorkspace]
  );

  // ── Remove connection ───────────────────────────────────────────

  const removeConnection = useCallback(async (id: string) => {
    try {
      const result = await window.electronAPI.workspaceRemoveConnection({ id });
      if (result.success) {
        setConnections((prev) => prev.filter((c) => c.id !== id));
      }
    } catch (err) {
      console.error('Failed to remove connection:', err);
    }
  }, []);

  return {
    workspaces,
    selectedWorkspace,
    workspaceProjects,
    connections,
    architecture,
    isLoading,
    loadWorkspaces,
    createWorkspace,
    deleteWorkspace,
    updateWorkspace,
    selectWorkspace,
    addProject,
    removeProject,
    analyzeProject,
    addConnection,
    removeConnection,
    refreshArchitecture,
  };
}
