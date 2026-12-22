/**
 * Translation workflow helper (run inside apps/dokploy):
 *
 *   pnpm exec tsx scripts/i18n/extract.ts              # list untranslated keys
 *   pnpm exec tsx scripts/i18n/extract.ts --write      # append untranslated keys with "" to zh-CN.json
 *   pnpm exec tsx scripts/i18n/extract.ts --unused     # list catalog keys no longer found as literals
 *   pnpm exec tsx scripts/i18n/extract.ts --verify     # verify all transformed files and plugin anchors
 *   pnpm exec tsx scripts/i18n/extract.ts --dry <file> # print full transformed source of one file
 *
 * An empty value means "not translated yet"; the UI falls back to English.
 */
import fs from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import { analyze } from "./analyze.ts";
import { transformWithI18n } from "./vite-plugin.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "src");
const CATALOG = path.join(SRC, "i18n/locales/zh-CN.json");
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

const readCatalog = () =>
	JSON.parse(fs.readFileSync(CATALOG, "utf8")) as Record<string, string>;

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

const catalog = readCatalog();
const untranslated = [...found].filter(([key]) => !catalog[key]);

if (has("--verify")) {
	const injectionChecks: [string, string[]][] = [
		[
			"src/routes/__root.tsx",
			[
				"__I18nProvider",
				"__detectRequestLocale",
				"__FallbackLanguageSwitcher",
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
} else if (has("--unused")) {
	const unused = Object.keys(catalog).filter((key) => !found.has(key));
	console.log(unused.join("\n"));
	console.log(
		`\n${unused.length} key(s) not found as literals (keys built dynamically, e.g. t(variable), are expected here)`,
	);
} else if (has("--write")) {
	for (const [key] of untranslated) catalog[key] = "";
	const sorted = Object.fromEntries(
		Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b, "en")),
	);
	fs.writeFileSync(CATALOG, `${JSON.stringify(sorted, null, "\t")}\n`);
	console.log(`Added ${untranslated.length} key(s) to ${rel(CATALOG)}`);
} else {
	for (const [key, where] of untranslated) console.log(`${where}\t${key}`);
	console.log(
		`\n${found.size} translatable string(s), ${untranslated.length} without a translation`,
	);
}
