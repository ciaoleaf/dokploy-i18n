import type { Sql } from "postgres";

/**
 * Idempotent DDL runner for extension tables.
 */
export const runExtMigrations = async (sql: Sql): Promise<void> => {
	await sql.unsafe(`
		CREATE TABLE IF NOT EXISTS "ext_deploy_profile" (
			"profileConfigId" text PRIMARY KEY NOT NULL,
			"composeId" text NOT NULL UNIQUE REFERENCES "compose"("composeId") ON DELETE CASCADE,
			"argKey" text NOT NULL DEFAULT 'BUILD_ARGS',
			"presets" text[] NOT NULL DEFAULT ARRAY[]::text[],
			"enabled" boolean NOT NULL DEFAULT true,
			"updatedAt" text NOT NULL
		);
	`);
};
