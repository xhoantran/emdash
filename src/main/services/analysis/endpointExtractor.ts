import * as path from 'path';
import * as fs from 'fs/promises';
import type { DetectedFramework, AnalyzedEndpoint } from '@shared/workspace';
import { log } from '../../lib/logger';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/**
 * Extracts API endpoints from a project based on detected frameworks.
 * Uses regex-based scanning — fast but not 100% accurate.
 */
export async function extractEndpoints(
  projectPath: string,
  frameworks: DetectedFramework[]
): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];

  // Check for OpenAPI/Swagger specs first (most reliable)
  const specEndpoints = await extractFromOpenApiSpecs(projectPath);
  if (specEndpoints.length > 0) {
    endpoints.push(...specEndpoints);
  }

  // Framework-specific extraction
  for (const fw of frameworks) {
    try {
      const fwEndpoints = await extractForFramework(projectPath, fw);
      endpoints.push(...fwEndpoints);
    } catch (err) {
      log.warn(`Endpoint extraction failed for ${fw.name}:`, err);
    }
  }

  // Deduplicate by method + path
  const seen = new Set<string>();
  return endpoints.filter((ep) => {
    const key = `${ep.method}:${ep.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function extractForFramework(
  projectPath: string,
  framework: DetectedFramework
): Promise<AnalyzedEndpoint[]> {
  switch (framework.name) {
    case 'express':
    case 'fastify':
      return extractExpressRoutes(projectPath);
    case 'nestjs':
      return extractNestJsRoutes(projectPath);
    case 'django':
      return extractDjangoUrls(projectPath);
    case 'fastapi':
    case 'flask':
      return extractPythonDecoratorRoutes(projectPath, framework.name);
    case 'spring-boot':
      return extractSpringRoutes(projectPath);
    case 'nextjs':
      return extractNextJsRoutes(projectPath);
    case 'rails':
      return extractRailsRoutes(projectPath);
    case 'gin':
    case 'echo':
    case 'fiber':
      return extractGoRoutes(projectPath);
    case 'hono':
      return extractExpressRoutes(projectPath); // similar pattern
    default:
      return [];
  }
}

/** Scan for Express/Fastify/Hono route patterns */
async function extractExpressRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const sourceFiles = await findSourceFiles(projectPath, ['.ts', '.js', '.mjs']);

  // Pattern: app.get('/path', handler) or router.post('/path', handler)
  const routePattern =
    /(?:app|router|server)\.(get|post|put|patch|delete|head|options)\s*\(\s*['"`]([^'"`]+)['"`]/gi;

  for (const file of sourceFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    let match;
    while ((match = routePattern.exec(content)) !== null) {
      endpoints.push({
        method: match[1]!.toUpperCase(),
        path: match[2]!,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Scan for NestJS decorator-based routes */
async function extractNestJsRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const sourceFiles = await findSourceFiles(projectPath, ['.ts']);

  // @Controller('prefix') and @Get('path'), @Post('path'), etc.
  const controllerPattern = /@Controller\s*\(\s*['"`]([^'"`]*)['"`]\s*\)/;
  const methodPattern =
    /@(Get|Post|Put|Patch|Delete|Head|Options)\s*\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/gi;

  for (const file of sourceFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    const controllerMatch = controllerPattern.exec(content);
    const prefix = controllerMatch ? `/${controllerMatch[1]!.replace(/^\//, '')}` : '';

    let match;
    while ((match = methodPattern.exec(content)) !== null) {
      const suffix = match[2] ? `/${match[2].replace(/^\//, '')}` : '';
      endpoints.push({
        method: match[1]!.toUpperCase(),
        path: `${prefix}${suffix}` || '/',
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Scan Django urls.py for path() / re_path() */
async function extractDjangoUrls(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const urlFiles = await findFiles(projectPath, 'urls.py');

  const pathPattern = /path\s*\(\s*['"`]([^'"`]+)['"`]/g;

  for (const file of urlFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    let match;
    while ((match = pathPattern.exec(content)) !== null) {
      endpoints.push({
        method: 'ALL',
        path: `/${match[1]!.replace(/^\//, '')}`,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Scan FastAPI/Flask decorator-based routes */
async function extractPythonDecoratorRoutes(
  projectPath: string,
  _framework: string
): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const sourceFiles = await findSourceFiles(projectPath, ['.py']);

  // @app.get('/path') or @router.post('/path')
  const routePattern =
    /@(?:app|router)\.(get|post|put|patch|delete|head|options)\s*\(\s*['"`]([^'"`]+)['"`]/gi;

  for (const file of sourceFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    let match;
    while ((match = routePattern.exec(content)) !== null) {
      endpoints.push({
        method: match[1]!.toUpperCase(),
        path: match[2]!,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Scan Spring Boot @RequestMapping / @GetMapping etc. */
async function extractSpringRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const sourceFiles = await findSourceFiles(projectPath, ['.java', '.kt']);

  const mappingPattern =
    /@(Get|Post|Put|Patch|Delete|Request)Mapping\s*\(\s*(?:value\s*=\s*)?['"`]([^'"`]+)['"`]/gi;

  for (const file of sourceFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    let match;
    while ((match = mappingPattern.exec(content)) !== null) {
      const methodName = match[1]!;
      const method = methodName === 'Request' ? 'ALL' : methodName.toUpperCase();
      endpoints.push({
        method,
        path: match[2]!,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Extract Next.js routes from file-system convention */
async function extractNextJsRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];

  // Check both App Router (app/) and Pages Router (pages/api/)
  const appDir = path.join(projectPath, 'app');
  const pagesApiDir = path.join(projectPath, 'pages', 'api');
  const srcAppDir = path.join(projectPath, 'src', 'app');
  const srcPagesApiDir = path.join(projectPath, 'src', 'pages', 'api');

  for (const dir of [appDir, srcAppDir]) {
    const routeFiles = await findFiles(dir, 'route.ts', 'route.js');
    for (const file of routeFiles) {
      const routePath = filePathToRoute(dir, file);
      const content = await safeReadFile(file);
      if (!content) continue;

      // Detect exported HTTP method handlers
      for (const method of HTTP_METHODS) {
        if (new RegExp(`export\\s+(?:async\\s+)?function\\s+${method}`, 'i').test(content)) {
          endpoints.push({
            method,
            path: routePath,
            file: path.relative(projectPath, file),
          });
        }
      }
    }
  }

  // Pages API routes
  for (const dir of [pagesApiDir, srcPagesApiDir]) {
    const apiFiles = await findSourceFiles(dir, ['.ts', '.js']);
    for (const file of apiFiles) {
      const routePath = `/api${filePathToRoute(dir, file)}`;
      endpoints.push({
        method: 'ALL',
        path: routePath,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Parse Rails config/routes.rb */
async function extractRailsRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const routesFile = path.join(projectPath, 'config', 'routes.rb');
  const content = await safeReadFile(routesFile);
  if (!content) return endpoints;

  // Match: get '/path', post '/path', resources :name, etc.
  const routePattern = /(get|post|put|patch|delete)\s+['"`]([^'"`]+)['"`]/gi;
  let match;
  while ((match = routePattern.exec(content)) !== null) {
    endpoints.push({
      method: match[1]!.toUpperCase(),
      path: match[2]!,
      file: 'config/routes.rb',
    });
  }

  // resources :users → CRUD endpoints
  const resourcePattern = /resources?\s+:(\w+)/g;
  while ((match = resourcePattern.exec(content)) !== null) {
    const name = match[1]!;
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      endpoints.push({ method, path: `/${name}`, file: 'config/routes.rb' });
    }
  }

  return endpoints;
}

/** Scan Go routes (Gin, Echo, Fiber) */
async function extractGoRoutes(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const sourceFiles = await findSourceFiles(projectPath, ['.go']);

  // Pattern: r.GET("/path", handler) or e.POST("/path", handler)
  const routePattern = /\.(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s*\(\s*["'`]([^"'`]+)["'`]/gi;

  for (const file of sourceFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    let match;
    while ((match = routePattern.exec(content)) !== null) {
      endpoints.push({
        method: match[1]!.toUpperCase(),
        path: match[2]!,
        file: path.relative(projectPath, file),
      });
    }
  }

  return endpoints;
}

/** Check for OpenAPI/Swagger spec files */
async function extractFromOpenApiSpecs(projectPath: string): Promise<AnalyzedEndpoint[]> {
  const endpoints: AnalyzedEndpoint[] = [];
  const candidates = [
    'openapi.json',
    'openapi.yaml',
    'openapi.yml',
    'swagger.json',
    'swagger.yaml',
    'swagger.yml',
    'api/openapi.json',
    'api/openapi.yaml',
    'docs/openapi.json',
    'docs/openapi.yaml',
  ];

  for (const candidate of candidates) {
    const filePath = path.join(projectPath, candidate);
    const content = await safeReadFile(filePath);
    if (!content) continue;

    try {
      // Only parse JSON specs for simplicity
      if (candidate.endsWith('.json')) {
        const spec = JSON.parse(content);
        const paths = spec.paths || {};
        for (const [routePath, methods] of Object.entries(paths)) {
          for (const method of Object.keys(methods as Record<string, unknown>)) {
            if (HTTP_METHODS.includes(method.toUpperCase())) {
              const operation = (methods as Record<string, any>)[method];
              endpoints.push({
                method: method.toUpperCase(),
                path: routePath,
                description: operation?.summary || operation?.description,
                file: candidate,
              });
            }
          }
        }
      }
    } catch {
      // Skip malformed specs
    }
  }

  return endpoints;
}

// ── Utilities ─────────────────────────────────────────────────────────

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '__pycache__',
  '.venv',
  'venv',
  'vendor',
  'target',
  '.idea',
  '.vscode',
  'coverage',
]);

const MAX_FILES = 500; // Cap to avoid scanning huge repos exhaustively

async function findSourceFiles(dirPath: string, extensions: string[]): Promise<string[]> {
  const files: string[] = [];
  await walkDir(dirPath, extensions, files, MAX_FILES);
  return files;
}

async function findFiles(dirPath: string, ...names: string[]): Promise<string[]> {
  const files: string[] = [];
  await walkDirForNames(dirPath, new Set(names), files, MAX_FILES);
  return files;
}

async function walkDir(
  dir: string,
  extensions: string[],
  results: string[],
  limit: number
): Promise<void> {
  if (results.length >= limit) return;

  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (results.length >= limit) return;
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkDir(fullPath, extensions, results, limit);
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
}

async function walkDirForNames(
  dir: string,
  names: Set<string>,
  results: string[],
  limit: number
): Promise<void> {
  if (results.length >= limit) return;

  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (results.length >= limit) return;
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkDirForNames(fullPath, names, results, limit);
    } else if (names.has(entry.name)) {
      results.push(fullPath);
    }
  }
}

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}

function filePathToRoute(baseDir: string, filePath: string): string {
  let route = path.relative(baseDir, filePath);
  // Remove file extension
  route = route.replace(/\.[^.]+$/, '');
  // Remove index or route segment names
  route = route.replace(/\/?(index|route)$/, '');
  // Convert [param] to :param
  route = route.replace(/\[([^\]]+)\]/g, ':$1');
  // Ensure leading slash
  route = `/${route}`;
  // Clean up double slashes
  route = route.replace(/\/+/g, '/');
  return route || '/';
}
