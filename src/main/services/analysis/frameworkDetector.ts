import * as path from 'path';
import * as fs from 'fs/promises';
import type { DetectedFramework } from '@shared/workspace';
import { FRAMEWORK_DETECTION_RULES } from '@shared/workspace';
import { log } from '../../lib/logger';

/**
 * Detects frameworks used in a project by checking manifest files.
 * Fast, file-based detection — no AST parsing.
 */
export async function detectFrameworks(projectPath: string): Promise<DetectedFramework[]> {
  const results: DetectedFramework[] = [];

  for (const rule of FRAMEWORK_DETECTION_RULES) {
    for (const indicator of rule.indicators) {
      try {
        const filePath = path.resolve(projectPath, indicator.file);
        const stat = await fs.stat(filePath).catch(() => null);

        if (!stat) continue;

        // If it's a directory (e.g. 'k8s/', 'kubernetes/'), just detecting existence is enough
        if (stat.isDirectory()) {
          results.push({
            name: rule.name,
            type: rule.type,
            confidence: 0.7,
            detectedFrom: indicator.file,
          });
          break;
        }

        // File exists — read it
        const content = await fs.readFile(filePath, 'utf-8');

        if (indicator.dependency) {
          // JSON manifest check (package.json)
          const version = extractDependencyVersion(content, indicator.dependency);
          if (version) {
            results.push({
              name: rule.name,
              type: rule.type,
              version,
              confidence: 0.95,
              detectedFrom: indicator.file,
            });
            break;
          }
        } else if (indicator.pattern) {
          // Regex pattern match (requirements.txt, pom.xml, etc.)
          const regex = new RegExp(indicator.pattern, 'i');
          if (regex.test(content)) {
            const version = extractVersionFromText(content, indicator.pattern);
            results.push({
              name: rule.name,
              type: rule.type,
              version: version ?? undefined,
              confidence: 0.85,
              detectedFrom: indicator.file,
            });
            break;
          }
        } else {
          // Just checking file existence (e.g. Dockerfile)
          results.push({
            name: rule.name,
            type: rule.type,
            confidence: 0.9,
            detectedFrom: indicator.file,
          });
          break;
        }
      } catch (err) {
        log.warn(`Framework detection error for ${rule.name}:`, err);
      }
    }
  }

  // Deduplicate by name (keep highest confidence)
  const byName = new Map<string, DetectedFramework>();
  for (const fw of results) {
    const existing = byName.get(fw.name);
    if (!existing || fw.confidence > existing.confidence) {
      byName.set(fw.name, fw);
    }
  }

  return Array.from(byName.values()).sort((a, b) => b.confidence - a.confidence);
}

/** Extract a dependency version from package.json content */
function extractDependencyVersion(packageJsonContent: string, dependency: string): string | null {
  try {
    const pkg = JSON.parse(packageJsonContent);
    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    };
    return deps[dependency] ?? null;
  } catch {
    return null;
  }
}

/** Try to extract a version string near a pattern match in text */
function extractVersionFromText(content: string, pattern: string): string | null {
  // Common patterns: django==3.2, fastapi>=0.100.0, spring-boot-2.7.x
  const versionRegex = new RegExp(`${pattern}[=><~!]*\\s*([\\d][\\d.]*[\\d])`, 'i');
  const match = content.match(versionRegex);
  return match?.[1] ?? null;
}
