/**
 * Finds user-visible English strings in a source file and describes how to wrap
 * them in t(). Shared by the Vite plugin (which applies the edits at build time,
 * leaving the sources identical to upstream) and by `i18n:extract` (which lists
 * the keys that still need a translation).
 *
 * The English text is the translation key. Only patterns that are safe to
 * rewrite mechanically are handled.
 */
import { parse } from "@babel/parser";
import type * as B from "@babel/types";

interface Patch {
	start: number;
	end: number;
	text: string;
	order: number;
}

/** Minimal zero-dependency source patcher supporting overwrite and appendLeft. */
class SourcePatcher {
	private patches: Patch[] = [];
	private seq = 0;

	constructor(private readonly source: string) {}

	overwrite(start: number, end: number, text: string) {
		this.patches.push({ start, end, text, order: this.seq++ });
	}

	appendLeft(index: number, text: string) {
		this.patches.push({ start: index, end: index, text, order: this.seq++ });
	}

	toString(): string {
		const sorted = [...this.patches].sort(
			(a, b) => a.start - b.start || a.end - b.end || a.order - b.order,
		);
		let out = "";
		let cursor = 0;
		for (const p of sorted) {
			if (p.start < cursor) continue;
			out += this.source.slice(cursor, p.start) + p.text;
			cursor = p.end;
		}
		return out + this.source.slice(cursor);
	}
}

export interface Analysis {
	/** Translation keys found in the file, mapped to their first line. */
	keys: Map<string, number>;
	/** Builds the transformed source, or null when there is nothing to change. */
	apply: () => string | null;
}

/** Alias used for the injected hook result so it never clashes with a local `t`. */
export const T_ALIAS = "__t";
/** Alias used outside React components (column defs, toast helpers). */
export const T_GLOBAL_ALIAS = "__tg";

const TRANSLATABLE_ATTRS = new Set([
	"placeholder",
	"title",
	"label",
	"aria-label",
	"alt",
	"heading",
	"description",
	"emptyMessage",
	"hint",
	"dropMessage",
	"kicker",
	"noun",
	"plural",
	"empty",
]);
const ALLOW_LOWERCASE_ATTRS = new Set(["noun", "plural"]);
const DYNAMIC_PROP_NAMES = new Set([
	"label",
	"title",
	"description",
	"group",
	"heading",
	"subtitle",
	"header",
	"caption",
	"emptyMessage",
	"hint",
	"kicker",
	"desc",
	"info",
	"body",
	"empty",
	"one",
	"other",
]);
const EXTRACT_OBJECT_KEYS = new Set([
	"message",
	"label",
	"title",
	"description",
	"group",
	"heading",
	"subtitle",
	"header",
	"placeholder",
	"tooltip",
	"emptyMessage",
	"hint",
	"kicker",
	"desc",
	"info",
	"body",
	"successMessage",
	"one",
	"other",
]);
const LABEL_COLLECTION_NAME =
	/(^ACCESS_DESCRIPTIONS|LABELS?|TITLES?|GROUPS?|SECTIONS?|TABS?|STEPS?|STATUS(ES)?|NAV)$/i;
const TOAST_METHODS = new Set([
	"success",
	"error",
	"info",
	"warning",
	"message",
	"loading",
]);
const SKIP_TEXT_PARENTS = new Set([
	"code",
	"pre",
	"kbd",
	"samp",
	"var",
	"style",
	"script",
	"textarea",
]);
const SKIP_KEYS = new Set([
	"loc",
	"start",
	"end",
	"extra",
	"leadingComments",
	"trailingComments",
	"innerComments",
	"range",
]);

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const hasWords = (value: string) => /[A-Za-z]{2,}/.test(value);
/** Prose, as opposed to identifiers or enum-like values: contains a space or starts uppercase. */
const isProse = (value: string) =>
	hasWords(value) && (/\s/.test(value) || /^[A-Z]/.test(value));

type FunctionNode =
	| B.FunctionDeclaration
	| B.FunctionExpression
	| B.ArrowFunctionExpression;

