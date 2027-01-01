import { type Locale as DateFnsLocale, setDefaultOptions } from "date-fns";
import { zhCN as dateZhCN, enUS } from "date-fns/locale";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "./config";
import zhCN from "./locales/zh-CN.json";

const CATALOGS: Record<Locale, Record<string, string>> = {
	en: {},
	"zh-CN": zhCN,
};

const DATE_FNS_LOCALES: Record<Locale, DateFnsLocale> = {
	en: enUS,
	"zh-CN": dateZhCN,
};

type TranslateParams = Record<string, unknown>;
export type TranslateFn = (key: string, params?: TranslateParams) => string;

let activeLocale: Locale = DEFAULT_LOCALE;

const interpolate = (template: string, params?: TranslateParams): string => {
	if (!params) return template;
	return template.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (match, name: string) => {
		const value = params[name];
		return value === undefined || value === null ? match : String(value);
	});
};

/**
 * Translates a key for the given locale. The English source text is the key
 * itself, so missing or empty entries fall back to `key`.
 */
export const translate = (
	locale: Locale,
	key: string,
	params?: TranslateParams,
): string => {
	const catalog = CATALOGS[locale];
	const raw = Object.hasOwn(catalog, key) ? catalog[key] : undefined;
	const text = raw && raw.length > 0 ? raw : key;
	return interpolate(text, params);
};

/**
 * Fallback translator for non-component code (table column defs, toast helpers)
 * where React hooks cannot be called.
 */
export const tGlobal: TranslateFn = (key, params) =>
	translate(activeLocale, key, params);

/**
 * Syncs client-side module globals (tGlobal fallback and date-fns default locale).
 * Guarded to the browser so concurrent SSR requests never overwrite each other's locale.
 */
const syncClientRuntimeLocale = (locale: Locale) => {
	if (typeof window === "undefined") return;
	activeLocale = locale;
	setDefaultOptions({ locale: DATE_FNS_LOCALES[locale] ?? enUS });
};

interface I18nContextValue {
	locale: Locale;
	t: TranslateFn;
	setLocale: (next: Locale) => void;
}

interface I18nSwitcherContextValue {
	registerInlineSwitcher: () => () => void;
	hasInlineSwitcher: boolean;
}

const I18nContext = createContext<I18nContextValue>({
	locale: DEFAULT_LOCALE,
	t: (key, params) => translate(DEFAULT_LOCALE, key, params),
	setLocale: () => {},
});

const I18nSwitcherContext = createContext<I18nSwitcherContextValue>({
	registerInlineSwitcher: () => () => {},
	hasInlineSwitcher: false,
});

export function I18nProvider({
	locale: initialLocale,
	children,
}: {
	locale: Locale;
	children: ReactNode;
}) {
	const [locale, setLocaleState] = useState<Locale>(initialLocale);
	const [inlineCount, setInlineCount] = useState(0);

	// Keep client-side fallback translator and date-fns locale in sync during render.
	syncClientRuntimeLocale(locale);

	useEffect(() => {
		setLocaleState(initialLocale);
	}, [initialLocale]);

	useEffect(() => {
		document.documentElement.lang = locale;
	}, [locale]);

	const registerInlineSwitcher = useCallback(() => {
		setInlineCount((n) => n + 1);
		return () => setInlineCount((n) => Math.max(0, n - 1));
	}, []);

	const setLocale = useCallback(
		(next: Locale) => {
			if (!isLocale(next) || next === locale) return;
			// biome-ignore lint/suspicious/noDocumentCookie: intentional locale persistence cookie
			document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
			setLocaleState(next);
		},
		[locale],
	);

	const i18nValue = useMemo<I18nContextValue>(
		() => ({
			locale,
			t: (key, params) => translate(locale, key, params),
			setLocale,
		}),
		[locale, setLocale],
	);

	const switcherValue = useMemo<I18nSwitcherContextValue>(
		() => ({
			registerInlineSwitcher,
			hasInlineSwitcher: inlineCount > 0,
		}),
		[registerInlineSwitcher, inlineCount],
	);

	return (
		<I18nContext.Provider value={i18nValue}>
			<I18nSwitcherContext.Provider value={switcherValue}>
				{children}
			</I18nSwitcherContext.Provider>
		</I18nContext.Provider>
	);
}

// Prefer contextual labels (e.g. "Created" as an action vs. a timestamp).
export const useTranslation = (scope?: string) => {
	const context = useContext(I18nContext);
	return useMemo(() => {
		if (!scope) return context;
		const t: TranslateFn = (key, params) => {
			const scoped = CATALOGS[context.locale]?.[`${scope}.${key}`];
			return scoped ? interpolate(scoped, params) : context.t(key, params);
		};
		return { ...context, t };
	}, [context, scope]);
};

export const useI18nSwitcherRegistry = () => useContext(I18nSwitcherContext);
