import * as path from 'path';
import * as fs from 'fs/promises';
import type { DetectedFramework, AnalyzedDataStore } from '@shared/workspace';

/**
 * Detects databases and data stores used by a project.
 * Checks ORM configs, env vars, connection strings, and dependency manifests.
 */
export async function detectDataStores(
  projectPath: string,
  _frameworks: DetectedFramework[]
): Promise<AnalyzedDataStore[]> {
  const stores: AnalyzedDataStore[] = [];

  await Promise.all([
    detectFromPackageJson(projectPath, stores),
    detectFromPythonDeps(projectPath, stores),
    detectFromEnvFiles(projectPath, stores),
    detectFromOrmConfigs(projectPath, stores),
    detectFromDockerCompose(projectPath, stores),
  ]);

  // Deduplicate by type
  const seen = new Set<string>();
  return stores.filter((s) => {
    const key = `${s.type}:${s.name ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function detectFromPackageJson(
  projectPath: string,
  stores: AnalyzedDataStore[]
): Promise<void> {
  const content = await safeReadFile(path.join(projectPath, 'package.json'));
  if (!content) return;

  try {
    const pkg = JSON.parse(content);
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

    const dbDrivers: Record<string, string> = {
      pg: 'postgres',
      'pg-promise': 'postgres',
      postgres: 'postgres',
      mysql: 'mysql',
      mysql2: 'mysql',
      sqlite3: 'sqlite',
      'better-sqlite3': 'sqlite',
      mongodb: 'mongodb',
      mongoose: 'mongodb',
      redis: 'redis',
      ioredis: 'redis',
      '@redis/client': 'redis',
      typeorm: 'orm',
      prisma: 'orm',
      '@prisma/client': 'orm',
      'drizzle-orm': 'orm',
      sequelize: 'orm',
      knex: 'orm',
      elasticsearch: 'elasticsearch',
      '@elastic/elasticsearch': 'elasticsearch',
      '@aws-sdk/client-dynamodb': 'dynamodb',
    };

    for (const [dep, storeType] of Object.entries(dbDrivers)) {
      if (allDeps[dep]) {
        if (storeType !== 'orm') {
          stores.push({ type: storeType, name: dep });
        }
      }
    }
  } catch {
    // Skip malformed JSON
  }
}

async function detectFromPythonDeps(
  projectPath: string,
  stores: AnalyzedDataStore[]
): Promise<void> {
  const depFiles = ['requirements.txt', 'Pipfile', 'pyproject.toml'];
  for (const depFile of depFiles) {
    const content = await safeReadFile(path.join(projectPath, depFile));
    if (!content) continue;

    const pythonDbDrivers: Record<string, string> = {
      psycopg2: 'postgres',
      asyncpg: 'postgres',
      'psycopg2-binary': 'postgres',
      mysqlclient: 'mysql',
      pymysql: 'mysql',
      pymongo: 'mongodb',
      redis: 'redis',
      'django-redis': 'redis',
      celery: 'redis', // Celery typically uses Redis as broker
      boto3: 'aws', // AWS SDK, may use DynamoDB
      elasticsearch: 'elasticsearch',
      sqlalchemy: 'orm',
    };

    for (const [pkg, storeType] of Object.entries(pythonDbDrivers)) {
      if (new RegExp(`\\b${pkg}\\b`, 'i').test(content) && storeType !== 'orm') {
        stores.push({ type: storeType, name: pkg });
      }
    }
  }
}

async function detectFromEnvFiles(projectPath: string, stores: AnalyzedDataStore[]): Promise<void> {
  const envFiles = ['.env.example', '.env.sample', '.env.template', '.env.development'];
  for (const envFile of envFiles) {
    const content = await safeReadFile(path.join(projectPath, envFile));
    if (!content) continue;

    const envPatterns: [RegExp, string][] = [
      [/DATABASE_URL.*postgres/i, 'postgres'],
      [/DATABASE_URL.*mysql/i, 'mysql'],
      [/DATABASE_URL.*sqlite/i, 'sqlite'],
      [/DATABASE_URL.*mongodb/i, 'mongodb'],
      [/POSTGRES_/i, 'postgres'],
      [/MYSQL_/i, 'mysql'],
      [/MONGO_/i, 'mongodb'],
      [/REDIS_URL|REDIS_HOST/i, 'redis'],
      [/ELASTICSEARCH_URL|ELASTIC_/i, 'elasticsearch'],
      [/DYNAMODB_|AWS_DYNAMODB/i, 'dynamodb'],
      [/RABBITMQ_|AMQP_URL/i, 'rabbitmq'],
      [/KAFKA_/i, 'kafka'],
    ];

    for (const [pattern, storeType] of envPatterns) {
      if (pattern.test(content)) {
        // Extract the env var name
        const varMatch = content.match(
          new RegExp(`^(${pattern.source.replace(/\\/g, '\\')}.*)=`, 'im')
        );
        stores.push({
          type: storeType,
          connectionRef: varMatch?.[1]?.split('=')[0]?.trim(),
        });
      }
    }
  }
}

async function detectFromOrmConfigs(
  projectPath: string,
  stores: AnalyzedDataStore[]
): Promise<void> {
  // Prisma
  const prismaSchema = await safeReadFile(path.join(projectPath, 'prisma', 'schema.prisma'));
  if (prismaSchema) {
    const providerMatch = prismaSchema.match(/provider\s*=\s*"(\w+)"/);
    if (providerMatch) {
      const providerMap: Record<string, string> = {
        postgresql: 'postgres',
        mysql: 'mysql',
        sqlite: 'sqlite',
        mongodb: 'mongodb',
        sqlserver: 'mssql',
        cockroachdb: 'cockroachdb',
      };
      const storeType = providerMap[providerMatch[1]!] ?? providerMatch[1]!;
      stores.push({ type: storeType, name: 'prisma', connectionRef: 'DATABASE_URL' });
    }
  }

  // Drizzle config
  const drizzleConfig = await safeReadFile(path.join(projectPath, 'drizzle.config.ts'));
  if (drizzleConfig) {
    const dialectMatch = drizzleConfig.match(/dialect:\s*['"](\w+)['"]/);
    if (dialectMatch) {
      stores.push({ type: dialectMatch[1]!, name: 'drizzle' });
    }
  }

  // Django settings
  const djangoFiles = await findSettingsFile(projectPath, 'settings.py');
  for (const file of djangoFiles) {
    const content = await safeReadFile(file);
    if (!content) continue;

    if (/ENGINE.*postgresql/i.test(content)) stores.push({ type: 'postgres', name: 'django-db' });
    if (/ENGINE.*mysql/i.test(content)) stores.push({ type: 'mysql', name: 'django-db' });
    if (/ENGINE.*sqlite/i.test(content)) stores.push({ type: 'sqlite', name: 'django-db' });
  }
}

async function detectFromDockerCompose(
  projectPath: string,
  stores: AnalyzedDataStore[]
): Promise<void> {
  const composeFiles = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];

  for (const name of composeFiles) {
    const content = await safeReadFile(path.join(projectPath, name));
    if (!content) continue;

    const imagePatterns: [RegExp, string][] = [
      [/image:\s*.*postgres/i, 'postgres'],
      [/image:\s*.*mysql/i, 'mysql'],
      [/image:\s*.*mariadb/i, 'mysql'],
      [/image:\s*.*mongo/i, 'mongodb'],
      [/image:\s*.*redis/i, 'redis'],
      [/image:\s*.*elasticsearch/i, 'elasticsearch'],
      [/image:\s*.*rabbitmq/i, 'rabbitmq'],
      [/image:\s*.*kafka/i, 'kafka'],
      [/image:\s*.*minio/i, 's3'],
    ];

    for (const [pattern, storeType] of imagePatterns) {
      if (pattern.test(content)) {
        stores.push({ type: storeType, name: `docker-compose:${storeType}` });
      }
    }
  }
}

// ── Utilities ─────────────────────────────────────────────────────────

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}

async function findSettingsFile(projectPath: string, name: string): Promise<string[]> {
  const results: string[] = [];
  const IGNORED = new Set([
    'node_modules',
    '.git',
    'dist',
    'build',
    '__pycache__',
    '.venv',
    'venv',
  ]);

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4 || results.length > 5) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.name === name) {
        results.push(fullPath);
      }
    }
  }

  await walk(projectPath, 0);
  return results;
}