const isFunction = (node: B.Node): node is FunctionNode =>
	node.type === "FunctionDeclaration" ||
	node.type === "FunctionExpression" ||
	node.type === "ArrowFunctionExpression";

const WRAPPERS = new Set(["forwardRef", "memo"]);

const calleeName = (callee: B.Node): string | undefined => {
	if (callee.type === "Identifier") return callee.name;
	if (
		callee.type === "MemberExpression" &&
		callee.property.type === "Identifier"
	)
		return callee.property.name;
	return undefined;
};

/** A function that may call hooks: a component, a custom hook, or an inline `*Component` route option. */
const canUseHooks = (fn: FunctionNode, ancestors: B.Node[]): boolean => {
	let name: string | undefined;
	let isComponentOption = false;
	if (fn.type !== "ArrowFunctionExpression" && fn.id) name = fn.id.name;

	let i = ancestors.length - 1;
	let parent = ancestors[i];
	// forwardRef(() => ...) and memo(() => ...) wrap the real component.
	while (
		!name &&
		parent?.type === "CallExpression" &&
		WRAPPERS.has(calleeName(parent.callee) ?? "")
	) {
		i -= 1;
		parent = ancestors[i];
	}
	if (!name && parent) {
		if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier")
			name = parent.id.name;
		else if (
			parent.type === "ObjectProperty" &&
			parent.key.type === "Identifier"
		) {
			name = parent.key.name;
			isComponentOption = /component$/i.test(name);
		} else if (parent.type === "ExportDefaultDeclaration") name = "Default";
	}
	if (!name) return false;
	return isComponentOption || /^[A-Z]/.test(name) || /^use[A-Z]/.test(name);
};

interface Candidate {
	start: number;
	end: number;
	text: string;
	fn: FunctionNode | null;
}

