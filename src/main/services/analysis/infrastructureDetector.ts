import * as path from 'path';
import * as fs from 'fs/promises';
import type { AnalyzedInfrastructure } from '@shared/workspace';

/**
 * Detects infrastructure components: Docker, k8s, Terraform, cloud configs.
 */
export async function detectInfrastructure(projectPath: string): Promise<AnalyzedInfrastructure[]> {
  const results: AnalyzedInfrastructure[] = [];

  await Promise.all([
    detectDocker(projectPath, results),
    detectDockerCompose(projectPath, results),
    detectKubernetes(projectPath, results),
    detectTerraform(projectPath, results),
    detectCloudFormation(projectPath, results),
    detectServerless(projectPath, results),
  ]);

  return results;
}

async function detectDocker(projectPath: string, results: AnalyzedInfrastructure[]): Promise<void> {
  const dockerfilePaths = ['Dockerfile', 'Dockerfile.dev', 'Dockerfile.prod'];

  for (const name of dockerfilePaths) {
    const filePath = path.join(projectPath, name);
    const content = await safeReadFile(filePath);
    if (!content) continue;

    const baseImage = extractDockerBaseImage(content);
    const ports = extractDockerPorts(content);

    results.push({
      type: 'docker',
      name: name === 'Dockerfile' ? 'main' : name.replace('Dockerfile.', ''),
      file: name,
      config: {
        baseImage,
        ...(ports.length > 0 ? { exposedPorts: ports } : {}),
      },
    });
  }
}

async function detectDockerCompose(
  projectPath: string,
  results: AnalyzedInfrastructure[]
): Promise<void> {
  const composeFiles = [
    'docker-compose.yml',
    'docker-compose.yaml',
    'compose.yml',
    'compose.yaml',
    'docker-compose.dev.yml',
    'docker-compose.prod.yml',
  ];

  for (const name of composeFiles) {
    const filePath = path.join(projectPath, name);
    const content = await safeReadFile(filePath);
    if (!content) continue;

    // Extract service names from YAML (simple regex — not full YAML parse)
    const services = extractComposeServices(content);

    results.push({
      type: 'docker-compose',
      name: name.replace(/\.(yml|yaml)$/, ''),
      file: name,
      config: { services },
    });
  }
}

async function detectKubernetes(
  projectPath: string,
  results: AnalyzedInfrastructure[]
): Promise<void> {
  const k8sDirs = ['k8s', 'kubernetes', 'deploy', 'manifests', '.k8s'];

  for (const dir of k8sDirs) {
    const dirPath = path.join(projectPath, dir);
    const exists = await fs
      .stat(dirPath)
      .then((s) => s.isDirectory())
      .catch(() => false);
    if (!exists) continue;

    const files = await listYamlFiles(dirPath);
    for (const file of files) {
      const content = await safeReadFile(file);
      if (!content) continue;

      // Check for k8s kind
      const kindMatch = content.match(/kind:\s*(\w+)/);
      if (kindMatch) {
        const nameMatch = content.match(/name:\s*["']?(\S+)["']?/);
        results.push({
          type: 'kubernetes',
          name: `${kindMatch[1]}/${nameMatch?.[1] ?? 'unknown'}`,
          file: path.relative(projectPath, file),
          config: { kind: kindMatch[1] },
        });
      }
    }
  }
}

async function detectTerraform(
  projectPath: string,
  results: AnalyzedInfrastructure[]
): Promise<void> {
  // Check for .tf files in root or terraform/ or infra/ dirs
  const dirs = [projectPath, path.join(projectPath, 'terraform'), path.join(projectPath, 'infra')];

  for (const dir of dirs) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    const tfFiles = entries.filter((e) => e.isFile() && e.name.endsWith('.tf'));
    if (tfFiles.length === 0) continue;

    for (const tf of tfFiles) {
      const filePath = path.join(dir, tf.name);
      const content = await safeReadFile(filePath);
      if (!content) continue;

      // Extract resource blocks
      const resourcePattern = /resource\s+"(\w+)"\s+"(\w+)"/g;
      let match;
      while ((match = resourcePattern.exec(content)) !== null) {
        results.push({
          type: 'terraform',
          name: `${match[1]}.${match[2]}`,
          file: path.relative(projectPath, filePath),
          config: { resourceType: match[1] },
        });
      }
    }
  }
}

async function detectCloudFormation(
  projectPath: string,
  results: AnalyzedInfrastructure[]
): Promise<void> {
  const candidates = [
    'template.yaml',
    'template.yml',
    'template.json',
    'cloudformation.yaml',
    'cloudformation.yml',
    'cdk.json',
  ];

  for (const name of candidates) {
    const filePath = path.join(projectPath, name);
    const content = await safeReadFile(filePath);
    if (!content) continue;

    if (name === 'cdk.json') {
      results.push({
        type: 'aws-cdk',
        name: 'CDK App',
        file: name,
      });
    } else if (content.includes('AWSTemplateFormatVersion') || content.includes('Resources:')) {
      results.push({
        type: 'cloudformation',
        name: name.replace(/\.(yaml|yml|json)$/, ''),
        file: name,
      });
    }
  }
}

async function detectServerless(
  projectPath: string,
  results: AnalyzedInfrastructure[]
): Promise<void> {
  const candidates = ['serverless.yml', 'serverless.yaml', 'serverless.ts'];

  for (const name of candidates) {
    const filePath = path.join(projectPath, name);
    const content = await safeReadFile(filePath);
    if (!content) continue;

    results.push({
      type: 'serverless',
      name: 'Serverless Framework',
      file: name,
    });
  }
}

// ── Utilities ─────────────────────────────────────────────────────────

function extractDockerBaseImage(content: string): string | undefined {
  const match = content.match(/^FROM\s+(\S+)/m);
  return match?.[1];
}

function extractDockerPorts(content: string): number[] {
  const ports: number[] = [];
  const matches = content.matchAll(/^EXPOSE\s+(.+)$/gm);
  for (const match of matches) {
    const parts = match[1]!.split(/\s+/);
    for (const part of parts) {
      const port = parseInt(part, 10);
      if (!isNaN(port)) ports.push(port);
    }
  }
  return ports;
}

function extractComposeServices(content: string): string[] {
  const services: string[] = [];
  // Look for top-level "services:" section and extract indented keys
  const servicesMatch = content.match(/^services:\s*\n((?:\s+\S.*\n?)*)/m);
  if (servicesMatch) {
    const block = servicesMatch[1]!;
    const servicePattern = /^  (\w[\w-]*):/gm;
    let match;
    while ((match = servicePattern.exec(block)) !== null) {
      services.push(match[1]!);
    }
  }
  return services;
}

async function listYamlFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const nested = await listYamlFiles(fullPath);
        files.push(...nested);
      } else if (entry.name.endsWith('.yml') || entry.name.endsWith('.yaml')) {
        files.push(fullPath);
      }
    }
  } catch {
    // ignore
  }
  return files;
}

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}
