import { db } from "@dokploy/server/db";
import { patch } from "@dokploy/server/db/schema";
import { findApplicationById } from "@dokploy/server/services/application";
import { findComposeById } from "@dokploy/server/services/compose";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { type ExtPatchTemplate, extPatchTemplates } from "../schema";
import type {
	ApiExtTemplateApply,
	ApiExtTemplateUpsert,
	ExtPatchEntityType,
	ExtTemplateVariable,
} from "./types";

const sanitizeVariables = (
	variables: ExtTemplateVariable[],
): ExtTemplateVariable[] => {
	const seen = new Set<string>();
	const result: ExtTemplateVariable[] = [];
	for (const item of variables) {
		const key = item.key.trim();
		const label = item.label.trim();
		if (!key || !label || seen.has(key)) continue;
		seen.add(key);
		result.push({
			key,
			label,
			description: item.description.trim(),
			defaultValue: item.defaultValue,
			placeholder: item.placeholder.trim(),
			multiline: Boolean(item.multiline),
		});
	}
	return result;
};

const normalizeTrailingNewline = (content: string) =>
	content.endsWith("\n") ? content : `${content}\n`;

export const listExtPatchTemplates = async (
	organizationId: string,
): Promise<ExtPatchTemplate[]> =>
	db
		.select()
		.from(extPatchTemplates)
		.where(eq(extPatchTemplates.organizationId, organizationId))
		.orderBy(desc(extPatchTemplates.updatedAt), asc(extPatchTemplates.name));

const findExtPatchTemplateById = async (
	templateId: string,
	organizationId: string,
): Promise<ExtPatchTemplate | null> => {
	const [row] = await db
		.select()
		.from(extPatchTemplates)
		.where(
			and(
				eq(extPatchTemplates.templateId, templateId),
				eq(extPatchTemplates.organizationId, organizationId),
			),
		)
		.limit(1);
	return row ?? null;
};

export const upsertExtPatchTemplate = async (
	organizationId: string,
	input: ApiExtTemplateUpsert,
): Promise<ExtPatchTemplate> => {
	const now = new Date().toISOString();
	const values = {
		name: input.name.trim(),
		filePath: input.filePath,
		content: normalizeTrailingNewline(input.content),
		variables: sanitizeVariables(input.variables),
		updatedAt: now,
	};

	if (input.templateId) {
		const [updated] = await db
			.update(extPatchTemplates)
			.set(values)
			.where(
				and(
					eq(extPatchTemplates.templateId, input.templateId),
					eq(extPatchTemplates.organizationId, organizationId),
				),
			)
			.returning();
		if (!updated) {
			throw new TRPCError({
				code: "NOT_FOUND",
				message: "Template not found",
			});
		}
		return updated;
	}

	const [inserted] = await db
		.insert(extPatchTemplates)
		.values({
			organizationId,
			...values,
		})
		.returning();
	if (!inserted) {
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "Failed to create template",
		});
	}
	return inserted;
};

export const deleteExtPatchTemplate = async (
	templateId: string,
	organizationId: string,
): Promise<ExtPatchTemplate> => {
	const [deleted] = await db
		.delete(extPatchTemplates)
		.where(
			and(
				eq(extPatchTemplates.templateId, templateId),
				eq(extPatchTemplates.organizationId, organizationId),
			),
		)
		.returning();
	if (!deleted) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Template not found",
		});
	}
	return deleted;
};

const validatePatchTarget = async (
	organizationId: string,
	entityId: string,
	entityType: ExtPatchEntityType,
): Promise<void> => {
	if (entityType === "compose") {
		const composeEntity = await findComposeById(entityId);
		if (composeEntity.environment.project.organizationId !== organizationId) {
			throw new TRPCError({
				code: "UNAUTHORIZED",
				message: "You are not authorized to access this compose service",
			});
		}
		if (composeEntity.sourceType === "raw") {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "Patches are not supported for raw compose services",
			});
		}
		return;
	}

	const appEntity = await findApplicationById(entityId);
	if (appEntity.environment.project.organizationId !== organizationId) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "You are not authorized to access this application",
		});
	}
	if (appEntity.sourceType === "docker") {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Patches are not supported for docker image applications",
		});
	}
};

/**
 * Applies a Patch template by creating or overwriting a native Dokploy Patch (decoupled copy).
 */
export const applyExtPatchTemplateToEntity = async (
	organizationId: string,
	input: ApiExtTemplateApply,
) => {
	// 1. Validate target service and template ownership.
	const [, template] = await Promise.all([
		validatePatchTarget(organizationId, input.entityId, input.entityType),
		findExtPatchTemplateById(input.templateId, organizationId),
	]);

	if (!template) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Template not found",
		});
	}

	// 2. Create or overwrite the native Patch.
	const filePath = input.filePath;
	const content = normalizeTrailingNewline(input.content);
	const expected = input.expectedPatch;
	const target =
		input.entityType === "application" ? patch.applicationId : patch.composeId;
	// Each write checks the preview in the same statement. Unique path constraints guard inserts.
	const [savedPatch] = expected
		? await db
				.update(patch)
				.set({ type: "create", content, updatedAt: new Date().toISOString() })
				.where(
					and(
						eq(target, input.entityId),
						eq(patch.filePath, filePath),
						eq(patch.patchId, expected.patchId),
						expected.updatedAt === null
							? isNull(patch.updatedAt)
							: eq(patch.updatedAt, expected.updatedAt),
					),
				)
				.returning({ patchId: patch.patchId })
		: await db
				.insert(patch)
				.values({
					applicationId:
						input.entityType === "application" ? input.entityId : undefined,
					composeId:
						input.entityType === "compose" ? input.entityId : undefined,
					filePath,
					type: "create",
					content,
				})
				.onConflictDoNothing()
				.returning({ patchId: patch.patchId });
	if (!savedPatch)
		throw new TRPCError({
			code: "CONFLICT",
			message: "Patch changed. Review it before applying again.",
		});

	return {
		patchId: savedPatch.patchId,
		filePath,
		overwritten: Boolean(expected),
	};
};
