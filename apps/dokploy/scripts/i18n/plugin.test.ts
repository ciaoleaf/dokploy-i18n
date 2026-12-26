import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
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
