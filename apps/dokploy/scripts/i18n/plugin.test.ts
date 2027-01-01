import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { analyze } from "./analyze.ts";
import { joinMessages } from "./messages.ts";
import { sourceRoot } from "./source.ts";
import { transformWithI18n } from "./vite-plugin.ts";

const source = "export const Example = () => <span>Created</span>";
const transform = (name: string) =>
	transformWithI18n(source, path.resolve(sourceRoot, name));

test("ignore runtime, generated code and other workspace packages", () => {
	for (const file of [
		"i18n/index.tsx",
		"routeTree.gen.ts",
		"../node_modules/demo/src/view.tsx",
		"../../../packages/server/src/view.tsx",
	]) {
		assert.equal(transform(file), null);
	}
});

test("service panel labels remain selectable by the canvas and deployment logs", () => {
	const file = path.resolve(
		sourceRoot,
		"components/dashboard/project/service-details.tsx",
	);
	const source = readFileSync(file, "utf8");
	const output = transformWithI18n(source, file) ?? source;
	assert.equal(output.match(/aria-label="Service details"/g)?.length, 2);
	const example =
		'export const Example = () => <button aria-label="Close" title="Service details" />';
	const translated = transformWithI18n(example, file);
	assert.match(translated ?? "", /aria-label=\{__t\("Close"\)\}/);
	assert.match(translated ?? "", /title=\{__t\("Service details"\)\}/);
});

test("a same-named component cannot inherit another component's scope", () => {
	const file = "components/dashboard/settings/servers/validate-server.tsx";
	const scoped = transform(file);
	assert.match(scoped ?? "", /useTranslation\("provision"\)/);
	assert.equal(
		transformWithI18n(
			source,
			path.join(sourceRoot, file).replaceAll("/", "\\"),
		),
		scoped,
	);
	assert.match(
		transform("components/other/validate-server.tsx") ?? "",
		/useTranslation\(\)/,
	);
});

test("changed JSX is left intact and the unmatched rule is reported", () => {
	const missing: string[] = [];
	const text = "<p>View all results</p>";
	assert.equal(
		joinMessages(text, ["all"], (key) => missing.push(key)),
		text,
	);
	assert.deepEqual(missing, ["all"]);
});

test("preview branch and tag names pass through unchanged", () => {
	const file = path.join(
		sourceRoot,
		"components/dashboard/application/preview-deployments/show-preview-deployments.tsx",
	);
	const code = "export const Example = ({ label }) => <span>{label}</span>";
	assert.equal(transformWithI18n(code, file), null);
});

test("extract both service tab labels and translate them at render time", () => {
	const file = path.join(
		sourceRoot,
		"components/dashboard/project/service-panel.tsx",
	);
	const code = `export const ServicePanel = ({ hasSource }) => {
		const section = { label: hasSource ? "General" : "Settings" };
		return <button>{section.label}</button>;
	};`;
	const result = analyze(code, file);
	assert.deepEqual([...result.keys.keys()], ["General", "Settings"]);
	assert.match(result.apply() ?? "", /__t\(__v\).*\(section\.label\)/);
});

test("extract visible titles but skip CSS in classNames", () => {
	const source = `const options = {
		title: "Server settings",
		classNames: { title: "text-[14px]! font-medium! leading-snug!" },
	};`;
	const { keys } = analyze(source, path.join(sourceRoot, "example.tsx"));
	assert.deepEqual([...keys.keys()], ["Server settings"]);
});

test("translate project counts and bulk action results in their own components", () => {
	const card = analyze(
		'const summary = [n === 0 ? "No services" : `${n} ${n === 1 ? "service" : "services"}`, e > 1 && `${e} environments`].filter(Boolean).join(" · ");',
		path.join(sourceRoot, "components/dashboard/projects/project-card.tsx"),
	);
	assert.deepEqual(
		[...card.keys.keys()],
		["No services", "{{0}} service{{1}}", "{{0}} environment{{1}}"],
	);
	const bulk = analyze(
		'const actions = { start: { done: "started" } }; const countServices = (n: number) => `${n} ${n === 1 ? "service" : "services"}`; toast.success(`${countServices(n)} ${done}`);',
		path.join(sourceRoot, "components/dashboard/project/bulk-actions.tsx"),
	);
	assert.ok(bulk.keys.has("started"));
	assert.ok(bulk.keys.has("{{0}} service{{1}}"));
	assert.match(bulk.apply() ?? "", /__tg\(__v\)/);
});

