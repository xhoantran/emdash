/** Detected framework in a project */
export interface DetectedFramework {
  name: string; // 'express', 'django', 'spring-boot', 'nextjs', 'fastapi', etc.
  version?: string;
  type: 'backend' | 'frontend' | 'fullstack' | 'library' | 'infrastructure';
  confidence: number; // 0-1
  detectedFrom: string; // 'package.json', 'requirements.txt', etc.
}

/** API endpoint extracted from code */
export interface AnalyzedEndpoint {
  method: string; // GET, POST, PUT, DELETE, etc.
  path: string; // /api/users/:id
  handler?: string; // function/method name
  file?: string; // relative file path
  description?: string;
}

/** Database or cache store */
export interface AnalyzedDataStore {
  type: string; // 'postgres', 'mysql', 'sqlite', 'mongodb', 'redis', 'dynamodb', etc.
  name?: string;
  connectionRef?: string; // env var or config key (e.g. 'DATABASE_URL')
}

/** Infrastructure component (Docker, k8s, cloud) */
export interface AnalyzedInfrastructure {
  type: string; // 'docker', 'kubernetes', 'aws', 'gcp', 'terraform', etc.
  name: string;
  file: string; // Dockerfile, k8s manifest path, etc.
  config?: Record<string, unknown>;
}

/** Data flow between components */
export interface AnalyzedDataFlow {
  source: string; // component name or 'external'
  target: string;
  dataType?: string; // 'JSON', 'protobuf', 'event', etc.
  protocol?: string; // 'HTTP', 'gRPC', 'AMQP', 'WebSocket', etc.
  description?: string;
}

/** Key module or service within a project */
export interface AnalyzedComponent {
  name: string;
  type: string; // 'service', 'controller', 'model', 'middleware', 'util', 'config', etc.
  file: string; // relative file path
  exports?: string[];
  description?: string;
}

/** Full analysis result for a project at a specific commit */
export interface ProjectAnalysisResult {
  frameworks: DetectedFramework[];
  endpoints: AnalyzedEndpoint[];
  dataStores: AnalyzedDataStore[];
  infrastructure: AnalyzedInfrastructure[];
  dataFlows: AnalyzedDataFlow[];
  components: AnalyzedComponent[];
  summary: string;
  questions?: string[]; // ambiguities that need user input
}

/** Analysis status */
export type AnalysisStatus = 'pending' | 'analyzing' | 'complete' | 'failed';

/** Connection type between projects */
export type ConnectionType = 'http' | 'grpc' | 'queue' | 'database' | 'event' | 'file';

// ── Architecture Graph (derived from analysis) ─────────────────────────

/** Node category in the system architecture */
export type ArchitectureNodeKind =
  | 'service' // A deployable service (API, worker, etc.)
  | 'frontend' // A frontend application
  | 'datastore' // Database, cache, or object store
  | 'queue' // Message queue / event bus
  | 'zone' // Infrastructure zone (VPC, k8s namespace, region, etc.)
  | 'gateway' // API gateway, load balancer, CDN
  | 'external'; // External dependency (3rd-party API, SaaS)

/** A node in the derived architecture graph */
export interface ArchitectureNode {
  /** Unique ID within the architecture (e.g., "proj:wp-id" or "infra:terraform.aws_vpc.main") */
  id: string;
  /** Display label */
  label: string;
  /** Node kind determines rendering style */
  kind: ArchitectureNodeKind;
  /** Which workspace project this came from (null for inferred nodes) */
  sourceProjectId: string | null;
  /** Parent node ID for containment (e.g., service inside a zone) */
  parentId: string | null;
  /** Metadata for rendering — frameworks, ports, resource type, etc. */
  meta: Record<string, unknown>;
}

/** Edge type in the architecture graph */
export type ArchitectureEdgeKind =
  | 'http' // HTTP / REST call
  | 'grpc' // gRPC call
  | 'ws' // WebSocket
  | 'sql' // SQL database access
  | 'nosql' // NoSQL / document store access
  | 'cache' // Cache read/write (Redis, Memcached)
  | 'queue_publish' // Publishes to a queue
  | 'queue_consume' // Consumes from a queue
  | 'file_io' // Reads/writes files or object storage
  | 'depends'; // Generic dependency

/** An edge in the derived architecture graph */
export interface ArchitectureEdge {
  id: string;
  sourceId: string;
  targetId: string;
  kind: ArchitectureEdgeKind;
  label?: string;
}

/** The full derived architecture for a workspace */
export interface SystemArchitecture {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
}

/** Framework detection rule used by the analysis engine */
export interface FrameworkDetectionRule {
  name: string;
  type: DetectedFramework['type'];
  /** Files to check for existence or content */
  indicators: {
    /** File to look at (e.g. 'package.json') */
    file: string;
    /** If file is JSON, check this dependency key */
    dependency?: string;
    /** If file is text, check for this regex pattern */
    pattern?: string;
  }[];
}

