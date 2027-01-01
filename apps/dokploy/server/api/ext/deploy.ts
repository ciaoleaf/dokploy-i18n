import { findComposeById, IS_CLOUD } from "@dokploy/server";
import { extractArgValue } from "@dokploy/server/ext/deploy/environment";
import {
	getComposeDefaultBranch,
	validateOverrides,
} from "@dokploy/server/ext/deploy/overrides";
import {
	getComposeBranches,
	getExtDeployProfile,
	getOverrideConfig,
	upsertExtDeployProfile,
} from "@dokploy/server/ext/deploy/service";
import {
	apiExtDeployComposeId,
	apiExtDeploySaveConfig,
	apiExtDeployTrigger,
} from "@dokploy/server/ext/deploy/types";
import {
	assertGitProviderAccess,
	findGitProviderById,
} from "@dokploy/server/services/git-provider";
import { checkServicePermissionAndAccess } from "@dokploy/server/services/permission";
import type { DeploymentJob } from "@/server/queues/queue-types";
import { myQueue } from "@/server/queues/queueSetup";
import { deploy } from "@/server/utils/deploy";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { audit } from "../utils/audit";

export const extDeployRouter = createTRPCRouter({
	getConfig: protectedProcedure
		.input(apiExtDeployComposeId)
		.query(async ({ input, ctx }) => {
			await checkServicePermissionAndAccess(ctx, input.composeId, {
				service: ["read"],
			});

			const [compose, profile] = await Promise.all([
				findComposeById(input.composeId),
				getExtDeployProfile(input.composeId),
			]);
			const { argKey, enabled, supportsBranch } = await getOverrideConfig(
				compose,
				profile,
			);
			const envArgValue = extractArgValue(compose.env, argKey);
			const defaultPreset = profile?.enabled
				? (profile.presets[0] ?? null)
				: null;

			return {
				sourceType: compose.sourceType,
				supportsBranch,
				defaultBranch: getComposeDefaultBranch(compose),
				currentArgValue: envArgValue?.trim() || defaultPreset,
				argKey,
				presets: profile?.presets ?? [],
				enabled,
				autoDetected: !profile && enabled,
			};
		}),

	saveConfig: protectedProcedure
		.input(apiExtDeploySaveConfig)
		.mutation(async ({ input, ctx }) => {
			await checkServicePermissionAndAccess(ctx, input.composeId, {
				service: ["create"],
			});

			return await upsertExtDeployProfile(input);
		}),

	getBranches: protectedProcedure
		.input(apiExtDeployComposeId)
		.query(async ({ input, ctx }) => {
			await checkServicePermissionAndAccess(ctx, input.composeId, {
				service: ["read"],
			});

			const compose = await findComposeById(input.composeId);
			const providers = {
				github: compose.github,
				gitlab: compose.gitlab,
				bitbucket: compose.bitbucket,
				gitea: compose.gitea,
				"azure-devops": compose.azureDevops,
			};
			if (compose.sourceType === "git" || compose.sourceType === "raw")
				return [];
			const provider = providers[compose.sourceType];
			if (!provider) return [];
			await assertGitProviderAccess(
				ctx.session,
				await findGitProviderById(provider.gitProviderId),
			);
			return await getComposeBranches(compose);
		}),

	deploy: protectedProcedure
		.input(apiExtDeployTrigger)
		.mutation(async ({ input, ctx }) => {
			await checkServicePermissionAndAccess(ctx, input.composeId, {
				deployment: ["create"],
			});

			const [compose, profile] = await Promise.all([
				findComposeById(input.composeId),
				getExtDeployProfile(input.composeId),
			]);
			const extOverrides = validateOverrides(
				input,
				await getOverrideConfig(compose, profile),
			);
			const jobData: DeploymentJob = {
				composeId: input.composeId,
				titleLog: "Manual deployment",
				type: "deploy",
				applicationType: "compose",
				descriptionLog: "",
				server: !!compose.serverId,
				serverId: compose.serverId ?? undefined,
				extOverrides,
			};

			if (IS_CLOUD && compose.serverId) {
				deploy(jobData).catch((error) => {
					console.error("Background deployment failed:", error);
				});
			} else {
				await myQueue.add(
					"deployments",
					{ ...jobData },
					{ removeOnComplete: true, removeOnFail: true },
				);
			}

			await audit(ctx, {
				action: "deploy",
				resourceType: "compose",
				resourceId: compose.composeId,
				resourceName: compose.name,
			});
			return true;
		}),
});
