import { db } from "@dokploy/server/db";
import { patch } from "@dokploy/server/db/schema";
import { updateDeployment } from "@dokploy/server/services/deployment";
import { getAzureDevopsBranches } from "@dokploy/server/utils/providers/azure-devops";
import { getBitbucketBranches } from "@dokploy/server/utils/providers/bitbucket";
import { getGiteaBranches } from "@dokploy/server/utils/providers/gitea";
import { getGithubBranches } from "@dokploy/server/utils/providers/github";
import {
	getGitlabBranches,
	refreshGitlabToken,
} from "@dokploy/server/utils/providers/gitlab";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { type ExtDeployProfile, extDeployProfiles } from "../schema";
import { EXT_DEFAULT_ARG_KEY } from "../shared";
import { extractArgValue, mergeKeyValueLines } from "./environment";
import {
	type ComposeGitFields,
	formatExtDeployDescription,
	getBranchFieldPatch,
	resolvePreset,
	supportsComposeGitBranch,
	validateOverrides,
} from "./overrides";
import type { ExtDeployOverrides } from "./types";

export type { ExtDeployOverrides } from "./types";

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const applyExtComposeOverride = <
	T extends ComposeGitFields & { env?: string | null },
>(
	composeEntity: T,
	extOverrides?: ExtDeployOverrides,
): T => {
	if (!extOverrides) return composeEntity;
	const branchPatch = getBranchFieldPatch(
		composeEntity.sourceType,
		extOverrides.branch,
	);
	const mergedEnv = mergeKeyValueLines(
		composeEntity.env,
		extOverrides.argOverrides,
	);
	return {
		...composeEntity,
		...branchPatch,
		...(mergedEnv !== composeEntity.env ? { env: mergedEnv } : {}),
	};
};

export async function getOverrideConfig(
	compose: ComposeGitFields & {
		composeId: string;
		env?: string | null;
		composeFile?: string | null;
	},
	profile: ExtDeployProfile | null,
) {
	const argKey = profile?.argKey || EXT_DEFAULT_ARG_KEY;
	const enabled =
		profile?.enabled ??
		(await detectComposeArgEnabled(
			compose.composeId,
			[compose.env, compose.composeFile],
			argKey,
		));
	return {
		argKey,
		enabled,
		supportsBranch: supportsComposeGitBranch(compose.sourceType),
	};
}

/**
 * Single entry point used by upstream deployCompose / rebuildCompose.
 * Resolves effective deploy overrides (explicit dialog override > compose.env > first enabled preset)
 * and provides deployment description formatters backed by the same resolved overrides.
 */
export const prepareExtComposeDeploy = async <
	T extends ComposeGitFields & {
		composeId: string;
		env?: string | null;
		composeFile?: string | null;
	},
>(
	composeEntity: T,
	deployment: { deploymentId: string; description: string | null },
	extOverrides?: ExtDeployOverrides,
) => {
	const profile = await getExtDeployProfile(composeEntity.composeId);
	// Recheck queued jobs against the current configuration.
	const checked = extOverrides
		? validateOverrides(
				extOverrides,
				await getOverrideConfig(composeEntity, profile),
			)
		: undefined;
	const effectiveOverrides =
		profile?.enabled && profile.presets.length
			? resolvePreset(
					checked,
					profile.argKey,
					extractArgValue(composeEntity.env, profile.argKey),
					profile.presets[0],
				)
			: checked;
	const compose = applyExtComposeOverride(composeEntity, effectiveOverrides);
	const formatDescription = (base: string) =>
		formatExtDeployDescription(base, effectiveOverrides);
	const descriptionLog = deployment.description ?? "";
	const description = formatDescription(descriptionLog);
	if (description !== descriptionLog)
		await updateDeployment(deployment.deploymentId, { description });
	return { compose, formatDescription };
};

export const getExtDeployProfile = async (
	composeId: string,
): Promise<ExtDeployProfile | null> => {
	const [row] = await db
		.select()
		.from(extDeployProfiles)
		.where(eq(extDeployProfiles.composeId, composeId))
		.limit(1);
	return row ?? null;
};

