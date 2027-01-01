interface PatchRule {
	name: string;
	pattern: RegExp;
	replacement: string | ((...args: string[]) => string);
	matches?: number;
}

/**
 * Applies a set of replacements atomically: every anchor must match, otherwise
 * a warning is logged and the original source is returned untouched so upstream
 * refactors can never produce half-patched invalid syntax.
 */
const applyAtomicPatch = (
	label: string,
	code: string,
	header: string,
	rules: PatchRule[],
): string => {
	const missing = rules.filter(({ pattern, matches }) => {
		if (matches === undefined) return code.search(pattern) === -1;
		return code.match(pattern)?.length !== matches;
	});
	if (missing.length > 0) {
		console.warn(
			`[dokploy-i18n] Skipped ${label} patch (anchor mismatch: ${missing.map((m) => m.name).join(", ")})`,
		);
		return code;
	}
	let out = `${header}\n${code}`;
	for (const rule of rules) {
		out =
			typeof rule.replacement === "function"
				? out.replace(rule.pattern, rule.replacement)
				: out.replace(rule.pattern, rule.replacement);
	}
	return out;
};

/**
 * Injects I18nProvider, SSR locale detection, and FallbackLanguageSwitcher into
 * src/routes/__root.tsx at build time so __root.tsx stays identical to upstream.
 */
const patchRootRoute = (code: string): string => {
	const core = applyAtomicPatch(
		"__root.tsx",
		code,
		[
			`import { I18nProvider as __I18nProvider } from "~/i18n";`,
			`import { DEFAULT_LOCALE as __DEFAULT_LOCALE, type Locale as __Locale } from "~/i18n/config";`,
			`import { FallbackLanguageSwitcher as __FallbackLanguageSwitcher } from "~/i18n/language-switcher";`,
			`import { detectRequestLocale as __detectRequestLocale } from "~/i18n/detect-locale";`,
		].join("\n"),
		[
			{
				name: "RootDocument opening",
				pattern:
					/const RootDocument = \(\{ children \}: \{ children: ReactNode \}\) => \(\s*<html lang="en"/,
				replacement:
					"const RootDocument = ({ children }: { children: ReactNode }) => {\n" +
					"\tconst __locale = useRouterState({ select: (s) => (s.matches[0]?.loaderData as { __locale?: __Locale } | undefined)?.__locale }) ?? __DEFAULT_LOCALE;\n" +
					"\treturn (\n" +
					"\t\t<html lang={__locale}",
			},
			{
				name: "Providers wrapper",
				pattern: /<Providers>\{children\}<\/Providers>/,
				replacement:
					"<__I18nProvider locale={__locale}><Providers>{children}</Providers><__FallbackLanguageSwitcher /></__I18nProvider>",
			},
			{
				name: "RootDocument closing",
				pattern: /<\/html>\s*\);/,
				replacement: "</html>\n\t);\n};",
			},
			{
				name: "root loader",
				pattern: /loader:\s*async\s*\(\)\s*=>\s*\{([\s\S]*?)\n\t\},/,
				replacement: (_match: string, body: string) =>
					"loader: async () => {\n" +
					"\t\tconst __locale = await __detectRequestLocale();\n" +
					`\t\tconst __base = await (async () => {${body}\n\t\t})();\n` +
					"\t\treturn { ...(__base ?? {}), __locale } as typeof __base & { __locale: __Locale };\n" +
					"\t},",
			},
		],
	);

	// Kept separate from core i18n injection so upstream changes to appCss links
	// only degrade locale fonts rather than disabling I18nProvider.
	return applyAtomicPatch(
		"__root.tsx (fonts)",
		core,
		`import __i18nFontsCss from "~/i18n/fonts.css?url";`,
		[
			{
				name: "appCss stylesheet link",
				pattern: /\{\s*rel:\s*"stylesheet",\s*href:\s*appCss\s*\},/,
				replacement:
					'{ rel: "stylesheet", href: appCss },\n\t\t\t{ rel: "stylesheet", href: __i18nFontsCss },',
			},
		],
	);
};

/**
 * Translates Zod validation error messages inside FormMessage without editing form.tsx.
 */
const patchFormUi = (code: string): string =>
	applyAtomicPatch(
		"form.tsx",
		code,
		`import { useTranslation as __useFormTranslation } from "~/i18n";`,
		[
			{
				name: "useFormField",
				pattern: /const \{ error, formMessageId \} = useFormField\(\);/,
				replacement:
					"const { error, formMessageId } = useFormField();\n\tconst { t: __formT } = __useFormTranslation();",
			},
			{
				name: "error.message",
				pattern: /String\(error\?\.message\)/,
				replacement: "__formT(String(error?.message))",
			},
		],
	);

/**
 * Injects the inline LanguageSwitcher into the account menu in account-menu.tsx.
 * If an upstream refactor changes the anchor, this safely no-ops and
 * FallbackLanguageSwitcher automatically appears in the corner.
 */
