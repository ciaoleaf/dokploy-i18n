import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { compose } from "../db/schema/compose";
import { EXT_DEFAULT_ARG_KEY } from "./deploy/types";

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
