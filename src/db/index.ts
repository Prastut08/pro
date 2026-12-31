import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

const normalizeUrl = (url: string): string => {
  // pg requires postgresql://; tolerate postgres:// and any scheme spelling.
  if (url.startsWith('postgres://')) return `postgresql${url.slice('postgres'.length)}`;
  return url;
};

export function resolveDatabaseConfig():
  | {
      connectionString: string;
      ssl: boolean;
    }
  | null {
  const connectionString = process.env['DATABASE_URL']?.trim();
  const sqlHost = process.env['SQL_HOST']?.trim();
  const hasLegacySql =
    Boolean(sqlHost) &&
    Boolean(process.env['SQL_USER']?.trim()) &&
    Boolean(process.env['SQL_PASSWORD']?.trim()) &&
    Boolean(process.env['SQL_DB_NAME']?.trim());

  if (!connectionString && !hasLegacySql) return null;

  const sslSetting = process.env['DB_SSL']?.trim().toLowerCase();
  const sslMode = process.env['PGSSLMODE']?.trim().toLowerCase();

  // Render's managed Postgres requires TLS. Allow explicit opt-out only.
  let ssl: boolean;
  if (sslSetting === 'false' || sslMode === 'disable') ssl = false;
  else if (sslSetting === 'require' || sslSetting === 'no-verify' || sslMode === 'require' || sslMode === 'prefer') ssl = true;
  else ssl = true; // default secure for managed providers

  if (connectionString) return { connectionString: normalizeUrl(connectionString), ssl };

  return {
    connectionString: `postgresql://${process.env['SQL_USER']}:${encodeURIComponent(process.env['SQL_PASSWORD'] ?? '')}@${sqlHost}:${process.env['SQL_PORT'] ?? '5432'}/${process.env['SQL_DB_NAME']}`,
    ssl,
  };
}

export function isPostgresConfigured(): boolean {
  return Boolean(resolveDatabaseConfig());
}

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (poolInstance) return poolInstance;
  const cfg = resolveDatabaseConfig();
  if (!cfg) {
    throw new Error('No PostgreSQL connection configured (DATABASE_URL or SQL_*).');
  }
  poolInstance = new Pool({
    connectionString: cfg.connectionString,
    ssl: cfg.ssl ? { rejectUnauthorized: process.env['DB_SSL_REJECT_UNAUTHORIZED'] !== 'false' } : false,
    max: Number(process.env['PG_POOL_MAX'] ?? 10),
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  });
  poolInstance.on('error', (err) => {
    console.error('Unexpected error on idle SQL pool client:', err.message);
  });
  return poolInstance;
}

/**
 * Verifies actual PostgreSQL connectivity by executing `SELECT 1`.
 * Never logs connection strings or credentials.
 */
export async function verifyDatabaseConnection(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  await getPool().query('SELECT 1');
  return true;
}

// Lazily constructed so the app can boot with the JSON fallback when no DB is
// configured. All production code paths guard with `isPostgresConfigured()`.
export const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get(_target, prop) {
    const instance = drizzle(getPool(), { schema }) as unknown as Record<string | symbol, unknown>;
    return instance[prop];
  },
});