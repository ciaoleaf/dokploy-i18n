import { db } from "@dokploy/server/db";
import { patch } from "@dokploy/server/db/schema";
import { parseEnvironmentKeyValuePair } from "@dokploy/server/utils/docker/utils";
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
import { EXT_DEFAULT_ARG_KEY, type ExtDeployOverrides } from "./types";

export type { ExtDeployOverrides } from "./types";

const BRANCH_FIELD_MAP = {
	github: "branch",
	gitlab: "gitlabBranch",
	bitbucket: "bitbucketBranch",
	gitea: "giteaBranch",
	"azure-devops": "azureDevopsBranch",
	git: "customGitBranch",
} as const;

type GitSourceType = keyof typeof BRANCH_FIELD_MAP;

interface ComposeGitFields {
	sourceType: string;
	branch?: string | null;
	gitlabBranch?: string | null;
	bitbucketBranch?: string | null;
	giteaBranch?: string | null;
	azureDevopsBranch?: string | null;
	customGitBranch?: string | null;
}

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const supportsComposeGitBranch = (sourceType: string): boolean =>
	sourceType in BRANCH_FIELD_MAP;

export const getComposeDefaultBranch = (
	entity: ComposeGitFields,
): string | null => {
	const field = BRANCH_FIELD_MAP[entity.sourceType as GitSourceType];
	return field ? (entity[field] ?? null) : null;
};

const getBranchFieldPatch = (sourceType: string, branch?: string) => {
	const nextBranch = branch?.trim();
	const field = BRANCH_FIELD_MAP[sourceType as GitSourceType];
	return nextBranch && field ? { [field]: nextBranch } : {};
};

/**
 * Merges deploy-time arg overrides into a Compose env block.
 * Non-empty values upsert the key; explicit empty values remove any existing key.
 */
const mergeKeyValueLines = (
	existing: string | null | undefined,
	overrides?: Record<string, string>,
): string | null => {
	if (!overrides) return existing ?? null;
	const entries = Object.entries(overrides).filter(
		([k]) => k.trim().length > 0,
	);
	if (entries.length === 0) return existing ?? null;

	const overrideMap = new Map(entries.map(([k, v]) => [k.trim(), v.trim()]));
	const applied = new Set<string>();
	const result: string[] = [];

	for (const line of existing ? existing.split(/\r?\n/) : []) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
			result.push(line);
			continue;
		}
		const key = parseEnvironmentKeyValuePair(trimmed)[0].trim();
		if (overrideMap.has(key)) {
			const nextVal = overrideMap.get(key) ?? "";
			if (!applied.has(key)) {
				if (nextVal.length > 0) {
					result.push(`${key}=${nextVal}`);
				}
				applied.add(key);
			}
			continue;
		}
		result.push(line);
	}

	for (const [key, value] of overrideMap) {
		if (!applied.has(key) && value.length > 0) {
			result.push(`${key}=${value}`);
		}
	}

	return result.length > 0 ? result.join("\n") : null;
};

export const extractArgValue = (
	raw: string | null | undefined,
	argKey: string,
): string | null => {
	if (!raw) return null;
	let matched: string | null = null;
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
		const [key, value] = parseEnvironmentKeyValuePair(trimmed);
		if (key.trim() === argKey) {
			matched = value.replace(/^"(.*)"$|^'(.*)'$/, "$1$2");
		}
	}
	return matched;
};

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

const resolveEffectiveOverrides = async (
	composeId: string,
	existingEnv: string | null | undefined,
	extOverrides?: ExtDeployOverrides,
): Promise<ExtDeployOverrides | undefined> => {
	const profile = await getExtDeployProfile(composeId);
	if (!profile?.enabled || profile.presets.length === 0) {
		return extOverrides;
	}

	const argKey = profile.argKey.trim() || EXT_DEFAULT_ARG_KEY;
	const hasExplicitOverride =
		extOverrides?.argOverrides !== undefined &&
		Object.hasOwn(extOverrides.argOverrides, argKey);
	const envVal = extractArgValue(existingEnv, argKey)?.trim();
	const firstPreset = profile.presets[0]?.trim();

	if (!hasExplicitOverride && !envVal && firstPreset) {
		return {
			...extOverrides,
			argOverrides: {
				...extOverrides?.argOverrides,
				[argKey]: firstPreset,
			},
		};
	}

	return extOverrides;
};

const formatSummary = (extOverrides?: ExtDeployOverrides) => {
	if (!extOverrides) return "";
	const parts: string[] = [];
	if (extOverrides.branch?.trim()) {
		parts.push(`Branch: ${extOverrides.branch.trim()}`);
	}
	if (extOverrides.argOverrides) {
		for (const [key, value] of Object.entries(extOverrides.argOverrides)) {
			if (value.trim()) parts.push(`${key}=${value.trim()}`);
		}
	}
	return parts.join(" | ");
};

const formatExtDeployDescription = (
	baseDescription: string,
	extOverrides?: ExtDeployOverrides,
): string => {
	const summary = formatSummary(extOverrides);
	if (!summary) return baseDescription;
	return baseDescription ? `${summary} | ${baseDescription}` : summary;
};

const formatExtCommitDescription = (
	commitHash: string,
	extOverrides?: ExtDeployOverrides,
): string => {
	const summary = formatSummary(extOverrides);
	return summary
		? `${summary} | Commit: ${commitHash}`
		: `Commit: ${commitHash}`;
};

/**
 * Single entry point used by upstream deployCompose / rebuildCompose.
 * Resolves effective deploy overrides (explicit dialog override > compose.env > first enabled preset)
 * and provides deployment description formatters backed by the same resolved overrides.
 */
export const prepareExtComposeDeploy = async <
	T extends ComposeGitFields & { composeId: string; env?: string | null },
>(
	composeEntity: T,
	extOverrides?: ExtDeployOverrides,
) => {
	const effectiveOverrides = await resolveEffectiveOverrides(
		composeEntity.composeId,
		composeEntity.env,
		extOverrides,
	);
	const compose = applyExtComposeOverride(composeEntity, effectiveOverrides);
	return {
		compose,
		formatDescription: (baseDescription: string) =>
			formatExtDeployDescription(baseDescription, effectiveOverrides),
		formatCommitDescription: (commitHash: string) =>
			formatExtCommitDescription(commitHash, effectiveOverrides),
	};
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
	const existing = await getExtDeployProfile(input.composeId);

	if (existing) {
		const [updated] = await db
			.update(extDeployProfiles)
			.set({
				argKey: input.argKey.trim(),
				presets,
				enabled: input.enabled,
				updatedAt: now,
			})
			.where(eq(extDeployProfiles.profileConfigId, existing.profileConfigId))
			.returning();
		if (!updated) {
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message: "Failed to update deploy parameter config",
			});
		}
		return updated;
	}

	const [inserted] = await db
		.insert(extDeployProfiles)
		.values({
			composeId: input.composeId,
			argKey: input.argKey.trim(),
			presets,
			enabled: input.enabled,
			updatedAt: now,
		})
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
