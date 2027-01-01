import { useCallback } from "react";
import { type TranslateFn, useTranslation } from "~/i18n";
import type { Locale } from "~/i18n/config";
import zhCN from "./locales/zh-CN.json";

const EXT_CATALOGS: Partial<Record<Locale, Record<string, string>>> = {
	"zh-CN": zhCN,
};

const interpolate = (
	template: string,
	params?: Record<string, unknown>,
): string => {
	if (!params) return template;
	return template.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (match, name: string) => {
		const value = params[name];
		return value === undefined || value === null ? match : String(value);
	});
};

/**
 * Extension-scoped translation hook backed by the global I18nProvider context.
 * Resolves keys from extension catalogs first and falls back to upstream `t()`.
 */
export const useExtTranslation = () => {
	const { locale, t: upstreamT, setLocale } = useTranslation();

	const t: TranslateFn = useCallback(
		(key, params) => {
			const catalog = EXT_CATALOGS[locale];
			const extRaw =
				catalog && Object.hasOwn(catalog, key) ? catalog[key] : undefined;
			if (extRaw && extRaw.length > 0) {
				return interpolate(extRaw, params);
			}
			return upstreamT(key, params);
		},
		[locale, upstreamT],
	);

	return { locale, t, setLocale };
};
