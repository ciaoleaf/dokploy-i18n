// From apps/dokploy: pnpm exec tsx --test scripts/verify-ext.ts && pnpm run typecheck

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "@babel/parser";
import { traverseFast } from "@babel/types";
import {
	extractArgValue,
	mergeKeyValueLines,
} from "@dokploy/server/ext/deploy/environment";
import {
	formatExtDeployDescription,
	getBranchFieldPatch,
	getComposeDefaultBranch,
	resolvePreset,
	validateOverrides,
} from "@dokploy/server/ext/deploy/overrides";
import { apiExtDeployTrigger } from "@dokploy/server/ext/deploy/types";
import { apiExtTemplateApply } from "@dokploy/server/ext/template/types";
import { parse as parseYaml } from "yaml";
import catalog from "../src/ext/i18n/locales/zh-CN.json";
import { resolvePreferredEnvironmentId } from "../src/ext/project/last-environment";
import { orderExtSettings } from "../src/ext/project/order-settings";
import { renderExtTemplate } from "../src/ext/template/render";
import { appRoot, sourcePath } from "./i18n/source";
import { transformWithI18n } from "./i18n/vite-plugin";

test("extension entry points remain connected after upstream merges", () => {
	const dashboard = "src/components/dashboard/";
	const entries: [string, string, number?][] = [
		["migration.ts", "runExtMigrations("],
		["server/api/root.ts", "...extRouters"],
		["server/queues/deployments-queue.ts", "job.data.extOverrides"],
		[
			"../../packages/server/src/services/compose.ts",
			"prepareExtComposeDeploy(",
			2,
		],
		[
			`${dashboard}application/patches/show-patches.tsx`,
			"<ExtPatchTemplateDialog",
		],
		[`${dashboard}compose/general/show.tsx`, "<ExtComposeDeployPresetSettings"],
		[
			`${dashboard}project/use-node-actions.tsx`,
			"renderExtCanvasDeployDialog(",
		],
		[`${dashboard}project/canvas.tsx`, "useNodeActions("],
		[`${dashboard}project/services-grid.tsx`, "useNodeActions("],
		[`${dashboard}project/project-page.tsx`, "useExtProjectEnvironmentId("],
		[`${dashboard}project/service-panel.tsx`, "orderExtSettings("],
		[`${dashboard}project/service-actions.tsx`, "<ExtDeployServiceDialog"],
		[
			"src/routes/_app/project/$projectId.tsx",
			"resolvePreferredEnvironmentId(",
		],
	];
	for (const [file, hook, count = 1] of entries) {
		const code = readFileSync(path.resolve(appRoot, file), "utf8");
		assert.equal(code.split(hook).length - 1, count, `${file} ${hook}`);
	}
});

test("extension translations are isolated, complete and preserve placeholders", () => {
	const root = path.join(appRoot, "src/ext");
	assert.equal(
		transformWithI18n(
			"export const Example = () => <span>Created</span>",
			path.join(root, "deploy/deploy-service-dialog.tsx"),
		),
		null,
	);
	const keys = new Set<string>();
	const placeholders = (s: string) => s.match(/{{[^{}]+}}/g)?.sort() ?? [];
	for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
		if (!/\.tsx?$/.test(file)) continue;
		const full = path.join(root, file);
		assert.equal(sourcePath(full), "", file);
		const ast = parse(readFileSync(full, "utf8"), {
			sourceType: "module",
			plugins: ["typescript", "jsx"],
		});
		traverseFast(ast, (node) => {
			if (
				node.type !== "CallExpression" ||
				node.callee.type !== "Identifier" ||
				node.callee.name !== "t"
			)
				return;
			const key = node.arguments[0];
			assert.ok(
				key?.type === "StringLiteral",
				`${file} needs a static translation key`,
			);
			keys.add(key.value);
			const value = (catalog as Record<string, string>)[key.value];
			assert.ok(value?.trim(), `${file}: ${key.value}`);
			assert.deepEqual(
				placeholders(value!),
				placeholders(key.value),
				key.value,
			);
		});
	}
	assert.deepEqual(
		Object.keys(catalog).filter((k) => !keys.has(k)),
		[],
	);
});

