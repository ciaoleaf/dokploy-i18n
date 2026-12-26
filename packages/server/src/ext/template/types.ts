import { z } from "zod";

const ARG_KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

const extPatchEntityTypeSchema = z.enum(["application", "compose"]);
export type ExtPatchEntityType = z.infer<typeof extPatchEntityTypeSchema>;

const normalizeRelativePatchPath = (raw: string): string =>
	raw
		.trim()
		.replace(/\\/g, "/")
		.replace(/^(\.\/)+/, "");

const isSafeRelativePatchPath = (path: string): boolean =>
	path.length > 0 &&
	!path.startsWith("/") &&
	!/[\0\r\n]/.test(path) &&
	!path.split("/").some((seg) => seg === "" || seg === "." || seg === "..");

const safeRelativePath = z
	.string()
	.trim()
	.min(1)
	.max(255)
	.transform(normalizeRelativePatchPath)
	.refine(
		isSafeRelativePatchPath,
		"File path must be a valid relative path without '..'",
	);

const optionalSafeRelativePath = z
	.string()
	.trim()
	.max(255)
	.transform(normalizeRelativePatchPath)
	.refine(
		(path) => path === "" || isSafeRelativePatchPath(path),
		"File path must be a valid relative path without '..'",
	);

const extTemplateVariableSchema = z.object({
	key: z
		.string()
		.trim()
		.min(1)
		.max(64)
		.regex(ARG_KEY_REGEX, "Invalid variable key"),
	label: z.string().trim().min(1).max(80),
	description: z.string().trim().max(300).default(""),
	defaultValue: z.string().max(1000).default(""),
	placeholder: z.string().trim().max(200).default(""),
	multiline: z.boolean().default(false),
});

export type ExtTemplateVariable = z.infer<typeof extTemplateVariableSchema>;

export const apiExtTemplateUpsert = z.object({
	templateId: z.string().min(1).optional(),
	name: z.string().trim().min(1).max(100),
	filePath: optionalSafeRelativePath.default(""),
	content: z.string().min(1),
	variables: z.array(extTemplateVariableSchema).max(30).default([]),
});

export const apiExtTemplateDelete = z.object({
	templateId: z.string().min(1),
});

export const apiExtTemplateApply = z.object({
	expectedPatch: z
		.object({ patchId: z.string().min(1), updatedAt: z.string().nullable() })
		.optional(),
	entityId: z.string().min(1),
	entityType: extPatchEntityTypeSchema,
	templateId: z.string().min(1),
	filePath: safeRelativePath,
	content: z.string().min(1),
});

export type ApiExtTemplateUpsert = z.infer<typeof apiExtTemplateUpsert>;
export type ApiExtTemplateApply = z.infer<typeof apiExtTemplateApply>;
