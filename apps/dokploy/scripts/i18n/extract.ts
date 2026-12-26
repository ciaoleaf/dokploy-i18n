/**
 * Translation workflow helper (run inside apps/dokploy):
 *
 *   pnpm exec tsx scripts/i18n/extract.ts                         # list untranslated keys (all non-default locales)
 *   pnpm exec tsx scripts/i18n/extract.ts --locale zh-CN          # target a specific registered locale
 *   pnpm exec tsx scripts/i18n/extract.ts --write                 # append untranslated keys with "" to target catalog(s)
 *   pnpm exec tsx scripts/i18n/extract.ts --write --locale ja     # create/update locales/ja.json once registered in config.ts
 *   pnpm exec tsx scripts/i18n/extract.ts --unused                # list catalog keys no longer found as literals
 *   pnpm exec tsx scripts/i18n/extract.ts --verify                # verify all transformed files and plugin anchors
 *   pnpm exec tsx scripts/i18n/extract.ts --dry <file>            # print full transformed source of one file
 *
 * An empty value means "not translated yet"; the UI falls back to English.
 */
import fs from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import {
	DEFAULT_LOCALE,
	isLocale,
	LOCALES,
	type Locale,
} from "../../src/i18n/config.ts";
import { analyze } from "./analyze.ts";
import { transformWithI18n } from "./vite-plugin.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "src");
const LOCALES_DIR = path.join(SRC, "i18n/locales");
const EXCLUDED = /[\\/]src[\\/]i18n[\\/]|routeTree\.gen\.ts$/;

const walk = (dir: string): string[] =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return walk(full);
		return /\.tsx?$/.test(entry.name) && !EXCLUDED.test(full) ? [full] : [];
	});

const rel = (file: string) => path.relative(ROOT, file);
const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);

const catalogPath = (locale: Locale) =>
	path.join(LOCALES_DIR, `${locale}.json`);

const readCatalog = (locale: Locale): Record<string, string> => {
	const file = catalogPath(locale);
	if (!fs.existsSync(file)) return {};
	return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
};

const resolveTargetLocales = (): Locale[] => {
	const nonDefault = LOCALES.filter((code) => code !== DEFAULT_LOCALE);
	const flagIndex = args.indexOf("--locale");
	if (flagIndex === -1) return nonDefault;

	const raw = args[flagIndex + 1];
	if (!raw || raw.startsWith("--")) {
		console.error(
			`Error: --locale requires a value ("all" or one of: ${nonDefault.join(", ")})`,
		);
		process.exit(1);
	}
	if (raw === "all") return nonDefault;
	if (!isLocale(raw)) {
		console.error(
			`Error: unknown locale "${raw}". Register it in src/i18n/config.ts first (available: ${nonDefault.join(", ")}).`,
		);
		process.exit(1);
	}
	if (raw === DEFAULT_LOCALE) {
		console.error(
			`Error: "${DEFAULT_LOCALE}" is the source locale and does not use a catalog file.`,
		);
		process.exit(1);
	}
	return [raw];
};

if (has("--dry")) {
	const target = path.resolve(args[args.indexOf("--dry") + 1] ?? "");
	const result = transformWithI18n(fs.readFileSync(target, "utf8"), target);
	console.log(result ?? "(no changes)");
	process.exit(0);
}

const files = walk(SRC);
const found = new Map<string, string>(); // key -> first "file:line"
let verifyFailures = 0;

for (const file of files) {
	const code = fs.readFileSync(file, "utf8");
	const analysis = analyze(code, file);
	for (const [key, line] of analysis.keys)
		if (!found.has(key)) found.set(key, `${rel(file)}:${line}`);

	if (has("--verify")) {
		const out = transformWithI18n(code, file);
		if (!out) continue;
		try {
			parse(out, {
				sourceType: "module",
				plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
			});
		} catch (error) {
			verifyFailures++;
			console.log(`FAIL ${rel(file)}: ${(error as Error).message}`);
		}
	}
}

