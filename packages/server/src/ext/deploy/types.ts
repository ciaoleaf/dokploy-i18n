import { VALID_BRANCH_REGEX } from "@dokploy/server/utils/git-branch-validation";
import { z } from "zod";

import { EXT_DEFAULT_ARG_KEY, EXT_VARIABLE_KEY } from "../shared";

const extDeployArgKeySchema = z
	.string()
	.trim()
	.min(1, "Arg key is required")
	.regex(
		EXT_VARIABLE_KEY,
		"Arg key must be a valid variable name (letters, digits, underscores)",
	);

const extDeployBranchSchema = z
	.string()
	.trim()
	.min(1, "Branch is required")
	.regex(VALID_BRANCH_REGEX, "Invalid branch name");

const extDeployArgValueSchema = z
	.string()
	.refine((v) => !/[\r\n\0]/.test(v), "Arg value cannot contain newlines");

export interface ExtDeployOverrides {
	branch?: string;
	argOverrides?: Record<string, string>;
}

export const apiExtDeployComposeId = z.object({
	composeId: z.string().min(1),
});

export const apiExtDeploySaveConfig = z.object({
	composeId: z.string().min(1),
	argKey: extDeployArgKeySchema.default(EXT_DEFAULT_ARG_KEY),
	presets: z.array(extDeployArgValueSchema).max(50).default([]),
	enabled: z.boolean().default(true),
});

export const apiExtDeployTrigger = z.object({
	composeId: z.string().min(1),
	branch: extDeployBranchSchema.optional(),
	argOverrides: z
		.record(extDeployArgKeySchema, extDeployArgValueSchema)
		.optional(),
});
