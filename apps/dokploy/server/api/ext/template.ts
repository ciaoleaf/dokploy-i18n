import {
	applyExtPatchTemplateToEntity,
	deleteExtPatchTemplate,
	listExtPatchTemplates,
	upsertExtPatchTemplate,
} from "@dokploy/server/ext/template/service";
import {
	apiExtTemplateApply,
	apiExtTemplateDelete,
	apiExtTemplateUpsert,
} from "@dokploy/server/ext/template/types";
import {
	checkPermission,
	checkServicePermissionAndAccess,
} from "@dokploy/server/services/permission";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { audit } from "../utils/audit";

export const extTemplateRouter = createTRPCRouter({
	list: protectedProcedure.query(async ({ ctx }) => {
		await checkPermission(ctx, { service: ["read"] });
		return await listExtPatchTemplates(ctx.session.activeOrganizationId);
	}),

	upsert: protectedProcedure
		.input(apiExtTemplateUpsert)
		.mutation(async ({ input, ctx }) => {
			await checkPermission(ctx, { service: ["create"] });
			const saved = await upsertExtPatchTemplate(
				ctx.session.activeOrganizationId,
				input,
			);
			await audit(ctx, {
				action: input.templateId ? "update" : "create",
				resourceType: "settings",
				resourceId: saved.templateId,
				resourceName: saved.name,
				metadata: { type: "patch-template" },
			});
			return saved;
		}),

	remove: protectedProcedure
		.input(apiExtTemplateDelete)
		.mutation(async ({ input, ctx }) => {
			await checkPermission(ctx, { service: ["delete"] });
			const deleted = await deleteExtPatchTemplate(
				input.templateId,
				ctx.session.activeOrganizationId,
			);
			await audit(ctx, {
				action: "delete",
				resourceType: "settings",
				resourceId: deleted.templateId,
				resourceName: deleted.name,
				metadata: { type: "patch-template" },
			});
			return deleted;
		}),

	applyToEntity: protectedProcedure
		.input(apiExtTemplateApply)
		.mutation(async ({ input, ctx }) => {
			await checkServicePermissionAndAccess(ctx, input.entityId, {
				service: ["create"],
			});

			const result = await applyExtPatchTemplateToEntity(
				ctx.session.activeOrganizationId,
				input,
			);

			await audit(ctx, {
				action: result.overwritten ? "update" : "create",
				resourceType: input.entityType,
				resourceId: input.entityId,
				resourceName: result.filePath,
				metadata: { type: "patch" },
			});
			return result;
		}),
});
