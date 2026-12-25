import { boolean, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { organization } from "../db/schema/account";
import { compose } from "../db/schema/compose";
import { EXT_DEFAULT_ARG_KEY } from "./deploy/types";
import type { ExtTemplateVariable } from "./template/types";

/**
 * Extension table for per-compose deploy dialog presets.
 */
export const extDeployProfiles = pgTable("ext_deploy_profile", {
	profileConfigId: text("profileConfigId")
		.notNull()
		.primaryKey()
		.$defaultFn(() => nanoid()),
	composeId: text("composeId")
		.notNull()
		.unique()
		.references(() => compose.composeId, { onDelete: "cascade" }),
	argKey: text("argKey").notNull().default(EXT_DEFAULT_ARG_KEY),
	presets: text("presets").array().notNull().default([]),
	enabled: boolean("enabled").notNull().default(true),
	updatedAt: text("updatedAt")
		.notNull()
		.$defaultFn(() => new Date().toISOString()),
});

export type ExtDeployProfile = typeof extDeployProfiles.$inferSelect;

/**
 * Organization-scoped Patch file templates for Compose and Application services.
 */
export const extPatchTemplates = pgTable("ext_patch_template", {
	templateId: text("templateId")
		.notNull()
		.primaryKey()
		.$defaultFn(() => nanoid()),
	organizationId: text("organizationId")
		.notNull()
		.references(() => organization.id, { onDelete: "cascade" }),
	name: text("name").notNull(),
	filePath: text("filePath").notNull().default(""),
	content: text("content").notNull(),
	variables: jsonb("variables")
		.$type<ExtTemplateVariable[]>()
		.notNull()
		.default([]),
	updatedAt: text("updatedAt")
		.notNull()
		.$defaultFn(() => new Date().toISOString()),
});

export type ExtPatchTemplate = typeof extPatchTemplates.$inferSelect;
