import { findComposeById, IS_CLOUD } from "@dokploy/server";
import {
	detectComposeArgEnabled,
	extractArgValue,
	getComposeBranches,
	getComposeDefaultBranch,
	getExtDeployProfile,
	supportsComposeGitBranch,
	upsertExtDeployProfile,
} from "@dokploy/server/ext/deploy/service";
import {
	apiExtDeployComposeId,
	apiExtDeploySaveConfig,
	apiExtDeployTrigger,
	EXT_DEFAULT_ARG_KEY,
	type ExtDeployOverrides,
} from "@dokploy/server/ext/deploy/types";
import { checkServicePermissionAndAccess } from "@dokploy/server/services/permission";
import type { DeploymentJob } from "@/server/queues/queue-types";
import { myQueue } from "@/server/queues/queueSetup";
import { deploy } from "@/server/utils/deploy";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { audit } from "../utils/audit";

const cleanExtOverrides = (
	input: {
		branch?: string;
		argOverrides?: Record<string, string>;
	},
	allowedArgKey: string,
): ExtDeployOverrides | undefined => {
	const branch = input.branch?.trim() || undefined;
	const rawVal = input.argOverrides?.[allowedArgKey];
	const argOverrides =
		rawVal !== undefined ? { [allowedArgKey]: rawVal.trim() } : undefined;
	return branch || argOverrides ? { branch, argOverrides } : undefined;
};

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
			const argKey = profile?.argKey || EXT_DEFAULT_ARG_KEY;
			const enabled = profile
				? profile.enabled
				: await detectComposeArgEnabled(
						input.composeId,
						[compose.env, compose.composeFile],
						argKey,
					);

			const envArgValue = extractArgValue(compose.env, argKey);
			const defaultPreset = profile?.enabled
				? (profile.presets[0] ?? null)
				: null;

			return {
				sourceType: compose.sourceType,
				supportsBranch: supportsComposeGitBranch(compose.sourceType),
				defaultBranch: getComposeDefaultBranch(compose),
				currentArgValue: envArgValue ?? defaultPreset,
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
			const allowedArgKey = profile?.argKey || EXT_DEFAULT_ARG_KEY;
			const extOverrides = cleanExtOverrides(input, allowedArgKey);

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