test("preserve user content even when it matches a catalog key", () => {
	for (const [file, expression] of [
		["dashboard/projects/project-card", "project.description"],
		["dashboard/projects/projects-table", "project.description"],
		["dashboard/projects/recent-deployments", "deployment.title"],
		["dashboard/project/application-panel", "data?.description"],
		["dashboard/project/service-panel", "description"],
		["dashboard/application/deployments/show-deployment", "title"],
		["dashboard/application/deployments/show-deployment", "subtitle"],
		["dashboard/settings/certificates/show-certificates", "cert.label"],
		["shared/user-picker", "option.label"],
		["other", "record.label"],
	] as const) {
		const code = `export const Example = () => <span title={${expression}}>{${expression}}</span>`;
		assert.equal(
			transformWithI18n(
				code,
				path.join(sourceRoot, "components", `${file}.tsx`),
			),
			null,
			file,
		);
	}
});

test("translate only deployment fallbacks", () => {
	const dir = path.join(
		sourceRoot,
		"components/dashboard/application/deployments",
	);
	const list = transformWithI18n(
		'export const Row = () => { const title = deployment.title?.trim() || "Deployment"; return <span>{title}</span>; }',
		path.join(dir, "show-deployments.tsx"),
	);
	assert.ok(list?.includes('deployment.title?.trim() || __t("Deployment")'));
	assert.ok(list?.includes("<span>{title}</span>"));
	const modal = transformWithI18n(
		"export const Modal = () => <Panel title={title ?? TITLES[type]} />",
		path.join(dir, "show-deployments-modal.tsx"),
	);
	assert.match(modal ?? "", /title \?\? .*__t\(__v\).*\(TITLES\[type\]\)/);
});

test("catalog lookup ignores inherited object properties", async () => {
	const { translate } = await import("../../src/i18n/index.tsx");
	for (const locale of ["en", "zh-CN"] as const) {
		for (const key of ["constructor", "toString", "__proto__"]) {
			assert.equal(translate(locale, key), key);
		}
	}
	assert.equal(translate("zh-CN", "Build"), "构建");
});

const dashboardOutput = (name: string) => {
	const file = path.join(sourceRoot, "components/dashboard", name);
	const code = readFileSync(file, "utf8");
	return transformWithI18n(code, file) ?? code;
};

test("watch path buttons use their own input regardless of the translated placeholder", () => {
	for (const kind of ["application", "compose"]) {
		for (const provider of ["git", "github", "gitlab", "bitbucket", "gitea"]) {
			const suffix = kind === "compose" ? "-compose" : "";
			const file = `${kind}/general/generic/save-${provider}-provider${suffix}.tsx`;
			const out = dashboardOutput(file);
			assert.match(out, /placeholder=\{__t\("Enter a path to watch/, file);
			assert.ok(
				out.includes(
					'event.currentTarget.parentElement?.querySelector("input")',
				),
				file,
			);
			assert.doesNotMatch(out, /input\[placeholder/, file);
		}
	}
});

test("service tools keep their icon and group keys while exposing localized labels", () => {
	for (const [file, label] of [
		["project/service-actions.tsx", "Open terminal"],
		["project/service-panel.tsx", "Copy link"],
		["shared/transfer-service.tsx", "Transfer to another server"],
	] as const) {
		const out = dashboardOutput(file);
		assert.ok(out.includes(`data-service-tool="${label}"`), file);
		assert.ok(out.includes(`aria-label={__t("${label}")}`), file);
	}
	const menu = dashboardOutput("project/service-actions.tsx");
	assert.ok(menu.includes("b.dataset.serviceTool === TRANSFER_LABEL"));
	assert.ok(menu.includes('TOOL_ICONS[button.dataset.serviceTool ?? ""]'));
	assert.ok(menu.includes("{button.ariaLabel}"));
});
