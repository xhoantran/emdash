import { ipcMain } from 'electron';
import { workspaceService } from '../services/WorkspaceService';
import { workspaceAnalysisService } from '../services/WorkspaceAnalysisService';
import { log } from '../lib/logger';
import type { ConnectionType } from '@shared/workspace';

export function registerWorkspaceIpc() {
  // ── Workspace CRUD ──────────────────────────────────────────────

  ipcMain.handle(
    'workspace:create',
    async (_event, args: { name: string; description?: string }) => {
      try {
        const workspace = await workspaceService.createWorkspace(args.name, args.description);
        return { success: true, data: workspace };
      } catch (error: any) {
        log.error('workspace:create failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:get', async (_event, args: { id: string }) => {
    try {
      const workspace = await workspaceService.getWorkspace(args.id);
      return { success: true, data: workspace };
    } catch (error: any) {
      log.error('workspace:get failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('workspace:get-all', async () => {
    try {
      const workspaces = await workspaceService.getAllWorkspaces();
      return { success: true, data: workspaces };
    } catch (error: any) {
      log.error('workspace:get-all failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(
    'workspace:update',
    async (
      _event,
      args: { id: string; name?: string; description?: string; metadata?: string }
    ) => {
      try {
        const { id, ...data } = args;
        await workspaceService.updateWorkspace(id, data);
        return { success: true };
      } catch (error: any) {
        log.error('workspace:update failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:delete', async (_event, args: { id: string }) => {
    try {
      await workspaceService.deleteWorkspace(args.id);
      return { success: true };
    } catch (error: any) {
      log.error('workspace:delete failed:', error);
      return { success: false, error: error.message };
    }
  });

  // ── Project association ─────────────────────────────────────────

  ipcMain.handle(
    'workspace:add-project',
    async (_event, args: { workspaceId: string; projectId: string; role?: string }) => {
      try {
        const wp = await workspaceService.addProject(args.workspaceId, args.projectId, args.role);
        return { success: true, data: wp };
      } catch (error: any) {
        log.error('workspace:add-project failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle(
    'workspace:remove-project',
    async (_event, args: { workspaceProjectId: string }) => {
      try {
        await workspaceService.removeProject(args.workspaceProjectId);
        return { success: true };
      } catch (error: any) {
        log.error('workspace:remove-project failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:get-projects', async (_event, args: { workspaceId: string }) => {
    try {
      const projects = await workspaceService.getWorkspaceProjects(args.workspaceId);
      return { success: true, data: projects };
    } catch (error: any) {
      log.error('workspace:get-projects failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(
    'workspace:update-project-role',
    async (_event, args: { workspaceProjectId: string; role: string }) => {
      try {
        await workspaceService.updateProjectRole(args.workspaceProjectId, args.role);
        return { success: true };
      } catch (error: any) {
        log.error('workspace:update-project-role failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:get-for-project', async (_event, args: { projectId: string }) => {
    try {
      const workspaces = await workspaceService.getWorkspacesForProject(args.projectId);
      return { success: true, data: workspaces };
    } catch (error: any) {
      log.error('workspace:get-for-project failed:', error);
      return { success: false, error: error.message };
    }
  });

  // ── Analysis ────────────────────────────────────────────────────

  ipcMain.handle(
    'workspace:analyze-project',
    async (_event, args: { workspaceProjectId: string; projectPath: string }) => {
      try {
        const result = await workspaceAnalysisService.analyzeProject(
          args.workspaceProjectId,
          args.projectPath
        );
        return { success: true, data: result };
      } catch (error: any) {
        log.error('workspace:analyze-project failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:get-analysis', async (_event, args: { workspaceProjectId: string }) => {
    try {
      const analysis = await workspaceService.getLatestAnalysis(args.workspaceProjectId);
      return { success: true, data: analysis };
    } catch (error: any) {
      log.error('workspace:get-analysis failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(
    'workspace:get-analysis-for-commit',
    async (_event, args: { workspaceProjectId: string; commitSha: string }) => {
      try {
        const analysis = await workspaceService.getAnalysisForCommit(
          args.workspaceProjectId,
          args.commitSha
        );
        return { success: true, data: analysis };
      } catch (error: any) {
        log.error('workspace:get-analysis-for-commit failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // ── Connections ─────────────────────────────────────────────────

  ipcMain.handle(
    'workspace:add-connection',
    async (
      _event,
      args: {
        workspaceId: string;
        sourceProjectId: string;
        targetProjectId: string;
        connectionType: ConnectionType;
        label?: string;
        metadata?: string;
      }
    ) => {
      try {
        const conn = await workspaceService.addConnection(args);
        return { success: true, data: conn };
      } catch (error: any) {
        log.error('workspace:add-connection failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  ipcMain.handle('workspace:remove-connection', async (_event, args: { id: string }) => {
    try {
      await workspaceService.removeConnection(args.id);
      return { success: true };
    } catch (error: any) {
      log.error('workspace:remove-connection failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('workspace:get-connections', async (_event, args: { workspaceId: string }) => {
    try {
      const connections = await workspaceService.getConnections(args.workspaceId);
      return { success: true, data: connections };
    } catch (error: any) {
      log.error('workspace:get-connections failed:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(
    'workspace:update-connection',
    async (
      _event,
      args: { id: string; connectionType?: string; label?: string; metadata?: string }
    ) => {
      try {
        const { id, ...data } = args;
        await workspaceService.updateConnection(id, data);
        return { success: true };
      } catch (error: any) {
        log.error('workspace:update-connection failed:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // ── Architecture (derived) ────────────────────────────────────────

  ipcMain.handle('workspace:get-architecture', async (_event, args: { workspaceId: string }) => {
    try {
      const architecture = await workspaceAnalysisService.getArchitecture(args.workspaceId);
      return { success: true, data: architecture };
    } catch (error: any) {
      log.error('workspace:get-architecture failed:', error);
      return { success: false, error: error.message };
    }
  });
}