export function analyze(source: string, file: string): Analysis {
	let code = source;
	const path = file.replaceAll("\\", "/");
	// Keep sentences with quantities intact so locales can reorder the count.
	if (path.endsWith("/settings/notifications/project-scope.tsx")) {
		code = code.replace(
			/\{unavailable\.length\} selected\{" "\}\s*\{unavailable\.length === 1 \? "project was" : "projects were"\} deleted\s+or you can't access \{unavailable\.length === 1 \? "it" : "them"\}\./,
			"{unavailable.length === 1 ? `${unavailable.length} selected project was deleted or you can't access it.` : `${unavailable.length} selected projects were deleted or you can't access them.`}",
		);
	}
	if (path.includes("/dashboard/services/")) {
		code = code
			.replace(
				"Show more ({shown.length - limit} left)",
				"{`Show more (${shown.length - limit} left)`}",
			)
			.replace("Show all ({sorted.length})", "{`Show all (${sorted.length})`}");
	}

	const nothing: Analysis = {
		keys: new Map(),
		apply: () => null,
	};

	let ast: B.File;
	try {
		ast = parse(code, {
			sourceType: "module",
			plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
		}) as unknown as B.File;
	} catch {
		return nothing;
	}

	const keys = new Map<string, number>();
	const candidates: Candidate[] = [];
	const stack: B.Node[] = [];

	const findHookOwner = (): FunctionNode | undefined => {
		for (let i = stack.length - 1; i >= 0; i--) {
			const node = stack[i];
			if (node && isFunction(node) && canUseHooks(node, stack.slice(0, i)))
				return node;
		}
		return undefined;
	};

	const record = (
		node: B.Node,
		key: string,
		start: number,
		end: number,
		build: (tName: string) => string,
	) => {
		const line = node.loc?.start.line ?? 0;
		const fn = findHookOwner() ?? null;
		const tName = fn ? T_ALIAS : T_GLOBAL_ALIAS;
		if (!keys.has(key)) keys.set(key, line);
		candidates.push({ start, end, text: build(tName), fn });
	};

	const call = (key: string, tName = T_ALIAS) =>
		`${tName}(${JSON.stringify(key)})`;
	const dynCall = (src: string, tName = T_ALIAS) =>
		`((__v) => (typeof __v === "string" ? ${tName}(__v) : __v))(${src})`;

	const handleTemplateLiteral = (tpl: B.TemplateLiteral) => {
		if (tpl.start == null || tpl.end == null) return;
		if (tpl.expressions.length === 0) {
			const cooked = tpl.quasis[0]?.value.cooked;
			if (!cooked) return;
			const key = normalize(cooked);
			if (isProse(key))
				record(tpl, key, tpl.start, tpl.end, (tName) => call(key, tName));
			return;
		}
		const staticText = tpl.quasis.map((q) => q.value.cooked ?? "").join(" ");
		if (!hasWords(staticText)) return;
		const key = normalize(
			tpl.quasis
				.map(
					(q, i) =>
						(q.value.cooked ?? "") +
						(i < tpl.expressions.length ? `{{${i}}}` : ""),
				)
				.join(""),
		);
		if (/^(https?:|mailto:|\/|#|\$|@)/.test(key)) return;
		const line = tpl.loc?.start.line ?? 0;
		record(tpl, key, tpl.start, tpl.end, (tName) => {
			const exprs = tpl.expressions.map((expr) => {
				if (
					expr.type === "ConditionalExpression" &&
					expr.consequent.type === "StringLiteral" &&
					expr.alternate.type === "StringLiteral" &&
					expr.test.start != null &&
					expr.test.end != null
				) {
					const a = normalize(expr.consequent.value);
					const b = normalize(expr.alternate.value);
					const testSrc = code.slice(expr.test.start, expr.test.end);
					const aSrc = hasWords(a)
						? (() => {
								if (!keys.has(a)) keys.set(a, line);
								return call(a, tName);
							})()
						: JSON.stringify(expr.consequent.value);
					const bSrc = hasWords(b)
						? (() => {
								if (!keys.has(b)) keys.set(b, line);
								return call(b, tName);
							})()
						: JSON.stringify(expr.alternate.value);
					return `(${testSrc} ? ${aSrc} : ${bSrc})`;
				}
				if (
					path.endsWith("/routes/mcp-consent.tsx") &&
					expr.type === "LogicalExpression" &&
					expr.operator === "||" &&
					expr.right.type === "StringLiteral" &&
					expr.right.value === "an app" &&
					expr.left.start != null &&
					expr.left.end != null
				) {
					keys.set(expr.right.value, line);
					return `${code.slice(expr.left.start, expr.left.end)} || ${call(expr.right.value, tName)}`;
				}
				if (
					path.endsWith("/services/sort-header.tsx") &&
					expr.start != null &&
					expr.end != null &&
					code.slice(expr.start, expr.end) === "label.toLowerCase()"
				) {
					return `${tName}(label).toLowerCase()`;
				}
				if (isDynamicUiExpr(expr) && expr.start != null && expr.end != null) {
					return dynCall(code.slice(expr.start, expr.end), tName);
				}
				return expr.start != null && expr.end != null
					? code.slice(expr.start, expr.end)
					: '""';
			});
			const args = exprs.map((e, i) => `"${i}": ${e}`).join(", ");
			return `${tName}(${JSON.stringify(key)}, { ${args} })`;
		});
	};

	const isDynamicUiExpr = (expr: B.Node): boolean => {
		if (expr.type === "Identifier") return DYNAMIC_PROP_NAMES.has(expr.name);
		if (
			expr.type === "MemberExpression" ||
			expr.type === "OptionalMemberExpression"
		) {
			if (!expr.computed && expr.property.type === "Identifier") {
				return DYNAMIC_PROP_NAMES.has(expr.property.name);
			}
			if (
				expr.computed &&
				expr.object.type === "Identifier" &&
				LABEL_COLLECTION_NAME.test(expr.object.name)
			) {
				return true;
			}
		}
		return false;
	};

	const wrapDynamicExpr = (expr: B.Node) => {
		if (expr.start == null || expr.end == null) return;
		const fn = findHookOwner();
		if (!fn) return;
		const raw = code.slice(expr.start, expr.end);
		candidates.push({
			start: expr.start,
			end: expr.end,
			text: dynCall(raw),
			fn,
		});
	};

	const handleStringLiteral = (
		literal: B.StringLiteral,
		allowLowercase = false,
	) => {
		const key = normalize(literal.value);
		if (/\{\{|\$\{/.test(key)) return;
		const ok = allowLowercase
			? (hasWords(key) && !/^[a-z0-9_./:#@%$-]+$/.test(key)) ||
				/^[a-z]{3,}$/.test(key)
			: isProse(key);
		if (!ok || literal.start == null || literal.end == null) return;
		record(literal, key, literal.start, literal.end, (tName) =>
			call(key, tName),
		);
	};

	/** String or template literals that can be displayed as-is: `"a"`, `` `a ${b}` ``, `c ? "a" : "b"`, `x || "a"`. */
	const collectBranches = (
		expr: B.Node,
	): (B.StringLiteral | B.TemplateLiteral)[] => {
		switch (expr.type) {
			case "StringLiteral":
			case "TemplateLiteral":
				return [expr];
			case "ConditionalExpression":
				return [
					...collectBranches(expr.consequent),
					...collectBranches(expr.alternate),
				];
			case "LogicalExpression":
				return [
					...(expr.operator === "&&" ? [] : collectBranches(expr.left)),
					...collectBranches(expr.right),
				];
			case "ParenthesizedExpression":
				return collectBranches(expr.expression);
			default:
				return [];
		}
	};

	const handleBranch = (
		node: B.StringLiteral | B.TemplateLiteral,
		allowLowercase = false,
	) => {
		if (node.type === "StringLiteral")
			handleStringLiteral(node, allowLowercase);
		else handleTemplateLiteral(node);
	};

	const jsxName = (name: B.Node): string | undefined =>
		name.type === "JSXIdentifier" ? name.name : undefined;

	const handleText = (node: B.JSXText) => {
		if (!hasWords(node.value) || node.start == null || node.end == null) return;
		for (let i = stack.length - 1; i >= 0; i--) {
			const ancestor = stack[i];
			if (ancestor?.type === "JSXElement") {
				const name = jsxName(ancestor.openingElement.name);
				if (name && SKIP_TEXT_PARENTS.has(name)) return;
				break;
			}
		}
		const key = normalize(node.value);
		// JSX trims whitespace that touches a line break but keeps same-line spaces.
		const space = (s: string) => (s && !s.includes("\n") ? '{" "}' : "");
		const lead = space(/^\s*/.exec(node.value)?.[0] ?? "");
		const trail = space(/\s*$/.exec(node.value)?.[0] ?? "");
		record(
			node,
			key,
			node.start,
			node.end,
			(tName) => `${lead}{${call(key, tName)}}${trail}`,
		);
	};

	const handleAttribute = (node: B.JSXAttribute) => {
		if (node.name.type !== "JSXIdentifier") return;
		if (
			path.includes("/dashboard/services/") &&
			node.name.name === "columns" &&
			node.value?.type === "JSXExpressionContainer" &&
			node.value.expression.type === "ArrayExpression"
		) {
			for (const column of node.value.expression.elements)
				if (column?.type === "StringLiteral") handleBranch(column);
			return;
		}
		if (!TRANSLATABLE_ATTRS.has(node.name.name) || !node.value) return;
		if (node.value.type === "StringLiteral") {
			const key = normalize(node.value.value);
			const ok = ALLOW_LOWERCASE_ATTRS.has(node.name.name)
				? hasWords(key)
				: isProse(key);
			if (!ok || node.value.start == null || node.value.end == null) return;
			record(
				node,
				key,
				node.value.start,
				node.value.end,
				(tName) => `{${call(key, tName)}}`,
			);
		} else if (
			node.value.type === "JSXExpressionContainer" &&
			node.value.expression.type !== "JSXEmptyExpression"
		) {
			const expr = node.value.expression;
			const literals = collectBranches(expr);
			if (literals.length > 0) {
				const allowLower = ALLOW_LOWERCASE_ATTRS.has(node.name.name);
				for (const literal of literals) handleBranch(literal, allowLower);
			} else if (isDynamicUiExpr(expr)) {
				wrapDynamicExpr(expr);
			}
		}
	};

	const handleChildContainer = (node: B.JSXExpressionContainer) => {
		const parent = stack[stack.length - 1];
		if (parent?.type !== "JSXElement" && parent?.type !== "JSXFragment") return;
		if (node.expression.type === "JSXEmptyExpression") return;
		const expr = node.expression;
		const literals = collectBranches(expr);
		if (literals.length > 0) {
			for (const literal of literals) handleBranch(literal, true);
		}
		if (isDynamicUiExpr(expr)) {
			wrapDynamicExpr(expr);
		} else if (
			expr.type === "LogicalExpression" &&
			(expr.operator === "??" || expr.operator === "||") &&
			isDynamicUiExpr(expr.left)
		) {
			wrapDynamicExpr(expr.left);
		}
	};

	const handleCall = (node: B.CallExpression) => {
		const { callee } = node;
		// Audit summaries combine translated labels with unmodified client names.
		if (
			path.includes("/proprietary/audit-logs/") &&
			callee.type === "Identifier" &&
			["describeEvent", "describeAccess"].includes(callee.name) &&
			node.arguments.length === 1 &&
			node.end != null
		) {
			const fn = findHookOwner();
			if (fn)
				candidates.push({
					start: node.end - 1,
					end: node.end - 1,
					text: `, ${T_ALIAS}`,
					fn,
				});
			return;
		}
		// Calls that already use t() only contribute their keys.
		if (
			callee.type === "Identifier" &&
			(callee.name === "t" || callee.name === T_ALIAS)
		) {
			const first = node.arguments[0];
			if (first?.type === "StringLiteral" && !keys.has(first.value))
				keys.set(first.value, node.loc?.start.line ?? 0);
			return;
		}
		if (
			callee.type === "Identifier" &&
			callee.name === "setError" &&
			node.arguments.length === 1
		) {
			const first = node.arguments[0];
			if (first) {
				for (const literal of collectBranches(first)) handleBranch(literal);
			}
			return;
		}
		if (
			callee.type !== "MemberExpression" ||
			callee.object.type !== "Identifier" ||
			callee.object.name !== "toast" ||
			callee.property.type !== "Identifier" ||
			!TOAST_METHODS.has(callee.property.name)
		)
			return;

		const first = node.arguments[0];
		if (first) {
			for (const literal of collectBranches(first)) handleBranch(literal);
		}
		const options = node.arguments[1];
		if (options?.type === "ObjectExpression") {
			for (const prop of options.properties) {
				if (
					prop.type === "ObjectProperty" &&
					prop.key.type === "Identifier" &&
					prop.key.name === "description"
				)
					for (const literal of collectBranches(prop.value))
						handleBranch(literal);
			}
		}
	};

	const walk = (node: B.Node) => {
		switch (node.type) {
			case "JSXText":
				handleText(node);
				break;
			case "JSXAttribute":
				handleAttribute(node);
				break;
			case "JSXExpressionContainer":
				handleChildContainer(node);
				break;
			case "CallExpression":
				handleCall(node);
				break;
			case "AssignmentPattern":
				// Component default prop values like `empty = "No deployments yet."` are translated at render time.
				if (
					node.left.type === "Identifier" &&
					DYNAMIC_PROP_NAMES.has(node.left.name) &&
					node.right.type === "StringLiteral"
				) {
					const key = normalize(node.right.value);
					if (isProse(key) && !keys.has(key))
						keys.set(key, node.right.loc?.start.line ?? 0);
				}
				break;
			case "ObjectProperty":
				// Metadata & Zod validation messages are translated at render time, so only collect their keys.
				if (
					node.key.type === "Identifier" &&
					EXTRACT_OBJECT_KEYS.has(node.key.name) &&
					node.value.type === "StringLiteral"
				) {
					const key = normalize(node.value.value);
					const ok =
						node.key.name === "one" || node.key.name === "other"
							? hasWords(key)
							: isProse(key);
					if (ok && !keys.has(key)) keys.set(key, node.loc?.start.line ?? 0);
				}
				break;
			case "VariableDeclarator":
				if (
					path.endsWith("/settings/sections/profile-section.tsx") &&
					node.init?.type === "LogicalExpression" &&
					node.init.right.type === "StringLiteral" &&
					node.init.right.value === "Unnamed app"
				)
					handleBranch(node.init.right);
				// Collect string values from label lookup maps / group arrays (e.g. SECTION_LABELS, SETTINGS_GROUPS).
				if (
					node.id.type === "Identifier" &&
					LABEL_COLLECTION_NAME.test(node.id.name) &&
					node.init
				) {
					const init =
						node.init.type === "TSAsExpression" ||
						node.init.type === "TSSatisfiesExpression"
							? node.init.expression
							: node.init;
					const collectFrom = (expr: B.Node) => {
						if (expr.type === "ObjectExpression") {
							for (const prop of expr.properties) {
								if (
									prop.type === "ObjectProperty" &&
									prop.value.type === "StringLiteral"
								) {
									const key = normalize(prop.value.value);
									if (isProse(key) && !keys.has(key))
										keys.set(key, prop.value.loc?.start.line ?? 0);
								}
							}
						} else if (expr.type === "ArrayExpression") {
							for (const el of expr.elements) {
								if (el?.type === "StringLiteral") {
									const key = normalize(el.value);
									if (isProse(key) && !keys.has(key))
										keys.set(key, el.loc?.start.line ?? 0);
								}
							}
						}
					};
					collectFrom(init);
				}
				break;
		}
		stack.push(node);
		for (const key of Object.keys(node)) {
			if (SKIP_KEYS.has(key)) continue;
			const value = (node as unknown as Record<string, unknown>)[key];
			if (Array.isArray(value)) {
				for (const child of value)
					if (child && typeof child.type === "string") walk(child);
			} else if (
				value &&
				typeof (value as { type?: unknown }).type === "string"
			) {
				walk(value as B.Node);
			}
		}
		stack.pop();
	};
	walk(ast.program);

	const apply = (): string | null => {
		if (candidates.length === 0) return null;
		const m = new SourcePatcher(code);
		for (const c of candidates) m.overwrite(c.start, c.end, c.text);

		const scope = path.includes("/proprietary/audit-logs/") ? '"audit"' : "";
		const hook = `const { t: ${T_ALIAS} } = useTranslation(${scope});`;
		const fns = new Set(
			candidates.map((c) => c.fn).filter((f): f is FunctionNode => f !== null),
		);
		const usesGlobal = candidates.some((c) => c.fn === null);
		for (const fn of fns) {
			const body = fn.body;
			if (body.type === "BlockStatement") {
				m.appendLeft((body.start ?? 0) + 1, ` ${hook}`);
				continue;
			}
			// Expression body: `() => (<div/>)` becomes `() => { hook; return (<div/>); }`.
			const parenthesized = body.extra?.parenthesized === true;
			const start = parenthesized
				? (body.extra?.parenStart as number)
				: (body.start ?? 0);
			let end = body.end ?? 0;
			if (parenthesized) {
				let i = end;
				while (/\s/.test(code[i] ?? "")) i++;
				if (code[i] === ")") end = i + 1;
			}
			m.appendLeft(start, `{ ${hook} return `);
			m.appendLeft(end, "; }");
		}

		const program = ast.program;
		const imports = program.body.filter((n) => n.type === "ImportDeclaration");
		const position = imports.at(-1)?.end ?? program.directives.at(-1)?.end ?? 0;
		const hasImport = program.body.some(
			(n) =>
				n.type === "ImportDeclaration" &&
				n.source.value === "~/i18n" &&
				n.specifiers.some(
					(s) =>
						s.type === "ImportSpecifier" &&
						s.local.name === "useTranslation" &&
						(s.imported.type === "Identifier"
							? s.imported.name
							: s.imported.value) === "useTranslation",
				),
		);
		if (fns.size > 0 && !hasImport) {
			m.appendLeft(position, `\nimport { useTranslation } from "~/i18n";`);
		}
		if (usesGlobal) {
			m.appendLeft(
				position,
				`\nimport { tGlobal as ${T_GLOBAL_ALIAS} } from "~/i18n";`,
			);
		}
		return m.toString();
	};

	return { keys, apply };
}