test("deployment parameters respect enabled state and active key", () => {
	const config = { enabled: true, supportsBranch: false, argKey: "MODE" };
	const input = { argOverrides: { MODE: " custom " } };
	assert.throws(() => validateOverrides(input, { ...config, enabled: false }));
	assert.throws(() => validateOverrides(input, { ...config, argKey: "NEW" }));
	assert.throws(() => validateOverrides({ branch: "main" }, config));
	assert.equal(validateOverrides(input, config)?.argOverrides?.MODE, "custom");
	assert.equal(
		validateOverrides(
			{ branch: "main" },
			{ ...config, enabled: false, supportsBranch: true },
		)?.branch,
		"main",
	);
});
test("explicit values including clear take priority over environment and presets", () => {
	for (const MODE of ["", "custom"]) {
		const input = { argOverrides: { MODE } };
		assert.deepEqual(resolvePreset(input, "MODE", "env", "preset"), input);
	}
	assert.equal(resolvePreset(undefined, "MODE", "env", "preset"), undefined);
	assert.equal(
		resolvePreset(undefined, "MODE", "", "preset")?.argOverrides?.MODE,
		"preset",
	);
});
test("deployment and commit descriptions mask values", () => {
	const input = { branch: "main", argOverrides: { MODE: "private" } };
	assert.equal(
		formatExtDeployDescription("manual", input),
		"Branch: main | MODE=**** | manual",
	);
	assert.equal(
		formatExtDeployDescription("Tag: v1\nCommit: abc", input),
		"Branch: main | MODE=**** | Tag: v1\nCommit: abc",
	);
});
test("branch overrides match provider fields", () => {
	for (const sourceType of [
		"github",
		"gitlab",
		"bitbucket",
		"gitea",
		"azure-devops",
		"git",
	]) {
		const fields = getBranchFieldPatch(sourceType, "feature");
		assert.equal(getComposeDefaultBranch({ sourceType, ...fields }), "feature");
	}
	assert.deepEqual(getBranchFieldPatch("raw", "feature"), {});
});
test("branch validation accepts Unicode branch names and rejects shell metacharacters", () => {
	for (const branch of [
		"feature/中文分支-1.0",
		"feat/cafe\u0301",
		"feature/हिन्दी",
	]) {
		assert.equal(
			apiExtDeployTrigger.parse({ composeId: "c1", branch }).branch,
			branch,
		);
	}
	assert.throws(() =>
		apiExtDeployTrigger.parse({ composeId: "c1", branch: "main; rm -rf /" }),
	);
	assert.throws(() =>
		apiExtDeployTrigger.parse({ composeId: "c1", branch: "feat/$(whoami)" }),
	);
});
test("template rendering preserves unknown placeholders and Compose syntax", () => {
	assert.equal(
		renderExtTemplate("{{NAME}} {{unknown}} {{constructor}} ${TAG}", {
			NAME: " app ",
		}),
		"app {{unknown}} {{constructor}} ${TAG}",
	);
});
test("patch overwrite requires a complete version when specified", () => {
	const input = {
		entityId: "app",
		entityType: "application",
		templateId: "t",
		filePath: "./Dockerfile",
		content: "test",
	};
	assert.equal(apiExtTemplateApply.parse(input).filePath, "Dockerfile");
	assert.throws(() =>
		apiExtTemplateApply.parse({ ...input, expectedPatch: { patchId: "p" } }),
	);
	assert.throws(() =>
		apiExtTemplateApply.parse({ ...input, filePath: "../app" }),
	);
});
test("project prefers URL, then remembered environment, then default even when storage throws", () => {
	const envs = [
		{ environmentId: "a" },
		{ environmentId: "b", isDefault: true },
	];
	const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
	try {
		let saved = "a";
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				get localStorage() {
					if (!saved) throw new Error("blocked");
					return { getItem: () => saved };
				},
			},
		});
		assert.equal(resolvePreferredEnvironmentId("p", envs, "b"), "b");
		assert.equal(resolvePreferredEnvironmentId("p", envs, "missing"), "a");
		assert.equal(resolvePreferredEnvironmentId("p", envs), "a");
		saved = "deleted";
		assert.equal(resolvePreferredEnvironmentId("p", envs), "b");
		saved = "";
		assert.equal(resolvePreferredEnvironmentId("p", envs), "b");
	} finally {
		if (previous) Object.defineProperty(globalThis, "window", previous);
		else Reflect.deleteProperty(globalThis, "window");
	}
});

test("patches follow the source only when both sections are visible", () => {
	const sections = ["general", "domains", "patches"].map((id) => ({ id }));
	assert.deepEqual(
		orderExtSettings(sections).map((section) => section.id),
		["general", "patches", "domains"],
	);
	assert.deepEqual(orderExtSettings(sections.slice(1)), sections.slice(1));
	assert.deepEqual(
		orderExtSettings(sections.slice(0, 2)),
		sections.slice(0, 2),
	);
});

test("overrides respect dotenv syntax and preserve unrelated lines", () => {
	const env =
		"export KEY=prod # note\r\nOTHER='first\r\nKEY=inside\r\nlast'\r\nKEY=second";
	assert.equal(extractArgValue("export KEY=prod # note", "KEY"), "prod");
	assert.equal(extractArgValue(env, "KEY"), "second");
	const cleared = mergeKeyValueLines(env, { KEY: "" });
	assert.equal(extractArgValue(cleared, "KEY"), null);
	assert.equal(extractArgValue(cleared, "OTHER"), "first\nKEY=inside\nlast");
	assert.ok(cleared?.includes("# note\r\n"));
	for (const value of ["build#1", "prod", "build #2", "it's #3", '"quoted"']) {
		const updated = mergeKeyValueLines(env, { KEY: value });
		assert.equal(extractArgValue(updated, "KEY"), value);
		assert.equal(extractArgValue(updated, "OTHER"), "first\nKEY=inside\nlast");
	}
});

test("YAML removes only empty sections and preserves multiline values", () => {
	const render = (text: string) =>
		renderExtTemplate(
			text,
			{ PORT: "", TEXT: "aaa\nbbb" },
			{ filePath: "compose.yml" },
		);
	assert.equal(
		render("ports:\n  {{#PORT}}\n  - {{PORT}}\n  {{/PORT}}\nimage: demo"),
		"image: demo",
	);
	assert.deepEqual(
		parseYaml(
			render("ports:\n  - {{PORT}}\n\n  # static\n  - 8080:80\nimage: demo"),
		),
		{ ports: ["8080:80"], image: "demo" },
	);
	assert.deepEqual(parseYaml(render("environment:\n  OPTIONS: {{TEXT}}")), {
		environment: { OPTIONS: "aaa\nbbb" },
	});
});