if (has("--verify")) {
	const injectionChecks: [string, string[]][] = [
		[
			"src/components/shared/list-states.tsx",
			['__t("{{0}} " + (count === 1 ? noun : plural)'],
		],
		[
			"src/components/dashboard/services/list-filters.tsx",
			['key === "type" ?', ": option.label"],
		],
		[
			"src/components/dashboard/docker/disk-usage/show-disk-usage.tsx",
			["__t(__v) : __v))(header.column.columnDef.header)"],
		],
		[
			"src/components/dashboard/settings/servers/validate-server.tsx",
			[
				'useTranslation("provision")',
				'__t("Created")',
				"Checks that the build server has",
			],
		],
		[
			"src/components/dashboard/database/backups/handle-backup.tsx",
			['useTranslation("backup")', '__t("Created")'],
		],
		[
			"src/components/dashboard/settings/destination/handle-destinations.tsx",
			['useTranslation("destination")', '__t("Created")'],
		],
		[
			"src/components/dashboard/settings/sections/profile-section.tsx",
			["Created {{0}} ago"],
		],
		[
			"src/components/dashboard/settings/api/add-api-key.tsx",
			['useTranslation("apiKey")'],
		],
		[
			"src/components/dashboard/settings/notifications/show-notifications.tsx",
			['noun="notification"', '__t("No events")'],
		],
		[
			"src/components/dashboard/docker/images/show-images.tsx",
			["Page {{0}} of {{1}}"],
		],
		[
			"src/components/dashboard/settings/users/project-assignments/resource-actions.tsx",
			["{{0}} service{{1}}", "{{0}} project{{1}}"],
		],
		[
			"src/components/dashboard/settings/billing/show-billing.tsx",
			["{{0}} server{{1}}"],
		],
		[
			"src/components/dashboard/settings/servers/security/exposed-ports-tab.tsx",
			["{{0}} sensitive {{1}} public.", '__t("Listening on")'],
		],
		[
			"src/components/dashboard/settings/notifications/project-scope.tsx",
			["{{0}} selected project was", "{{0}} selected projects were"],
		],
		[
			"src/components/dashboard/settings/api/api-key-access-fields.tsx",
			["__t(__v) : __v))(ACCESS_DESCRIPTIONS[option])"],
		],
		[
			"src/components/proprietary/audit-logs/labels.ts",
			[
				"translate(ACTION_CONFIG",
				"translate(RESOURCE_LABELS",
				"translate(AUTH_METHOD_LABELS",
			],
		],
		...["audit-log-list", "audit-log-details"].map(
			(name): [string, string[]] => [
				`src/components/proprietary/audit-logs/${name}.tsx`,
				[
					'useTranslation("audit")',
					"describeEvent(log, __t)",
					"describeAccess(log, __t)",
				],
			],
		),
		[
			"src/routes/__root.tsx",
			[
				"__I18nProvider",
				"__detectRequestLocale",
				"__FallbackLanguageSwitcher",
				"__i18nFontsCss",
				"lang={__locale}",
			],
		],
		[
			"src/components/ui/form.tsx",
			["__useFormTranslation", "__formT(String(error?.message))"],
		],
		[
			"src/components/layouts/header.tsx",
			["__LanguageSwitcher", "__InlineSwitcherAnchor"],
		],
		["src/components/layouts/onboarding-layout.tsx", ["__LanguageSwitcher"]],
	];
	for (const [target, needles] of injectionChecks) {
		const full = path.join(ROOT, target);
		const out = transformWithI18n(fs.readFileSync(full, "utf8"), full) ?? "";
		for (const needle of needles) {
			if (!out.includes(needle)) {
				verifyFailures++;
				console.log(`FAIL ${target}: missing injected token ${needle}`);
			}
		}
	}
	console.log(
		verifyFailures
			? `${verifyFailures} verification failure(s)`
			: `OK: transformed output of ${files.length} file(s) and ${injectionChecks.length} plugin anchor(s) verified`,
	);
	if (verifyFailures) process.exit(1);
} else {
	const targetLocales = resolveTargetLocales();
	for (const locale of targetLocales) {
		const file = catalogPath(locale);
		const catalog = readCatalog(locale);
		const untranslated = [...found].filter(([key]) => !catalog[key]);

		if (targetLocales.length > 1) {
			console.log(`\n=== ${locale} (${rel(file)}) ===`);
		}

		if (has("--unused")) {
			const unused = Object.keys(catalog).filter((key) => !found.has(key));
			console.log(unused.join("\n"));
			console.log(
				`\n${unused.length} key(s) not found as literals (keys built dynamically, e.g. t(variable), are expected here)`,
			);
		} else if (has("--write")) {
			fs.mkdirSync(LOCALES_DIR, { recursive: true });
			for (const [key] of untranslated) catalog[key] = "";
			const sorted = Object.fromEntries(
				Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b, "en")),
			);
			fs.writeFileSync(file, `${JSON.stringify(sorted, null, "\t")}\n`);
			console.log(`Added ${untranslated.length} key(s) to ${rel(file)}`);
		} else {
			for (const [key, where] of untranslated) console.log(`${where}\t${key}`);
			console.log(
				`\n[${locale}] ${found.size} translatable string(s), ${untranslated.length} without a translation`,
			);
		}
	}
}
