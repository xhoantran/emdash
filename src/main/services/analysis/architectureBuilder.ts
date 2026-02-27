import type {
  ArchitectureNode,
  ArchitectureEdge,
  SystemArchitecture,
  ArchitectureNodeKind,
  ArchitectureEdgeKind,
  AnalyzedInfrastructure,
  AnalyzedDataStore,
  AnalyzedEndpoint,
  DetectedFramework,
  AnalyzedComponent,
} from '@shared/workspace';

/**
 * Input for architecture derivation: one entry per workspace project that
 * has a completed analysis.
 */
export interface ProjectAnalysisInput {
  workspaceProjectId: string;
  projectName: string;
  role?: string | null;
  repoUrl?: string | null;
  frameworks: DetectedFramework[];
  endpoints: AnalyzedEndpoint[];
  dataStores: AnalyzedDataStore[];
  infrastructure: AnalyzedInfrastructure[];
  components: AnalyzedComponent[];
}

/**
 * Derives a SystemArchitecture graph from all project analyses in a workspace.
 *
 * - IaC projects → zone/resource nodes (VPCs, clusters, cloud resources)
 * - Service/fullstack projects → service nodes
 * - Frontend projects → frontend nodes
 * - Data stores → shared datastore nodes (de-duped across projects)
 * - Inferred edges from endpoints + data stores
 */
export function buildArchitecture(projects: ProjectAnalysisInput[]): SystemArchitecture {
  const nodes: ArchitectureNode[] = [];
  const edges: ArchitectureEdge[] = [];
  const seenDataStores = new Map<string, string>(); // type:name → node ID

  for (const proj of projects) {
    const isInfraOnly = isInfrastructureProject(proj);

    if (isInfraOnly) {
      // IaC project → produce zone and resource nodes
      addInfrastructureNodes(proj, nodes);
    } else {
      // Service / frontend / fullstack → produce a project node
      const projectNode = addProjectNode(proj, nodes);

      // Endpoints → infer that external traffic hits this service
      if (proj.endpoints.length > 0) {
        edges.push({
          id: `edge:external→${projectNode.id}`,
          sourceId: 'node:external-clients',
          targetId: projectNode.id,
          kind: inferEndpointProtocol(proj.endpoints),
          label: `${proj.endpoints.length} endpoint(s)`,
        });
        ensureExternalNode(nodes);
      }

      // Data stores → shared datastore nodes + edges
      for (const ds of proj.dataStores) {
        const dsNodeId = addDataStoreNode(ds, nodes, seenDataStores);
        edges.push({
          id: `edge:${projectNode.id}→${dsNodeId}`,
          sourceId: projectNode.id,
          targetId: dsNodeId,
          kind: inferDataStoreEdgeKind(ds.type),
          label: ds.connectionRef ?? undefined,
        });
      }
    }

    // Infrastructure detected in non-IaC projects (e.g., a Dockerfile in a service repo)
    // → produce zone nodes that can contain the service
    if (!isInfraOnly) {
      addInlineInfraNodes(proj, nodes);
    }
  }

  // Assign containment: try to place service nodes inside zone nodes
  assignContainment(nodes, projects);

  // De-dup edges
  const edgeSet = new Set<string>();
  const uniqueEdges = edges.filter((e) => {
    const key = `${e.sourceId}→${e.targetId}:${e.kind}`;
    if (edgeSet.has(key)) return false;
    edgeSet.add(key);
    return true;
  });

  return { nodes, edges: uniqueEdges };
}

// ── Helpers ──────────────────────────────────────────────────────────────

function isInfrastructureProject(proj: ProjectAnalysisInput): boolean {
  // A project is "infra-only" if all its frameworks are type 'infrastructure'
  // and it has no service-type frameworks and no endpoints
  if (proj.endpoints.length > 0) return false;
  if (proj.frameworks.length === 0 && proj.infrastructure.length > 0) return true;
  return proj.frameworks.length > 0 && proj.frameworks.every((f) => f.type === 'infrastructure');
}

function addProjectNode(proj: ProjectAnalysisInput, nodes: ArchitectureNode[]): ArchitectureNode {
  const kind = resolveProjectKind(proj.frameworks);
  const node: ArchitectureNode = {
    id: `proj:${proj.workspaceProjectId}`,
    label: proj.role ?? proj.projectName,
    kind,
    sourceProjectId: proj.workspaceProjectId,
    parentId: null,
    meta: {
      frameworks: proj.frameworks.map((f) => f.name),
      endpointCount: proj.endpoints.length,
      componentCount: proj.components.length,
      repoUrl: proj.repoUrl ?? undefined,
    },
  };
  nodes.push(node);
  return node;
}

function resolveProjectKind(frameworks: DetectedFramework[]): ArchitectureNodeKind {
  const types = new Set(frameworks.map((f) => f.type));
  if (types.has('frontend') && !types.has('backend') && !types.has('fullstack')) return 'frontend';
  return 'service';
}