export const detectComposeArgEnabled = async (
	composeId: string,
	textsToInspect: Array<string | null | undefined>,
	argKey = EXT_DEFAULT_ARG_KEY,
): Promise<boolean> => {
	const keyRegex = new RegExp(`\\b${escapeRegExp(argKey)}\\b`);
	if (textsToInspect.some((text) => text && keyRegex.test(text))) {
		return true;
	}

	const patches = await db
		.select({ content: patch.content })
		.from(patch)
		.where(and(eq(patch.enabled, true), eq(patch.composeId, composeId)));

	return patches.some((item) => keyRegex.test(item.content));
};

export const upsertExtDeployProfile = async (input: {
	composeId: string;
	argKey: string;
	presets: string[];
	enabled: boolean;
}): Promise<ExtDeployProfile> => {
	const now = new Date().toISOString();
	const presets = Array.from(
		new Set(input.presets.map((p) => p.trim()).filter(Boolean)),
	);
	const values = {
		argKey: input.argKey.trim(),
		presets,
		enabled: input.enabled,
		updatedAt: now,
	};
	const [inserted] = await db
		.insert(extDeployProfiles)
		.values({ composeId: input.composeId, ...values })
		.onConflictDoUpdate({ target: extDeployProfiles.composeId, set: values })
		.returning();
	if (!inserted) {
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "Failed to create deploy parameter config",
		});
	}
	return inserted;
};

export const getComposeBranches = async (entity: {
	sourceType: string;
	githubId?: string | null;
	owner?: string | null;
	repository?: string | null;
	gitlabId?: string | null;
	gitlabProjectId?: number | null;
	gitlabOwner?: string | null;
	gitlabRepository?: string | null;
	bitbucketId?: string | null;
	bitbucketOwner?: string | null;
	bitbucketRepositorySlug?: string | null;
	bitbucketRepository?: string | null;
	giteaId?: string | null;
	giteaOwner?: string | null;
	giteaRepository?: string | null;
	azureDevopsId?: string | null;
	azureDevopsProject?: string | null;
	azureDevopsRepository?: string | null;
}): Promise<{ name: string }[]> => {
	switch (entity.sourceType) {
		case "github": {
			if (!entity.githubId || !entity.owner || !entity.repository) return [];
			const branches = await getGithubBranches({
				githubId: entity.githubId,
				owner: entity.owner,
				repo: entity.repository,
			});
			return (branches ?? []).map((b) => ({ name: b.name }));
		}
		case "gitlab": {
			if (
				!entity.gitlabId ||
				!entity.gitlabProjectId ||
				!entity.gitlabOwner ||
				!entity.gitlabRepository
			) {
				return [];
			}
			await refreshGitlabToken(entity.gitlabId);
			const branches = await getGitlabBranches({
				gitlabId: entity.gitlabId,
				id: entity.gitlabProjectId,
				owner: entity.gitlabOwner,
				repo: entity.gitlabRepository,
			});
			return (branches ?? []).map((b) => ({ name: b.name }));
		}
		case "bitbucket": {
			const repo = entity.bitbucketRepositorySlug || entity.bitbucketRepository;
			if (!entity.bitbucketId || !entity.bitbucketOwner || !repo) return [];
			const branches = await getBitbucketBranches({
				bitbucketId: entity.bitbucketId,
				owner: entity.bitbucketOwner,
				repo,
			});
			return (branches ?? []).map((b) => ({ name: b.name }));
		}
		case "gitea": {
			if (!entity.giteaId || !entity.giteaOwner || !entity.giteaRepository) {
				return [];
			}
			const branches = await getGiteaBranches({
				giteaId: entity.giteaId,
				owner: entity.giteaOwner,
				repo: entity.giteaRepository,
			});
			return (branches ?? []).map((b) => ({ name: b.name }));
		}
		case "azure-devops": {
			if (
				!entity.azureDevopsId ||
				!entity.azureDevopsProject ||
				!entity.azureDevopsRepository
			) {
				return [];
			}
			const branches = await getAzureDevopsBranches({
				azureDevopsId: entity.azureDevopsId,
				project: entity.azureDevopsProject,
				repository: entity.azureDevopsRepository,
			});
			return (branches ?? []).map((b: { name: string }) => ({ name: b.name }));
		}
		default:
			return [];
	}
};