const patchAccountMenu = (code: string): string =>
	applyAtomicPatch(
		"account-menu.tsx",
		code,
		[
			`import { Languages as __I18nLanguagesIcon } from "lucide-react";`,
			`import { InlineSwitcherAnchor as __InlineSwitcherAnchor, LanguageSwitcher as __LanguageSwitcher } from "~/i18n/language-switcher";`,
		].join("\n"),
		[
			{
				name: "ThemeSwitcher anchor",
				pattern: /(<ThemeSwitcher\s*\/>\s*<\/div>)/,
				replacement:
					"$1\n" +
					`\t\t\t\t<div className="mt-1.5 flex h-8 items-center justify-between px-1.5 text-sm">\n` +
					`\t\t\t\t\t<span className="flex items-center gap-1.5">\n` +
					`\t\t\t\t\t\t<__I18nLanguagesIcon className="size-3.5 text-muted-foreground" />\n` +
					"\t\t\t\t\t\tLanguage\n" +
					"\t\t\t\t\t</span>\n" +
					"\t\t\t\t\t<__LanguageSwitcher />\n" +
					"\t\t\t\t</div>",
			},
			{
				name: "AccountMenu root opening",
				pattern: /(return \(\s*)(<DropdownMenu>)/,
				replacement: "$1<><__InlineSwitcherAnchor />$2",
			},
			{
				name: "AccountMenu root closing",
				pattern: /(<\/DropdownMenu>)(\s*\);)/,
				replacement: "$1</>$2",
			},
		],
	);

/**
 * Injects the inline LanguageSwitcher into the footer of onboarding-layout.tsx.
 * Safely no-ops if upstream removes the footer; FallbackLanguageSwitcher takes over.
 */
const patchOnboardingLayout = (code: string): string =>
	applyAtomicPatch(
		"onboarding-layout.tsx",
		code,
		`import { LanguageSwitcher as __LanguageSwitcher } from "~/i18n/language-switcher";`,
		[
			{
				name: "footer closing tag",
				pattern: /<\/footer>/,
				replacement: `<__LanguageSwitcher showIcon className="ml-2" />\n\t\t\t</footer>`,
			},
		],
	);

// Translate at render time so switching languages also updates audit summaries.
const patchAuditLabels = (code: string) =>
	applyAtomicPatch("audit-logs/labels.ts", code, "", [
		{
			name: "audit formatters",
			matches: 2,
			pattern: /(describe(?:Event|Access) = \(log: AuditLog)\)/g,
			replacement: "$1, translate: (key: string) => string = key => key)",
		},
		{
			name: "audit action",
			pattern:
				/ACTION_CONFIG\[log.action as AuditAction\]\?\.label \?\? log.action/,
			replacement: "translate($&)",
		},
		{
			name: "audit resource",
			pattern:
				/RESOURCE_LABELS\[log.resourceType as AuditResourceType\] \?\? log.resourceType/,
			replacement: "translate($&)",
		},
		{
			name: "audit access",
			pattern: /AUTH_METHOD_LABELS\[log.authMethod\] \?\? log.authMethod/,
			replacement: "translate($&)",
		},
	]);

// The Add button and input share a row. A document-wide placeholder lookup
// breaks after translation and may also pick another open form.
const patchWatchPath = (code: string) =>
	applyAtomicPatch("watch path", code, "", [
		{
			name: "Add button input lookup",
			matches: 1,
			pattern:
				/onClick=\{\(\) => \{\s*const input = document\.querySelector\(\s*'input\[placeholder\*?="Enter a path[^"]*"\]',?\s*\) as HTMLInputElement;/g,
			replacement:
				'onClick={(event) => {\nconst input = event.currentTarget.parentElement?.querySelector("input");\nif (!input) return;',
		},
	]);

// The compact menu reads the accessible label for display, but needs the
// original tool key to select its icon and place the transfer action.
const serviceTool = (label: string): PatchRule => ({
	name: label,
	matches: 1,
	pattern: new RegExp(`aria-label="${label}"`, "g"),
	replacement: `data-service-tool="${label}" $&`,
});

const patchServiceActions = (code: string) =>
	applyAtomicPatch("service actions", code, "", [
		serviceTool("Open terminal"),
		{
			name: "transfer group",
			pattern: /b\.ariaLabel === TRANSFER_LABEL/,
			replacement: "b.dataset.serviceTool === TRANSFER_LABEL",
		},
		{
			name: "tool icon",
			pattern: /TOOL_ICONS\[button\.ariaLabel/,
			replacement: "TOOL_ICONS[button.dataset.serviceTool",
		},
	]);

// These are the only structural changes made in memory during a build.
export const injections = new Map<string, (code: string) => string>([
	["routes/__root.tsx", patchRootRoute],
	["components/ui/form.tsx", patchFormUi],
	["components/layouts/account-menu.tsx", patchAccountMenu],
	["components/layouts/onboarding-layout.tsx", patchOnboardingLayout],
	["components/proprietary/audit-logs/labels.ts", patchAuditLabels],
	["components/dashboard/project/service-actions.tsx", patchServiceActions],
	[
		"components/dashboard/project/service-panel.tsx",
		(code) =>
			applyAtomicPatch("service panel", code, "", [serviceTool("Copy link")]),
	],
	[
		"components/dashboard/shared/transfer-service.tsx",
		(code) =>
			applyAtomicPatch("transfer service", code, "", [
				serviceTool("Transfer to another server"),
			]),
	],
]);

for (const provider of ["git", "github", "gitlab", "bitbucket", "gitea"]) {
	injections.set(
		`components/dashboard/application/general/generic/save-${provider}-provider.tsx`,
		patchWatchPath,
	);
	injections.set(
		`components/dashboard/compose/general/generic/save-${provider}-provider-compose.tsx`,
		patchWatchPath,
	);
}
