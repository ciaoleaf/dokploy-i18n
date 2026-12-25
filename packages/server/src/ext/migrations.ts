import type { Sql } from "postgres";

/**
 * Idempotent DDL runner for extension tables.
 */
export const runExtMigrations = async (_sql: Sql): Promise<void> => {};
