import { eq, and, desc } from 'drizzle-orm';
import { getDrizzleClient } from '../db/drizzleClient';
import {
  workspaces,
  workspaceProjects,
  projectAnalyses,
  workspaceConnections,
  projects as projectsTable,
  type WorkspaceRow,
  type WorkspaceProjectRow,
  type ProjectAnalysisRow,
  type WorkspaceConnectionRow,
  type ProjectRow,
} from '../db/schema';
import type { ConnectionType } from '@shared/workspace';
import { log } from '../lib/logger';
import { randomUUID } from 'crypto';

export interface WorkspaceProjectWithProject extends WorkspaceProjectRow {
  project: ProjectRow;
}

export class WorkspaceService {
  // ── Workspace CRUD ────────────────────────────────────────────────

  async createWorkspace(name: string, description?: string): Promise<WorkspaceRow> {
    const { db } = await getDrizzleClient();
    const id = randomUUID();
    const now = new Date().toISOString();

    await db.insert(workspaces).values({
      id,
      name,
      description: description ?? null,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    });

    const rows = await db.select().from(workspaces).where(eq(workspaces.id, id));
    return rows[0]!;
  }

  async getWorkspace(id: string): Promise<WorkspaceRow | null> {
    const { db } = await getDrizzleClient();
    const rows = await db.select().from(workspaces).where(eq(workspaces.id, id));
    return rows[0] ?? null;
  }

  async getAllWorkspaces(): Promise<WorkspaceRow[]> {
    const { db } = await getDrizzleClient();
    return db.select().from(workspaces);
  }

  async updateWorkspace(
    id: string,
    data: { name?: string; description?: string; metadata?: string }
  ): Promise<void> {
    const { db } = await getDrizzleClient();
    await db
      .update(workspaces)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(eq(workspaces.id, id));
  }

  async deleteWorkspace(id: string): Promise<void> {
    const { db } = await getDrizzleClient();
    await db.delete(workspaces).where(eq(workspaces.id, id));
    log.info(`Deleted workspace ${id}`);
  }

  // ── Project association ───────────────────────────────────────────

  async addProject(
    workspaceId: string,
    projectId: string,
    role?: string
  ): Promise<WorkspaceProjectRow> {
    const { db } = await getDrizzleClient();
    const id = randomUUID();

    // Get max display order for this workspace
    const existing = await db
      .select()
      .from(workspaceProjects)
      .where(eq(workspaceProjects.workspaceId, workspaceId));
    const maxOrder = existing.reduce((max, wp) => Math.max(max, wp.displayOrder), -1);

    await db.insert(workspaceProjects).values({
      id,
      workspaceId,
      projectId,
      role: role ?? null,
      displayOrder: maxOrder + 1,
      metadata: null,
    });

    const rows = await db.select().from(workspaceProjects).where(eq(workspaceProjects.id, id));
    return rows[0]!;
  }

  async removeProject(workspaceProjectId: string): Promise<void> {
    const { db } = await getDrizzleClient();
    await db.delete(workspaceProjects).where(eq(workspaceProjects.id, workspaceProjectId));
  }

