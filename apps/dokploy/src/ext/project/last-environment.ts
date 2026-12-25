import { useEffect } from "react";

const STORAGE_KEY_PREFIX = "dokploy:ext:last-env:";

const canUseStorage = () =>
	typeof window !== "undefined" && typeof window.localStorage !== "undefined";

/**
 * Reads the last active environment ID remembered for a project.
 */
const getLastProjectEnvironmentId = (projectId: string): string | undefined => {
	if (!projectId || !canUseStorage()) return undefined;
	try {
		return (
			window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${projectId}`) ??
			undefined
		);
	} catch {
		return undefined;
	}
};

/**
 * Persists the active environment ID for a project so reopening returns to it.
 */
const setLastProjectEnvironmentId = (
	projectId: string,
	environmentId: string,
): void => {
	if (!projectId || !environmentId || !canUseStorage()) return;
	try {
		window.localStorage.setItem(
			`${STORAGE_KEY_PREFIX}${projectId}`,
			environmentId,
		);
	} catch {
		// Ignore storage quota or private-mode errors.
	}
};

interface ExtEnvironmentRef {
	environmentId: string;
	isDefault?: boolean;
}

/**
 * Resolves the preferred environment for a project:
 * explicit URL param -> remembered environment -> project default -> first available.
 */
export const resolvePreferredEnvironmentId = (
	projectId: string,
	environments: readonly ExtEnvironmentRef[] | undefined,
	requestedEnvironmentId?: string,
): string | undefined => {
	if (!environments || environments.length === 0) {
		return requestedEnvironmentId;
	}
	if (
		requestedEnvironmentId &&
		environments.some((env) => env.environmentId === requestedEnvironmentId)
	) {
		return requestedEnvironmentId;
	}
	const rememberedId = getLastProjectEnvironmentId(projectId);
	if (
		rememberedId &&
		environments.some((env) => env.environmentId === rememberedId)
	) {
		return rememberedId;
	}
	return (
		environments.find((env) => env.isDefault)?.environmentId ??
		environments[0]?.environmentId
	);
};

/**
 * Resolves the active environment ID for a project page and remembers it in localStorage.
 */
export const useExtProjectEnvironmentId = (
	projectId: string,
	environments: readonly ExtEnvironmentRef[] | undefined,
	requestedEnvironmentId?: string,
): string => {
	const environmentId =
		resolvePreferredEnvironmentId(
			projectId,
			environments,
			requestedEnvironmentId,
		) ?? "";

	useEffect(() => {
		if (
			environmentId &&
			environments?.some((env) => env.environmentId === environmentId)
		) {
			setLastProjectEnvironmentId(projectId, environmentId);
		}
	}, [projectId, environmentId, environments]);

	return environmentId;
};
