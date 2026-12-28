import assert from "node:assert/strict";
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
		"ext/deploy/deploy-service-dialog.tsx",
		"routeTree.gen.ts",
		"../node_modules/demo/src/view.tsx",
		"../../../packages/server/src/view.tsx",
	]) {
		assert.equal(transform(file), null);
	}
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
		const tab = { label: hasSource ? "General" : "Settings" };
		return <button>{tab.label}</button>;
	};`;
	const result = analyze(code, file);
	assert.deepEqual([...result.keys.keys()], ["General", "Settings"]);
	assert.match(result.apply() ?? "", /__t\(__v\).*\(tab\.label\)/);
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
