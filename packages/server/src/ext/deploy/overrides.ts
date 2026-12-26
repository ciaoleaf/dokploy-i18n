import { TRPCError } from "@trpc/server";
import type { ExtDeployOverrides } from "./types";

const BRANCH_FIELD_MAP = {
	github: "branch",
	gitlab: "gitlabBranch",
	bitbucket: "bitbucketBranch",
	gitea: "giteaBranch",
	"azure-devops": "azureDevopsBranch",
	git: "customGitBranch",
} as const;

type GitSourceType = keyof typeof BRANCH_FIELD_MAP;

export interface ComposeGitFields {
	sourceType: string;
	branch?: string | null;
	gitlabBranch?: string | null;
	bitbucketBranch?: string | null;
	giteaBranch?: string | null;
	azureDevopsBranch?: string | null;
	customGitBranch?: string | null;
}

export const supportsComposeGitBranch = (sourceType: string): boolean =>
	Object.hasOwn(BRANCH_FIELD_MAP, sourceType);

export const getComposeDefaultBranch = (
	entity: ComposeGitFields,
): string | null => {
	const field = BRANCH_FIELD_MAP[entity.sourceType as GitSourceType];
	return field ? (entity[field] ?? null) : null;
};

export const getBranchFieldPatch = (sourceType: string, branch?: string) => {
	const nextBranch = branch?.trim();
	const field = BRANCH_FIELD_MAP[sourceType as GitSourceType];
	return nextBranch && field ? { [field]: nextBranch } : {};
};

export function validateOverrides(
	input: ExtDeployOverrides,
	config: {
		supportsBranch: boolean;
		enabled: boolean;
		argKey: string;
	},
): ExtDeployOverrides | undefined {
	const branch = input.branch?.trim() || undefined;
	if (branch && !config.supportsBranch) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Branch selection is unavailable for this source",
		});
	}
	const keys = Object.keys(input.argOverrides ?? {});
	if (
		keys.length &&
		(!config.enabled || keys.length !== 1 || keys[0] !== config.argKey)
	) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "Deployment parameter configuration changed. Refresh and retry.",
		});
	}
	const argOverrides = keys.length
		? { [config.argKey]: input.argOverrides![config.argKey]!.trim() }
		: undefined;
	return branch || argOverrides ? { branch, argOverrides } : undefined;
}

export function resolvePreset(
	overrides: ExtDeployOverrides | undefined,
	key: string,
	envValue?: string | null,
	preset?: string,
) {
	if (
		envValue?.trim() ||
		!preset?.trim() ||
		Object.hasOwn(overrides?.argOverrides ?? {}, key)
	)
		return overrides;
	return { ...overrides, argOverrides: { [key]: preset.trim() } };
}

const formatSummary = (extOverrides?: ExtDeployOverrides) => {
	if (!extOverrides) return "";
	const parts: string[] = [];
	if (extOverrides.branch?.trim()) {
		parts.push(`Branch: ${extOverrides.branch.trim()}`);
	}
	if (extOverrides.argOverrides) {
		for (const [key, value] of Object.entries(extOverrides.argOverrides)) {
			if (value.trim()) parts.push(`${key}=****`);
		}
	}
	return parts.join(" | ");
};

export const formatExtDeployDescription = (
	baseDescription: string,
	extOverrides?: ExtDeployOverrides,
): string => {
	const summary = formatSummary(extOverrides);
	if (!summary) return baseDescription;
	return baseDescription ? `${summary} | ${baseDescription}` : summary;
};

export const formatExtCommitDescription = (
	commitHash: string,
	extOverrides?: ExtDeployOverrides,
): string => {
	const summary = formatSummary(extOverrides);
	return summary
		? `${summary} | Commit: ${commitHash}`
		: `Commit: ${commitHash}`;
};
