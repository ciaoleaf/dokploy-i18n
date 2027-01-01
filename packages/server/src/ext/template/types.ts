import { z } from "zod";
import {
	EXT_VARIABLE_KEY,
	isSafePatchPath,
	normalizePatchPath,
} from "../shared";

const extPatchEntityTypeSchema = z.enum(["application", "compose"]);
export type ExtPatchEntityType = z.infer<typeof extPatchEntityTypeSchema>;

const safeRelativePath = z
	.string()
	.trim()
	.min(1)
	.max(255)
	.transform(normalizePatchPath)
	.refine(
		isSafePatchPath,
		"File path must be a valid relative path without '..'",
	);

const optionalSafeRelativePath = z
	.string()
	.trim()
	.max(255)
	.transform(normalizePatchPath)
	.refine(
		(path) => path === "" || isSafePatchPath(path),
		"File path must be a valid relative path without '..'",
	);

const extTemplateVariableSchema = z.object({
	key: z
		.string()
		.trim()
		.min(1)
		.max(64)
		.regex(EXT_VARIABLE_KEY, "Invalid variable key"),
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