  async getWorkspaceProjects(workspaceId: string): Promise<WorkspaceProjectWithProject[]> {
    const { db } = await getDrizzleClient();
    const wps = await db
      .select()
      .from(workspaceProjects)
      .where(eq(workspaceProjects.workspaceId, workspaceId));

    const results: WorkspaceProjectWithProject[] = [];
    for (const wp of wps) {
      const projectRows = await db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, wp.projectId));
      if (projectRows[0]) {
        results.push({ ...wp, project: projectRows[0] });
      }
    }

    return results.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async getWorkspacesForProject(projectId: string): Promise<WorkspaceRow[]> {
    const { db } = await getDrizzleClient();
    const wps = await db
      .select()
      .from(workspaceProjects)
      .where(eq(workspaceProjects.projectId, projectId));

    const result: WorkspaceRow[] = [];
    for (const wp of wps) {
      const rows = await db.select().from(workspaces).where(eq(workspaces.id, wp.workspaceId));
      if (rows[0]) result.push(rows[0]);
    }
    return result;
  }

  async updateProjectRole(workspaceProjectId: string, role: string): Promise<void> {
    const { db } = await getDrizzleClient();
    await db
      .update(workspaceProjects)
      .set({ role })
      .where(eq(workspaceProjects.id, workspaceProjectId));
  }

  // ── Connections ───────────────────────────────────────────────────

  async addConnection(conn: {
    workspaceId: string;
    sourceProjectId: string;
    targetProjectId: string;
    connectionType: ConnectionType;
    label?: string;
    metadata?: string;
  }): Promise<WorkspaceConnectionRow> {
    const { db } = await getDrizzleClient();
    const id = randomUUID();

    await db.insert(workspaceConnections).values({
      id,
      workspaceId: conn.workspaceId,
      sourceProjectId: conn.sourceProjectId,
      targetProjectId: conn.targetProjectId,
      connectionType: conn.connectionType,
      label: conn.label ?? null,
      metadata: conn.metadata ?? null,
    });

    const rows = await db
      .select()
      .from(workspaceConnections)
      .where(eq(workspaceConnections.id, id));
    return rows[0]!;
  }

  async removeConnection(id: string): Promise<void> {
    const { db } = await getDrizzleClient();
    await db.delete(workspaceConnections).where(eq(workspaceConnections.id, id));
  }

  async getConnections(workspaceId: string): Promise<WorkspaceConnectionRow[]> {
    const { db } = await getDrizzleClient();
    return db
      .select()
      .from(workspaceConnections)
      .where(eq(workspaceConnections.workspaceId, workspaceId));
  }

  async updateConnection(
    id: string,
    data: { connectionType?: string; label?: string; metadata?: string }
  ): Promise<void> {
    const { db } = await getDrizzleClient();
    await db.update(workspaceConnections).set(data).where(eq(workspaceConnections.id, id));
  }

  // ── Analysis ──────────────────────────────────────────────────────

  async getLatestAnalysis(workspaceProjectId: string): Promise<ProjectAnalysisRow | null> {
    const { db } = await getDrizzleClient();
    const rows = await db
      .select()
      .from(projectAnalyses)
      .where(eq(projectAnalyses.workspaceProjectId, workspaceProjectId))
      .orderBy(desc(projectAnalyses.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  async getAnalysisForCommit(
    workspaceProjectId: string,
    commitSha: string
  ): Promise<ProjectAnalysisRow | null> {
    const { db } = await getDrizzleClient();
    const rows = await db
      .select()
      .from(projectAnalyses)
      .where(
        and(
          eq(projectAnalyses.workspaceProjectId, workspaceProjectId),
          eq(projectAnalyses.commitSha, commitSha)
        )
      );
    return rows[0] ?? null;
  }

  async saveAnalysis(analysis: {
    workspaceProjectId: string;
    commitSha: string;
    status: string;
    framework?: string;
    endpoints?: string;
    dataStores?: string;
    infrastructure?: string;
    dataFlows?: string;
    components?: string;
    summary?: string;
    analysisLog?: string;
  }): Promise<ProjectAnalysisRow> {
    const { db } = await getDrizzleClient();
    const id = randomUUID();

    await db.insert(projectAnalyses).values({
      id,
      workspaceProjectId: analysis.workspaceProjectId,
      commitSha: analysis.commitSha,
      status: analysis.status,
      framework: analysis.framework ?? null,
      endpoints: analysis.endpoints ?? null,
      dataStores: analysis.dataStores ?? null,
      infrastructure: analysis.infrastructure ?? null,
      dataFlows: analysis.dataFlows ?? null,
      components: analysis.components ?? null,
      summary: analysis.summary ?? null,
      analysisLog: analysis.analysisLog ?? null,
    });

    const rows = await db.select().from(projectAnalyses).where(eq(projectAnalyses.id, id));
    return rows[0]!;
  }

  async updateAnalysis(
    id: string,
    data: {
      status?: string;
      framework?: string;
      endpoints?: string;
      dataStores?: string;
      infrastructure?: string;
      dataFlows?: string;
      components?: string;
      summary?: string;
      analysisLog?: string;
    }
  ): Promise<void> {
    const { db } = await getDrizzleClient();
    await db.update(projectAnalyses).set(data).where(eq(projectAnalyses.id, id));
  }
}

export const workspaceService = new WorkspaceService();