function addInfrastructureNodes(proj: ProjectAnalysisInput, nodes: ArchitectureNode[]): void {
  // Group terraform/k8s/cloudformation resources into zones
  const terraformResources = proj.infrastructure.filter((i) => i.type === 'terraform');
  const k8sResources = proj.infrastructure.filter((i) => i.type === 'kubernetes');
  const dockerCompose = proj.infrastructure.filter((i) => i.type === 'docker-compose');
  const otherInfra = proj.infrastructure.filter(
    (i) => !['terraform', 'kubernetes', 'docker-compose'].includes(i.type)
  );

  // Terraform → zone per VPC/subnet/cluster, or a single zone for the project
  if (terraformResources.length > 0) {
    const zoneResources = terraformResources.filter((r) => isZoneResource(r.name));
    const serviceResources = terraformResources.filter((r) => !isZoneResource(r.name));

    if (zoneResources.length > 0) {
      for (const zr of zoneResources) {
        nodes.push({
          id: `infra:${proj.workspaceProjectId}:${zr.name}`,
          label: formatResourceLabel(zr.name),
          kind: 'zone',
          sourceProjectId: proj.workspaceProjectId,
          parentId: null,
          meta: { resourceType: zr.config?.resourceType, file: zr.file },
        });
      }
    } else {
      // No explicit zone resources → create a single zone for the IaC project
      nodes.push({
        id: `infra:${proj.workspaceProjectId}:root`,
        label: proj.role ?? `${proj.projectName} (infra)`,
        kind: 'zone',
        sourceProjectId: proj.workspaceProjectId,
        parentId: null,
        meta: { resourceCount: terraformResources.length },
      });
    }

    // Non-zone terraform resources → individual nodes (datastores, queues, gateways)
    for (const sr of serviceResources) {
      const kind = inferTerraformNodeKind(sr.name);
      if (kind) {
        nodes.push({
          id: `infra:${proj.workspaceProjectId}:${sr.name}`,
          label: formatResourceLabel(sr.name),
          kind,
          sourceProjectId: proj.workspaceProjectId,
          parentId: null,
          meta: { resourceType: sr.config?.resourceType, file: sr.file },
        });
      }
    }
  }

  // Kubernetes → zone for namespace/cluster
  if (k8sResources.length > 0) {
    nodes.push({
      id: `infra:${proj.workspaceProjectId}:k8s`,
      label: proj.role ?? `${proj.projectName} (k8s)`,
      kind: 'zone',
      sourceProjectId: proj.workspaceProjectId,
      parentId: null,
      meta: {
        resources: k8sResources.map((r) => r.name),
      },
    });
  }

  // Docker Compose → zone with composed services
  for (const dc of dockerCompose) {
    const services = (dc.config?.services as string[]) ?? [];
    nodes.push({
      id: `infra:${proj.workspaceProjectId}:compose:${dc.name}`,
      label: proj.role ?? dc.name,
      kind: 'zone',
      sourceProjectId: proj.workspaceProjectId,
      parentId: null,
      meta: { services, file: dc.file },
    });
  }

  // Other infra (Docker, CDK, CloudFormation, Serverless)
  for (const inf of otherInfra) {
    if (inf.type === 'docker') continue; // Dockerfiles in IaC projects are common, skip
    nodes.push({
      id: `infra:${proj.workspaceProjectId}:${inf.type}:${inf.name}`,
      label: `${inf.name} (${inf.type})`,
      kind: 'zone',
      sourceProjectId: proj.workspaceProjectId,
      parentId: null,
      meta: { file: inf.file },
    });
  }
}

function addInlineInfraNodes(proj: ProjectAnalysisInput, nodes: ArchitectureNode[]): void {
  // Service projects with docker-compose or k8s → lightweight zone references
  const dockerCompose = proj.infrastructure.filter((i) => i.type === 'docker-compose');
  for (const dc of dockerCompose) {
    const services = (dc.config?.services as string[]) ?? [];
    if (services.length > 0) {
      // Don't create a zone, but note it in the project node's meta
      const projectNode = nodes.find((n) => n.id === `proj:${proj.workspaceProjectId}`);
      if (projectNode) {
        (projectNode.meta as Record<string, unknown>).composeServices = services;
      }
    }
  }
}

function addDataStoreNode(
  ds: AnalyzedDataStore,
  nodes: ArchitectureNode[],
  seen: Map<string, string>
): string {
  const key = `${ds.type}:${ds.name ?? 'default'}`;
  if (seen.has(key)) return seen.get(key)!;

  const id = `ds:${key}`;
  nodes.push({
    id,
    label: ds.name ?? ds.type,
    kind: isQueueLike(ds.type) ? 'queue' : 'datastore',
    sourceProjectId: null, // shared across projects
    parentId: null,
    meta: { type: ds.type, connectionRef: ds.connectionRef },
  });
  seen.set(key, id);
  return id;
}

