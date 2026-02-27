import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  ProjectAnalysisResult,
  AnalyzedDataFlow,
  SystemArchitecture,
} from '@shared/workspace';
import {
  detectFrameworks,
  extractEndpoints,
  detectInfrastructure,
  detectDataStores,
  mapComponents,
  buildArchitecture,
} from './analysis';
import type { ProjectAnalysisInput } from './analysis';
import { workspaceService } from './WorkspaceService';
import { log } from '../lib/logger';

const execFileAsync = promisify(execFile);

/**
 * Orchestrates project analysis — runs all analyzers and persists results.
 */
export class WorkspaceAnalysisService {
  /**
   * Full analysis of a project at its current HEAD commit.
   * Creates a project_analyses row and returns the result.
   */
  async analyzeProject(
    workspaceProjectId: string,
    projectPath: string
  ): Promise<ProjectAnalysisResult> {
    const commitSha = await this.getHeadCommit(projectPath);

    // Check if we already have an analysis for this commit
    const existing = await workspaceService.getAnalysisForCommit(workspaceProjectId, commitSha);
    if (existing && existing.status === 'complete') {
      return this.rowToResult(existing);
    }

    // Create pending analysis row
    const analysisRow = await workspaceService.saveAnalysis({
      workspaceProjectId,
      commitSha,
      status: 'analyzing',
    });

    try {
      // Run all analyzers in parallel
      const [frameworks, infrastructure] = await Promise.all([
        detectFrameworks(projectPath),
        detectInfrastructure(projectPath),
      ]);

      // Endpoint extraction and data store detection depend on frameworks
      const [endpoints, dataStores, components] = await Promise.all([
        extractEndpoints(projectPath, frameworks),
        detectDataStores(projectPath, frameworks),
        mapComponents(projectPath, frameworks),
      ]);

      // Infer data flows from detected components
      const dataFlows = this.inferDataFlows(endpoints, dataStores, components);

      // Generate summary
      const summary = this.generateSummary(
        frameworks,
        endpoints,
        dataStores,
        infrastructure,
        components
      );

      const result: ProjectAnalysisResult = {
        frameworks,
        endpoints,
        dataStores,
        infrastructure,
        dataFlows,
        components,
        summary,
      };

      // Persist
      await workspaceService.updateAnalysis(analysisRow.id, {
        status: 'complete',
        framework: JSON.stringify(result.frameworks),
        endpoints: JSON.stringify(result.endpoints),
        dataStores: JSON.stringify(result.dataStores),
        infrastructure: JSON.stringify(result.infrastructure),
        dataFlows: JSON.stringify(result.dataFlows),
        components: JSON.stringify(result.components),
        summary: result.summary,
      });

      log.info(
        `Analysis complete for ${projectPath} at ${commitSha}: ` +
          `${frameworks.length} frameworks, ${endpoints.length} endpoints, ` +
          `${dataStores.length} data stores, ${infrastructure.length} infra components`
      );

      return result;
    } catch (err) {
      log.error(`Analysis failed for ${projectPath}:`, err);

      await workspaceService.updateAnalysis(analysisRow.id, {
        status: 'failed',
        analysisLog: JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
          timestamp: new Date().toISOString(),
        }),
      });

