import fs from "node:fs";
import { parse } from "@babel/parser";
import { components } from "./contexts.ts";
import { injections } from "./injections.ts";
import { joinMessages } from "./messages.ts";
import { sourcePath } from "./source.ts";
import { transformWithI18n } from "./vite-plugin.ts";

const checks = new Map<string, string[]>([
	[
		"components/dashboard/project/service-actions.tsx",
		[
			'data-service-tool="Open terminal"',
			"b.dataset.serviceTool === TRANSFER_LABEL",
			"TOOL_ICONS[button.dataset.serviceTool",
		],
	],
	[
		"components/dashboard/project/service-panel.tsx",
		['data-service-tool="Copy link"'],
	],
	[
		"components/dashboard/shared/transfer-service.tsx",
		['data-service-tool="Transfer to another server"'],
	],
	[
		"components/shared/list-states.tsx",
		['__t("{{0}} " + (count === 1 ? noun : plural)'],
	],
	[
		"components/dashboard/services/list-filters.tsx",
		['key === "type" ?', ": option.label"],
	],
	[
		"components/dashboard/docker/disk-usage/show-disk-usage.tsx",
		["__t(__v) : __v))(header.column.columnDef.header)"],
	],
	[
		"components/dashboard/settings/servers/validate-server.tsx",
		[
			'useTranslation("provision")',
			'__t("Created")',
			"Checks that the build server has",
		],
	],
	[
		"components/dashboard/database/backups/handle-backup.tsx",
		['useTranslation("backup")', '__t("Created")'],
	],
	[
		"components/dashboard/settings/destination/handle-destinations.tsx",
		['useTranslation("destination")', '__t("Created")'],
	],
	[
		"components/dashboard/settings/sections/profile-section.tsx",
		["Created {{0}} ago"],
	],
	[
		"components/dashboard/settings/api/add-api-key.tsx",
		['useTranslation("apiKey")'],
	],
	[
		"components/dashboard/settings/notifications/show-notifications.tsx",
		['noun="notification"', '__t("No events")'],
	],
	[
		"components/dashboard/docker/images/show-images.tsx",
		["Page {{0}} of {{1}}"],
	],
	[
		"components/dashboard/settings/users/project-assignments/resource-actions.tsx",
		["{{0}} service{{1}}", "{{0}} project{{1}}"],
	],
	[
		"components/dashboard/settings/billing/show-billing.tsx",
		["{{0}} server{{1}}"],
	],
	[
		"components/dashboard/settings/servers/security/exposed-ports-tab.tsx",
		["{{0}} sensitive {{1}} public.", '__t("Listening on")'],
	],
	[
		"components/dashboard/settings/notifications/project-scope.tsx",
		["{{0}} selected project was", "{{0}} selected projects were"],
	],
	[
		"components/dashboard/settings/api/api-key-access-fields.tsx",
		["__t(__v) : __v))(ACCESS_DESCRIPTIONS[option])"],
	],
	[
		"components/proprietary/audit-logs/labels.ts",
		[
			"translate(ACTION_CONFIG",
			"translate(RESOURCE_LABELS",
			"translate(AUTH_METHOD_LABELS",
		],
	],
	...["audit-log-list", "audit-log-details"].map((name): [string, string[]] => [
		`components/proprietary/audit-logs/${name}.tsx`,
		[
			'useTranslation("audit")',
			"describeEvent(log, __t)",
			"describeAccess(log, __t)",
		],
	]),
	[
		"routes/__root.tsx",
		[
			"__I18nProvider",
			"__detectRequestLocale",
			"__FallbackLanguageSwitcher",
			"__i18nFontsCss",
			"lang={__locale}",
		],
	],
	[
		"components/ui/form.tsx",
		["__useFormTranslation", "__formT(String(error?.message))"],
	],
	[
		"components/layouts/account-menu.tsx",
		["__LanguageSwitcher", "__InlineSwitcherAnchor"],
	],
	["components/layouts/onboarding-layout.tsx", ["__LanguageSwitcher"]],
	[
		"components/dashboard/projects/dashboard-home.tsx",
		["(greeting.hello)", "(greeting.message)"],
	],
	[
		"components/dashboard/projects/projects-stats.tsx",
		[
			'__tg(count === 1 ? "{{0}} project" : "{{0}} projects"',
			'__tg("In {{0}}"',
		],
	],
	[
		"components/dashboard/projects/server-summary.ts",
		[
			'__tg("No remote servers")',
			'__tg("All reachable")',
			'__tg("{{0}} " + state',
		],
	],
	[
		"components/dashboard/infrastructure/server-card.tsx",
		["(role)", "(note)", '__t("Reachable")'],
	],
	[
		"components/dashboard/project/service-card-body.tsx",
		["(kind)", '__t("Server: {{0}}"', "(state.label)"],
	],
	[
		"components/dashboard/project/service-node.tsx",
		['__t(", selected")', '__t(", uses {{0}}"'],
	],
	[
		"components/proprietary/resource-limits/resource-limits-settings.tsx",
		[
			'__t("No limits")',
			'__t("These servers will be left without a profile: {{0}}."',
		],
	],
]);

export function verify(files: string[]): number {
	const pending = new Set([
		...Object.keys(components),
		...injections.keys(),
		...checks.keys(),
	]);
	const stableSelectors = new Set(
		Object.values(components).flatMap(({ selectorLabel }) =>
			selectorLabel ? [`[aria-label="${selectorLabel}"]`] : [],
		),
	);
	const failures: string[] = [];
	let messageCount = 0;
	let expressionCount = 0;
	for (const file of files) {
		const name = sourcePath(file);
		pending.delete(name);
		const code = fs.readFileSync(file, "utf8");
		const fail = (reason: string) =>
			failures.push(`FAIL src/${name}: ${reason}`);
		const rules = components[name]?.messages;
		if (rules) {
			messageCount += rules.length;
			joinMessages(code, rules, (rule) =>
				fail(`missing JSX for message rule ${rule}`),
			);
		}
		try {
			const out = transformWithI18n(code, file);
			// New selectors must not depend on translated display strings.
			for (const [selector] of (out ?? code).matchAll(
				/\[(?:placeholder|aria-label|title|alt)\s*[*^$~|]?=\s*["'][^"'\n]+["']\]/g,
			)) {
				if (!stableSelectors.has(selector))
					fail(`check locale-dependent selector ${selector}`);
			}
			for (const expression of components[name]?.uiExpressions ?? []) {
				expressionCount++;
				if (!out?.includes(`: __v))(${expression})`))
					fail(`missing UI translation for ${expression}`);
			}
			for (const needle of checks.get(name) ?? [])
				if (!out?.includes(needle)) fail(`missing injected token ${needle}`);
			parse(out ?? code, {
				sourceType: "module",
				plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
			});
		} catch (error) {
			fail(error instanceof Error ? error.message : String(error));
		}
	}
	for (const name of pending)
		failures.push(`FAIL src/${name}: component or injection target not found`);
	for (const failure of failures) console.error(failure);
	console.log(
		failures.length
			? `${failures.length} verification failure(s)`
			: `OK: ${files.length} files, ${Object.keys(components).length} component rules, ${expressionCount} UI expressions, ${messageCount} message rules and ${checks.size} plugin checks verified`,
	);
	return failures.length;
}
