import type { Plugin } from "vite";
import { analyze } from "./analyze.ts";
import { components } from "./contexts.ts";
import { injections } from "./injections.ts";
import { sourcePath } from "./source.ts";

/** Runs both structural plugin injections and AST string auto-translation. */
export const transformWithI18n = (
	code: string,
	file: string,
): string | null => {
	const relative = sourcePath(file);
	if (!relative) return null;

	const working = injections.get(relative)?.(code) ?? code;
	const patched = working !== code;

	// Cheap precheck: nothing to translate without JSX, toast, setError, or explicit rules.
	if (
		!working.includes("<") &&
		!working.includes("toast") &&
		!working.includes("setError") &&
		!components[relative]
	) {
		return patched ? working : null;
	}

	return analyze(working, file).apply() ?? (patched ? working : null);
};

/**
 * Pure plugin-mode i18n:
 * - Injects provider, SSR locale detection, form error translation, and language switcher at build time.
 * - Wraps user-visible English strings in t() so every upstream source file stays untouched.
 * Run `pnpm exec tsx scripts/i18n/extract.ts` in apps/dokploy to inspect untranslated strings.
 */
export function i18nAutoTranslate(): Plugin {
	return {
		name: "dokploy-i18n-auto-translate",
		enforce: "pre",
		transform(code, id) {
			if (/[?&](raw|url)(?:[=&]|$)/.test(id)) return null;
			const file = id.split("?")[0] ?? id;
			const out = transformWithI18n(code, file);
			return out ? { code: out, map: null } : null;
		},
	};
}