/** Registry of known frameworks and how to detect them */
export const FRAMEWORK_DETECTION_RULES: FrameworkDetectionRule[] = [
  // Node.js / JavaScript
  {
    name: 'express',
    type: 'backend',
    indicators: [{ file: 'package.json', dependency: 'express' }],
  },
  {
    name: 'fastify',
    type: 'backend',
    indicators: [{ file: 'package.json', dependency: 'fastify' }],
  },
  {
    name: 'nestjs',
    type: 'backend',
    indicators: [{ file: 'package.json', dependency: '@nestjs/core' }],
  },
  {
    name: 'hono',
    type: 'backend',
    indicators: [{ file: 'package.json', dependency: 'hono' }],
  },
  {
    name: 'nextjs',
    type: 'fullstack',
    indicators: [{ file: 'package.json', dependency: 'next' }],
  },
  {
    name: 'remix',
    type: 'fullstack',
    indicators: [{ file: 'package.json', dependency: '@remix-run/react' }],
  },
  {
    name: 'react',
    type: 'frontend',
    indicators: [{ file: 'package.json', dependency: 'react' }],
  },
  {
    name: 'vue',
    type: 'frontend',
    indicators: [{ file: 'package.json', dependency: 'vue' }],
  },
  {
    name: 'angular',
    type: 'frontend',
    indicators: [{ file: 'package.json', dependency: '@angular/core' }],
  },
  {
    name: 'svelte',
    type: 'frontend',
    indicators: [{ file: 'package.json', dependency: 'svelte' }],
  },
  {
    name: 'electron',
    type: 'fullstack',
    indicators: [{ file: 'package.json', dependency: 'electron' }],
  },
  // Python
  {
    name: 'django',
    type: 'backend',
    indicators: [
      { file: 'requirements.txt', pattern: 'django' },
      { file: 'pyproject.toml', pattern: 'django' },
      { file: 'Pipfile', pattern: 'django' },
    ],
  },
  {
    name: 'flask',
    type: 'backend',
    indicators: [
      { file: 'requirements.txt', pattern: 'flask' },
      { file: 'pyproject.toml', pattern: 'flask' },
    ],
  },
  {
    name: 'fastapi',
    type: 'backend',
    indicators: [
      { file: 'requirements.txt', pattern: 'fastapi' },
      { file: 'pyproject.toml', pattern: 'fastapi' },
    ],
  },
  // Java / JVM
  {
    name: 'spring-boot',
    type: 'backend',
    indicators: [
      { file: 'pom.xml', pattern: 'spring-boot' },
      { file: 'build.gradle', pattern: 'spring-boot' },
      { file: 'build.gradle.kts', pattern: 'spring-boot' },
    ],
  },
  {
    name: 'quarkus',
    type: 'backend',
    indicators: [
      { file: 'pom.xml', pattern: 'quarkus' },
      { file: 'build.gradle', pattern: 'quarkus' },
    ],
  },
  // Go
  {
    name: 'gin',
    type: 'backend',
    indicators: [{ file: 'go.mod', pattern: 'github\\.com/gin-gonic/gin' }],
  },
  {
    name: 'echo',
    type: 'backend',
    indicators: [{ file: 'go.mod', pattern: 'github\\.com/labstack/echo' }],
  },
  {
    name: 'fiber',
    type: 'backend',
    indicators: [{ file: 'go.mod', pattern: 'github\\.com/gofiber/fiber' }],
  },
  // Rust
  {
    name: 'actix-web',
    type: 'backend',
    indicators: [{ file: 'Cargo.toml', pattern: 'actix-web' }],
  },
  {
    name: 'axum',
    type: 'backend',
    indicators: [{ file: 'Cargo.toml', pattern: 'axum' }],
  },
  // Ruby
  {
    name: 'rails',
    type: 'fullstack',
    indicators: [
      { file: 'Gemfile', pattern: 'rails' },
      { file: 'config/routes.rb', pattern: '' },
    ],
  },
  {
    name: 'sinatra',
    type: 'backend',
    indicators: [{ file: 'Gemfile', pattern: 'sinatra' }],
  },
  // Elixir
  {
    name: 'phoenix',
    type: 'fullstack',
    indicators: [{ file: 'mix.exs', pattern: 'phoenix' }],
  },
  // Infrastructure
  {
    name: 'terraform',
    type: 'infrastructure',
    indicators: [{ file: 'main.tf', pattern: '' }],
  },
  {
    name: 'docker',
    type: 'infrastructure',
    indicators: [{ file: 'Dockerfile', pattern: '' }],
  },
  {
    name: 'kubernetes',
    type: 'infrastructure',
    indicators: [
      { file: 'k8s', pattern: '' },
      { file: 'kubernetes', pattern: '' },
    ],
  },
];
