export const LOCALES = ["en", "zh-CN"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "dokploy-locale";

export const LOCALE_LABELS: Record<Locale, string> = {
	en: "English",
	"zh-CN": "简体中文",
};

export const LOCALE_SHORT_LABELS: Record<Locale, string> = {
	en: "EN",
	"zh-CN": "中文",
};

export const isLocale = (value: unknown): value is Locale =>
	typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** Maps e.g. "zh", "zh-cn", "zh-Hans-CN" to a supported locale. */
const normalize = (value: string): Locale | undefined => {
	const lower = value.trim().toLowerCase();
	if (lower === "en" || lower.startsWith("en-")) return "en";
	if (lower === "zh" || lower.startsWith("zh-")) return "zh-CN";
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
