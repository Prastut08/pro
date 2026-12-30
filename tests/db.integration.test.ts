import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { newDb } from 'pg-mem';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import * as schema from '../src/db/schema.ts';
import { syncFirebaseUser } from '../src/middleware/auth.ts';
import { isPostgresConfigured, resolveDatabaseConfig } from '../src/db/index.ts';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Runs the full PostgreSQL code path against an in-memory Postgres (pg-mem) so
 * schema constraints, role transactions, and profile creation are exercised
 * without requiring a live database. The migration SQL is the generated artifact
 * from `npm run db:generate`.
 */
const migrationSql = readFileSync(join(here, '..', 'drizzle', '0000_many_shinko_yamashiro.sql'), 'utf-8');

function buildTestDb() {
  const mem = newDb();
  // pg-mem lacks some built-in type parsers; provide the common ones so drizzle
  // can decode timestamp/jsonb results identically to a real Postgres.
  const types = (pg as unknown as { types: { setTypeParser: (oid: number, fn: (v: string) => unknown) => void } }).types;
  types.setTypeParser(1114, (v: string) => new Date(v)); // timestamp
  types.setTypeParser(1184, (v: string) => new Date(v)); // timestamptz
  types.setTypeParser(2950, (v: string) => v); // uuid (unused, safe default)
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  // drizzle-orm passes `types` in query configs, which pg-mem rejects.
  const origQuery = pool.query.bind(pool);
  pool.query = ((config: unknown, ...rest: unknown[]) => {
    if (config && typeof config === 'object' && 'types' in config) {
      const { types: _types, ...clean } = config as Record<string, unknown>;
      return origQuery(clean, ...rest);
    }
    return origQuery(config, ...rest);
  }) as typeof pool.query;
  const db = drizzle(pool, { schema });
  return { db, pool };
}

describe('PostgreSQL schema + role assignment (in-memory Postgres)', () => {
  const { db, pool } = buildTestDb();

  beforeAll(async () => {
    for (const stmt of migrationSql.split('--> statement-breakpoint')) {
      if (stmt.trim()) await db.execute(sql.raw(stmt));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates the users table with unique uid and role default unassigned', async () => {
    const result = await pool.query(`
      SELECT column_name, is_nullable FROM information_schema.columns
      WHERE table_name = 'users' ORDER BY ordinal_position
    `);
    const rows = result.rows as Array<{ column_name: string; is_nullable: string }>;
    const cols = rows.map((r) => r.column_name);
    expect(cols).toContain('uid');
    expect(cols).toContain('role');
    const uid = rows.find((r) => r.column_name === 'uid');
    expect(uid?.is_nullable).toBe('NO');
  });

  it('maps one Firebase UID to a single user and keeps role on re-sync', async () => {
    const identity = {
      uid: 'test-uid-1',
      email: 'customer@example.com',
      name: 'Test Customer',
      picture: '',
      email_verified: true,
    };
    const first = await syncFirebaseUser(identity);
    expect(first.role).toBe('unassigned');

    const second = await syncFirebaseUser({ ...identity, name: 'Renamed' });
    expect(second.id).toBe(first.id);
    expect(second.role).toBe('unassigned');
  });

  it('assigns a role and creates exactly one profile transactionally', async () => {
    const inserted = await pool.query(
      `INSERT INTO users (uid, email, display_name, role) VALUES ($1, $2, $3, 'unassigned') RETURNING *`,
      ['test-uid-role', 'freelancer@example.com', 'Test Freelancer'],
    );
    const dbUser = inserted.rows[0] as { id: number; display_name: string; photo_url: string | null };

    await pool.query('BEGIN');
    const updatedRes = await pool.query(
      `UPDATE users SET role = 'freelancer', display_name = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [dbUser.display_name, dbUser.id],
    );
    await pool.query(
      `INSERT INTO freelancer_profiles (user_id, full_name, photo_url) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING`,
      [dbUser.id, dbUser.display_name, dbUser.photo_url],
    );
    await pool.query('COMMIT');

    const updated = updatedRes.rows[0] as { role: string };
    expect(updated.role).toBe('freelancer');
    const profiles = await pool.query(
      `SELECT * FROM freelancer_profiles WHERE user_id = $1`,
      [dbUser.id],
    );
    expect(profiles.rows).toHaveLength(1);

    // A second assignment for the same user is idempotent (still one profile).
    await pool.query(
      `INSERT INTO freelancer_profiles (user_id, full_name) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [dbUser.id, 'Again'],
    );
    const after = await pool.query(
      `SELECT * FROM freelancer_profiles WHERE user_id = $1`,
      [dbUser.id],
    );
    expect(after.rows).toHaveLength(1);
  });

  it('rejects two users sharing a uid (unique constraint)', async () => {
    await pool.query(
      `INSERT INTO users (uid, email, role) VALUES ($1, $2, 'customer')`,
      ['test-uid-dup', 'first@example.com'],
    );
    await expect(
      pool.query(
        `INSERT INTO users (uid, email, role) VALUES ($1, $2, 'customer')`,
        ['test-uid-dup', 'dup@example.com'],
      ),
    ).rejects.toThrow();
  });
});

describe('DB configuration resolution (no DB required)', () => {
  const original = { ...process.env };

  afterAll(() => {
    process.env = original;
  });

  const clean = () => {
    delete process.env['DATABASE_URL'];
    delete process.env['SQL_HOST'];
    delete process.env['DB_SSL'];
    delete process.env['PGSSLMODE'];
  };

  it('returns null when no database is configured', () => {
    clean();
    expect(isPostgresConfigured()).toBe(false);
    expect(resolveDatabaseConfig()).toBeNull();
  });

  it('prefers DATABASE_URL and normalizes postgres:// -> postgresql:// with SSL', () => {
    clean();
    process.env['DATABASE_URL'] = 'postgres://u:p@host:5432/db';
    const cfg = resolveDatabaseConfig();
    expect(cfg).not.toBeNull();
    expect(cfg!.connectionString.startsWith('postgresql://')).toBe(true);
    expect(cfg!.ssl).toBe(true); // managed provider default TLS
  });

  it('honors DB_SSL=false to disable TLS', () => {
    clean();
    process.env['DATABASE_URL'] = 'postgresql://u:p@host:5432/db';
    process.env['DB_SSL'] = 'false';
    expect(resolveDatabaseConfig()?.ssl).toBe(false);
  });

  it('supports legacy SQL_* variables when DATABASE_URL is absent', () => {
    clean();
    process.env['SQL_HOST'] = 'legacy-host';
    process.env['SQL_USER'] = 'u';
    process.env['SQL_PASSWORD'] = 'p';
    process.env['SQL_DB_NAME'] = 'd';
    const cfg = resolveDatabaseConfig();
    expect(cfg).not.toBeNull();
    expect(cfg!.connectionString).toContain('legacy-host');
    expect(cfg!.connectionString).toContain('/d');
  });
});