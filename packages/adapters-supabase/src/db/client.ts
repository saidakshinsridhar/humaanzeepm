import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export function createDrizzleDb(databaseUrl: string) {
  const client = postgres(databaseUrl, {
    prepare: false, // Required for Supabase PgBouncer / Transaction pooler
    max: 5,
  });
  return {
    db: drizzle(client, { schema }),
    close: () => client.end(),
  };
}

export type DrizzleDb = ReturnType<typeof createDrizzleDb>['db'];
