import type { Sql } from "postgres";

/**
 * Idempotent DDL runner for extension tables.
 */
export const runExtMigrations = async (sql: Sql): Promise<void> => {
	await sql.unsafe(`
		CREATE TABLE IF NOT EXISTS "ext_deploy_profile" (
			"profileConfigId" text PRIMARY KEY NOT NULL,
			"composeId" text NOT NULL UNIQUE REFERENCES "compose"("composeId") ON DELETE CASCADE,
			"argKey" text NOT NULL DEFAULT 'MAVEN_PROFILE',
			"presets" text[] NOT NULL DEFAULT ARRAY[]::text[],
			"enabled" boolean NOT NULL DEFAULT true,
			"updatedAt" text NOT NULL
		);

		CREATE TABLE IF NOT EXISTS "ext_patch_template" (
			"templateId" text PRIMARY KEY NOT NULL,
			"organizationId" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
			"name" text NOT NULL,
			"filePath" text NOT NULL DEFAULT '',
			"content" text NOT NULL,
			"variables" jsonb NOT NULL DEFAULT '[]'::jsonb,
			"updatedAt" text NOT NULL
		);

		CREATE INDEX IF NOT EXISTS "ext_patch_template_org_idx"
			ON "ext_patch_template" ("organizationId");
	`);
};