function ensureExternalNode(nodes: ArchitectureNode[]): void {
  if (nodes.some((n) => n.id === 'node:external-clients')) return;
  nodes.push({
    id: 'node:external-clients',
    label: 'External Clients',
    kind: 'external',
    sourceProjectId: null,
    parentId: null,
    meta: {},
  });
}

function assignContainment(nodes: ArchitectureNode[], projects: ProjectAnalysisInput[]): void {
  const zones = nodes.filter((n) => n.kind === 'zone');
  if (zones.length === 0) return;

  // Strategy: if there's exactly one zone, put all services inside it.
  // If there are multiple zones, try to match by docker-compose services or k8s resources.
  const serviceNodes = nodes.filter((n) => n.kind === 'service' || n.kind === 'frontend');

  if (zones.length === 1) {
    for (const sn of serviceNodes) {
      sn.parentId = zones[0]!.id;
    }
    // Also place datastores inside the zone
    const dsNodes = nodes.filter((n) => n.kind === 'datastore' || n.kind === 'queue');
    for (const dsn of dsNodes) {
      dsn.parentId = zones[0]!.id;
    }
    return;
  }

  // Multiple zones: try to match compose services to project names
  for (const zone of zones) {
    const composeServices = (zone.meta.services as string[]) ?? [];
    const k8sResources = (zone.meta.resources as string[]) ?? [];

    for (const sn of serviceNodes) {
      if (sn.parentId) continue; // already placed
      const proj = projects.find((p) => `proj:${p.workspaceProjectId}` === sn.id);
      if (!proj) continue;

      const nameLC = proj.projectName.toLowerCase();
      // Match by compose service name
      if (composeServices.some((s) => nameLC.includes(s) || s.includes(nameLC))) {
        sn.parentId = zone.id;
        continue;
      }
      // Match by k8s resource name
      if (k8sResources.some((r) => r.toLowerCase().includes(nameLC))) {
        sn.parentId = zone.id;
      }
    }
  }
}

// ── Classification helpers ──────────────────────────────────────────────

function isZoneResource(resourceName: string): boolean {
  const zonePatterns = [
    'aws_vpc',
    'aws_subnet',
    'aws_security_group',
    'aws_ecs_cluster',
    'aws_eks_cluster',
    'aws_ecs_service',
    'google_compute_network',
    'google_container_cluster',
    'azurerm_virtual_network',
    'azurerm_kubernetes_cluster',
    'azurerm_resource_group',
  ];
  return zonePatterns.some((p) => resourceName.startsWith(p));
}

function inferTerraformNodeKind(resourceName: string): ArchitectureNodeKind | null {
  if (resourceName.match(/rds|aurora|dynamodb|cosmosdb|cloud_sql|database/i)) return 'datastore';
  if (resourceName.match(/sqs|sns|pubsub|eventbridge|kinesis|kafka/i)) return 'queue';
  if (resourceName.match(/api_gateway|cloudfront|cdn|lb|load_balancer|alb|nlb/i)) return 'gateway';
  if (resourceName.match(/s3_bucket|storage_bucket|blob_storage/i)) return 'datastore';
  if (resourceName.match(/elasticache|memorydb|redis/i)) return 'datastore';
  if (resourceName.match(/lambda|function|cloud_run/i)) return 'service';
  return null; // Skip unrecognized resources — don't clutter the graph
}

function inferEndpointProtocol(endpoints: AnalyzedEndpoint[]): ArchitectureEdgeKind {
  // If any endpoint looks gRPC, mark as gRPC
  if (endpoints.some((e) => e.path.includes('grpc') || e.method === 'RPC')) return 'grpc';
  return 'http';
}

function inferDataStoreEdgeKind(dsType: string): ArchitectureEdgeKind {
  const t = dsType.toLowerCase();
  if (t.match(/redis|memcache|elasticache/)) return 'cache';
  if (t.match(/mongo|dynamodb|firestore|couch/)) return 'nosql';
  if (t.match(/sqs|rabbitmq|kafka|nats|pubsub/)) return 'queue_publish';
  if (t.match(/s3|gcs|blob|minio/)) return 'file_io';
  return 'sql';
}

function isQueueLike(dsType: string): boolean {
  return /rabbitmq|kafka|sqs|nats|redis.*queue|bullmq|celery/i.test(dsType);
}

function formatResourceLabel(resourceName: string): string {
  // "aws_vpc.main" → "VPC (main)"
  const parts = resourceName.split('.');
  if (parts.length === 2) {
    const typePart = parts[0]!
      .replace(/^(aws_|google_|azurerm_|google_compute_|google_container_)/, '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return `${typePart} (${parts[1]})`;
  }
  return resourceName;
}