      throw err;
    }
  }

  /**
   * Derives the system architecture graph for a workspace by composing
   * all project analyses. Returns nodes (services, zones, datastores, etc.)
   * and edges (data flows, dependencies).
   */
  async getArchitecture(workspaceId: string): Promise<SystemArchitecture> {
    const workspaceProjects = await workspaceService.getWorkspaceProjects(workspaceId);

    const inputs: ProjectAnalysisInput[] = [];

    for (const wp of workspaceProjects) {
      const analysis = await workspaceService.getLatestAnalysis(wp.id);
      if (!analysis || analysis.status !== 'complete') continue;

      inputs.push({
        workspaceProjectId: wp.id,
        projectName: wp.project.name,
        role: wp.role,
        repoUrl: (wp.project as any).repoUrl ?? null,
        frameworks: safeParseJson(analysis.framework, []),
        endpoints: safeParseJson(analysis.endpoints, []),
        dataStores: safeParseJson(analysis.dataStores, []),
        infrastructure: safeParseJson(analysis.infrastructure, []),
        components: safeParseJson(analysis.components, []),
      });
    }

    return buildArchitecture(inputs);
  }

  /** Get HEAD commit SHA for a project */
  async getHeadCommit(projectPath: string): Promise<string> {
    try {
      const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
        cwd: projectPath,
      });
      return stdout.trim();
    } catch (err) {
      log.warn(`Failed to get HEAD commit for ${projectPath}:`, err);
      // Return a placeholder for non-git projects
      return 'no-git';
    }
  }

  /** Infer data flows based on detected components */
  private inferDataFlows(
    endpoints: ProjectAnalysisResult['endpoints'],
    dataStores: ProjectAnalysisResult['dataStores'],
    components: ProjectAnalysisResult['components']
  ): AnalyzedDataFlow[] {
    const flows: AnalyzedDataFlow[] = [];

    // If we have endpoints and data stores, infer API → DB flows
    if (endpoints.length > 0 && dataStores.length > 0) {
      for (const store of dataStores) {
        flows.push({
          source: 'API endpoints',
          target: `${store.type}${store.name ? ` (${store.name})` : ''}`,
          protocol: 'SQL/NoSQL',
          description: `API reads/writes to ${store.type}`,
        });
      }
    }

    // If we have external-facing endpoints, infer client → API flow
    if (endpoints.length > 0) {
      flows.push({
        source: 'external',
        target: 'API endpoints',
        protocol: 'HTTP',
        dataType: 'JSON',
        description: `${endpoints.length} HTTP endpoint(s) exposed`,
      });
    }

    return flows;
  }

  /** Generate a human-readable summary of the analysis */
  private generateSummary(
    frameworks: ProjectAnalysisResult['frameworks'],
    endpoints: ProjectAnalysisResult['endpoints'],
    dataStores: ProjectAnalysisResult['dataStores'],
    infrastructure: ProjectAnalysisResult['infrastructure'],
    components: ProjectAnalysisResult['components']
  ): string {
    const parts: string[] = [];

    if (frameworks.length > 0) {
      const fwNames = frameworks.map((f) => `${f.name}${f.version ? ` ${f.version}` : ''}`);
      parts.push(`Built with ${fwNames.join(', ')}.`);
    }

    if (endpoints.length > 0) {
      const methods = new Set(endpoints.map((e) => e.method));
      parts.push(`Exposes ${endpoints.length} API endpoint(s) (${[...methods].join(', ')}).`);
    }

    if (dataStores.length > 0) {
      const types = [...new Set(dataStores.map((d) => d.type))];
      parts.push(`Uses ${types.join(', ')} for data storage.`);
    }

    if (infrastructure.length > 0) {
      const types = [...new Set(infrastructure.map((i) => i.type))];
      parts.push(`Infrastructure: ${types.join(', ')}.`);
    }

    if (components.length > 0) {
      const types = [...new Set(components.map((c) => c.type))];
      parts.push(`Contains ${components.length} component(s) (${types.join(', ')}).`);
    }

    return parts.join(' ') || 'No significant patterns detected.';
  }

  /** Convert a DB row back to a ProjectAnalysisResult */
  private rowToResult(row: {
    framework: string | null;
    endpoints: string | null;
    dataStores: string | null;
    infrastructure: string | null;
    dataFlows: string | null;
    components: string | null;
    summary: string | null;
    analysisLog: string | null;
  }): ProjectAnalysisResult {
    return {
      frameworks: safeParseJson(row.framework, []),
      endpoints: safeParseJson(row.endpoints, []),
      dataStores: safeParseJson(row.dataStores, []),
      infrastructure: safeParseJson(row.infrastructure, []),
      dataFlows: safeParseJson(row.dataFlows, []),
      components: safeParseJson(row.components, []),
      summary: row.summary ?? '',
      questions: safeParseJson(row.analysisLog, undefined)?.questions,
    };
  }
}

function safeParseJson<T>(json: string | null, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

export const workspaceAnalysisService = new WorkspaceAnalysisService();
