import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { resolveDatabaseConfig } from './index.ts';

dotenv.config();

const cfg = resolveDatabaseConfig();
if (!cfg) {
  throw new Error(
    'No PostgreSQL connection configured. Set DATABASE_URL (recommended) or SQL_HOST/SQL_USER/SQL_PASSWORD/SQL_DB_NAME.',
  );
}

// Parse the resolved connection string into drizzle-kit's host-based shape so
// this works with both DATABASE_URL and the legacy SQL_* variables.
const url = new URL(cfg.connectionString);
const dbCredentials = {
  host: url.hostname,
  port: url.port ? Number(url.port) : undefined,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.replace(/^\//, ''),
  ssl: cfg.ssl,
};

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});