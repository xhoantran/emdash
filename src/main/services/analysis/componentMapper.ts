import * as path from 'path';
import * as fs from 'fs/promises';
import type { DetectedFramework, AnalyzedComponent } from '@shared/workspace';
import { log } from '../../lib/logger';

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
  'test',
  'tests',
  '__tests__',
  'spec',
]);

/**
 * Maps key modules/components in a project.
 * Identifies entry points, services, controllers, models.
 */
export async function mapComponents(
  projectPath: string,
  frameworks: DetectedFramework[]
): Promise<AnalyzedComponent[]> {
  const components: AnalyzedComponent[] = [];

  // Detect entry points
  await detectEntryPoints(projectPath, frameworks, components);

  // Detect source directory structure
  await detectFromSourceStructure(projectPath, frameworks, components);

  return components;
}

async function detectEntryPoints(
  projectPath: string,
  frameworks: DetectedFramework[],
  components: AnalyzedComponent[]
): Promise<void> {
  // package.json main/bin
  const pkgContent = await safeReadFile(path.join(projectPath, 'package.json'));
  if (pkgContent) {
    try {
      const pkg = JSON.parse(pkgContent);
      if (pkg.main) {
        components.push({
          name: 'main',
          type: 'entry',
          file: pkg.main,
          description: 'Package entry point',
        });
      }
      if (pkg.scripts?.start) {
        // Extract file from start script
        const startMatch = (pkg.scripts.start as string).match(/(?:node|ts-node|tsx|npx)\s+(\S+)/);
        if (startMatch && startMatch[1] && !startMatch[1].startsWith('-')) {
          components.push({
            name: 'start',
            type: 'entry',
            file: startMatch[1],
            description: `Start script: ${pkg.scripts.start}`,
          });
        }
      }
    } catch {
      // Skip
    }
  }

  // Python entry points
  const managePy = await safeReadFile(path.join(projectPath, 'manage.py'));
  if (managePy) {
    components.push({
      name: 'manage.py',
      type: 'entry',
      file: 'manage.py',
      description: 'Django management script',
    });
  }

  const mainPy = await safeReadFile(path.join(projectPath, 'main.py'));
  if (mainPy) {
    components.push({
      name: 'main.py',
      type: 'entry',
      file: 'main.py',
      description: 'Python entry point',
    });
  }

  const appPy = await safeReadFile(path.join(projectPath, 'app.py'));
  if (appPy) {
    components.push({
      name: 'app.py',
      type: 'entry',
      file: 'app.py',
      description: 'Python app entry point',
    });
  }

  // Go entry point
  const mainGo = await safeReadFile(path.join(projectPath, 'main.go'));
  if (mainGo) {
    components.push({
      name: 'main.go',
      type: 'entry',
      file: 'main.go',
      description: 'Go entry point',
    });
  }

  // Also check cmd/ directory (Go convention)
  const cmdDir = path.join(projectPath, 'cmd');
  const cmdExists = await fs
    .stat(cmdDir)
    .then((s) => s.isDirectory())
    .catch(() => false);
  if (cmdExists) {
    try {
      const entries = await fs.readdir(cmdDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          components.push({
            name: entry.name,
            type: 'entry',
            file: `cmd/${entry.name}`,
            description: `Go CLI command: ${entry.name}`,
          });
        }
      }
    } catch {
      // skip
    }
  }
}

async function detectFromSourceStructure(
  projectPath: string,
  frameworks: DetectedFramework[],
  components: AnalyzedComponent[]
): Promise<void> {
  // Known source directories and their semantic meaning
  const sourceDirs: { dir: string; type: string; description: string }[] = [
    { dir: 'src/services', type: 'service', description: 'Service layer' },
    { dir: 'src/controllers', type: 'controller', description: 'Controller layer' },
    { dir: 'src/models', type: 'model', description: 'Data models' },
    { dir: 'src/middleware', type: 'middleware', description: 'Middleware' },
    { dir: 'src/routes', type: 'controller', description: 'Route handlers' },
    { dir: 'src/api', type: 'controller', description: 'API layer' },
    { dir: 'src/lib', type: 'util', description: 'Utility library' },
    { dir: 'src/utils', type: 'util', description: 'Utilities' },
    { dir: 'src/config', type: 'config', description: 'Configuration' },
    { dir: 'src/db', type: 'model', description: 'Database layer' },
    { dir: 'src/repositories', type: 'model', description: 'Data repositories' },
    { dir: 'lib', type: 'util', description: 'Library code' },
    { dir: 'app/controllers', type: 'controller', description: 'Controllers (Rails)' },
    { dir: 'app/models', type: 'model', description: 'Models (Rails)' },
    { dir: 'app/services', type: 'service', description: 'Services (Rails)' },
    // Python/Django
    { dir: 'apps', type: 'service', description: 'Django apps' },
    // Go
    { dir: 'internal', type: 'service', description: 'Internal packages' },
    { dir: 'pkg', type: 'util', description: 'Public packages' },
    // Java/Spring
    { dir: 'src/main/java', type: 'service', description: 'Java sources' },
  ];

  for (const { dir, type, description } of sourceDirs) {
    const fullDir = path.join(projectPath, dir);
    const exists = await fs
      .stat(fullDir)
      .then((s) => s.isDirectory())
      .catch(() => false);
    if (!exists) continue;

    try {
      const entries = await fs.readdir(fullDir, { withFileTypes: true });
      for (const entry of entries) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith('.')) continue;

        if (entry.isDirectory()) {
          components.push({
            name: entry.name,
            type,
            file: `${dir}/${entry.name}`,
            description: `${description}: ${entry.name}`,
          });
        } else if (isSourceFile(entry.name)) {
          const name = entry.name.replace(/\.[^.]+$/, '');
          components.push({
            name,
            type,
            file: `${dir}/${entry.name}`,
            description: `${description}: ${name}`,
          });
        }
      }
    } catch {
      // Skip inaccessible dirs
    }
  }
}

function isSourceFile(name: string): boolean {
  const exts = ['.ts', '.js', '.py', '.go', '.java', '.kt', '.rb', '.rs', '.ex', '.exs'];
  return (
    exts.some((ext) => name.endsWith(ext)) &&
    !name.endsWith('.test.ts') &&
    !name.endsWith('.spec.ts')
  );
}

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}
