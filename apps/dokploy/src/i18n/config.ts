export interface LocaleMeta {
	label: string;
	shortLabel: string;
	/** Case-insensitive BCP-47 prefixes matched on subtag boundaries (longest wins). */
	matchPrefixes: readonly string[];
}

/**
 * Single source of truth for supported locales.
 * To add a locale (e.g. "ja", "zh-TW"), register it here, then add its catalog
 * and date-fns locale in `src/i18n/index.tsx` (and optional fonts in `src/i18n/fonts.css`).
 */
export const LOCALE_REGISTRY = {
	en: {
		label: "English",
		shortLabel: "EN",
		matchPrefixes: ["en"],
	},
	"zh-CN": {
		label: "简体中文",
		shortLabel: "中文",
		matchPrefixes: ["zh-cn", "zh-hans", "zh"],
	},
} as const satisfies Record<string, LocaleMeta>;

export type Locale = keyof typeof LOCALE_REGISTRY;
export const LOCALES = Object.keys(LOCALE_REGISTRY) as readonly Locale[];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "dokploy-locale";

export const LOCALE_LABELS = Object.fromEntries(
	LOCALES.map((code) => [code, LOCALE_REGISTRY[code].label]),
) as Record<Locale, string>;

export const LOCALE_SHORT_LABELS = Object.fromEntries(
	LOCALES.map((code) => [code, LOCALE_REGISTRY[code].shortLabel]),
) as Record<Locale, string>;

export const isLocale = (value: unknown): value is Locale =>
	typeof value === "string" && Object.hasOwn(LOCALE_REGISTRY, value);

// Longest prefix first so more specific tags (e.g. "zh-tw", "zh-hant") win over "zh".
const PREFIX_MATCHERS: ReadonlyArray<{ prefix: string; locale: Locale }> =
	LOCALES.flatMap((locale) =>
		LOCALE_REGISTRY[locale].matchPrefixes.map((prefix) => ({
			prefix: prefix.toLowerCase().replaceAll("_", "-"),
			locale,
		})),
	).sort((a, b) => b.prefix.length - a.prefix.length);

/** Maps e.g. "zh", "zh-cn", "zh-Hans-CN" to a supported locale. */
const normalize = (value: string): Locale | undefined => {
	const lower = value.trim().toLowerCase().replaceAll("_", "-");
	for (const { prefix, locale } of PREFIX_MATCHERS) {
		if (lower === prefix || lower.startsWith(`${prefix}-`)) {
			return locale;
		}
	}
	return undefined;
};

/** Parses quality value from an Accept-Language entry (defaults to 1). */
const parseQuality = (params: string[]): number => {
	for (const param of params) {
		const match = /^q=([0-9.]+)$/i.exec(param.trim());
		if (match) {
			const q = Number(match[1]);
			return Number.isFinite(q) ? q : 0;
		}
	}
	return 1;
};

/** Cookie first, then Accept-Language (respecting q-values), then the default. */
export const resolveLocale = (
	cookieHeader: string | undefined,
	acceptLanguage: string | undefined,
): Locale => {
	const rawCookie = cookieHeader
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${LOCALE_COOKIE}=`))
		?.slice(LOCALE_COOKIE.length + 1);
	if (rawCookie) {
		let decoded = rawCookie;
		try {
			decoded = decodeURIComponent(rawCookie);
		} catch {
			// Keep raw value if malformed.
		}
		if (isLocale(decoded)) return decoded;
	}

	const preferred = (acceptLanguage?.split(",") ?? [])
		.map((entry) => {
			const [tag = "", ...params] = entry.split(";");
			return { tag, q: parseQuality(params) };
		})
		.filter(({ q }) => q > 0)
		.sort((a, b) => b.q - a.q);

	for (const { tag } of preferred) {
		const match = normalize(tag);
		if (match) return match;
	}
	return DEFAULT_LOCALE;
};
