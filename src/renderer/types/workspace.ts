import type { Project } from './app';
import type {
  DetectedFramework,
  AnalyzedEndpoint,
  AnalyzedDataStore,
  AnalyzedInfrastructure,
  AnalyzedDataFlow,
  AnalyzedComponent,
  AnalysisStatus,
  ConnectionType,
} from '@shared/workspace';

export interface Workspace {
  id: string;
  name: string;
  description?: string | null;
  metadata?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceProject {
  id: string;
  workspaceId: string;
  projectId: string;
  project: Project;
  role?: string | null;
  displayOrder: number;
  metadata?: string | null;
  createdAt: string;
  latestAnalysis?: ProjectAnalysis | null;
}

export interface ProjectAnalysis {
  id: string;
  workspaceProjectId: string;
  commitSha: string;
  status: AnalysisStatus;
  frameworks: DetectedFramework[];
  endpoints: AnalyzedEndpoint[];
  dataStores: AnalyzedDataStore[];
  infrastructure: AnalyzedInfrastructure[];
  dataFlows: AnalyzedDataFlow[];
  components: AnalyzedComponent[];
  summary: string;
  questions?: string[];
  createdAt: string;
}

export interface WorkspaceConnection {
  id: string;
  workspaceId: string;
  sourceProjectId: string;
  targetProjectId: string;
  connectionType: ConnectionType;
  label?: string | null;
  metadata?: string | null;
  createdAt: string;
}

/** Parse a project_analyses DB row into a typed ProjectAnalysis */
export function parseAnalysisRow(row: any): ProjectAnalysis | null {
  if (!row) return null;
  return {
    id: row.id,
    workspaceProjectId: row.workspaceProjectId ?? row.workspace_project_id,
    commitSha: row.commitSha ?? row.commit_sha,
    status: row.status,
    frameworks: safeParseJson(row.framework, []),
    endpoints: safeParseJson(row.endpoints, []),
    dataStores: safeParseJson(row.dataStores ?? row.data_stores, []),
    infrastructure: safeParseJson(row.infrastructure, []),
    dataFlows: safeParseJson(row.dataFlows ?? row.data_flows, []),
    components: safeParseJson(row.components, []),
    summary: row.summary ?? '',
    questions: safeParseJson<{ questions?: string[] } | null>(
      row.analysisLog ?? row.analysis_log,
      null
    )?.questions,
    createdAt: row.createdAt ?? row.created_at ?? '',
  };
}

function safeParseJson<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}
