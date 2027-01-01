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
import { components } from "./contexts.ts";
import { joinMessages } from "./messages.ts";
import { sourcePath } from "./source.ts";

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
	"errorMessage",
	"hint",
	"dropMessage",
	"kicker",
	"noun",
	"plural",
	"empty",
]);
const ALLOW_LOWERCASE_ATTRS = new Set(["noun", "plural"]);
const DYNAMIC_PROP_NAMES = new Set([
	"group",
	"heading",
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
	/(DESCRIPTIONS|SUMMARIES|ERROR_MESSAGES|LABELS?|TITLES?|GROUPS?|SECTIONS?|TABS?|STEPS?|STATUS(ES)?|NAV|RANGES?)$/i;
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
	"ScriptOnce",
	"textarea",
]);
const SKIP_EXPR_PARENTS = new Set(["style", "script", "ScriptOnce"]);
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
	const rules = components[sourcePath(file)] ?? {};
	const code = joinMessages(source, rules.messages);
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

	// pluralize(count, "service") is also nested in confirmation messages.
	// Evaluate the count once and preserve English singular/plural wording.
	const countMessage = (expr: B.Node) => {
		if (
			expr.type !== "CallExpression" ||
			expr.callee.type !== "Identifier" ||
			expr.callee.name !== "pluralize"
		)
			return;
		const [count, noun] = expr.arguments;
		if (
			count?.start == null ||
			count.end == null ||
			noun?.type !== "StringLiteral"
		)
			return;
		const key = `{{0}} ${noun.value}{{1}}`;
		const countSource = code.slice(count.start, count.end);
		keys.set(key, expr.loc?.start.line ?? 0);
		return (t: string) =>
			`((n) => ${t}(${JSON.stringify(key)}, {"0": n, "1": n === 1 ? "" : "s"}))(${countSource})`;
	};

	const handleProjectCount = (tpl: B.TemplateLiteral) => {
		const [count, unit] = tpl.expressions;
		if (tpl.start == null || tpl.end == null || count?.type !== "Identifier")
			return;
		const environments =
			tpl.expressions.length === 1 &&
			tpl.quasis[1]?.value.cooked === " environments";
		if (
			!environments &&
			!(
				unit?.type === "ConditionalExpression" &&
				unit.consequent.type === "StringLiteral" &&
				unit.consequent.value === "service" &&
				unit.alternate.type === "StringLiteral" &&
				unit.alternate.value === "services"
			)
		)
			return;
		const key = environments ? "{{0}} environment{{1}}" : "{{0}} service{{1}}";
		const suffix = environments ? '"s"' : `${count.name} === 1 ? "" : "s"`;
		record(
			tpl,
			key,
			tpl.start,
			tpl.end,
			(t) =>
				`${t}(${JSON.stringify(key)}, {"0": ${count.name}, "1": ${suffix}})`,
		);
	};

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
		// Handles `${n} ${n === 1 ? "project" : "projects"}` count phrases.
		if (
			!hasWords(staticText) &&
			tpl.expressions.length === 2 &&
			tpl.quasis[0]?.value.cooked === "" &&
			tpl.quasis[1]?.value.cooked === " " &&
			tpl.quasis[2]?.value.cooked === "" &&
			tpl.expressions[1]?.type === "ConditionalExpression" &&
			tpl.expressions[1].consequent.type === "StringLiteral" &&
			tpl.expressions[1].alternate.type === "StringLiteral" &&
			tpl.expressions[0]?.start != null &&
			tpl.expressions[0]?.end != null &&
			tpl.expressions[1].test.start != null &&
			tpl.expressions[1].test.end != null
		) {
			const one = normalize(tpl.expressions[1].consequent.value);
			const other = normalize(tpl.expressions[1].alternate.value);
			if (hasWords(one) && hasWords(other)) {
				const line = tpl.loc?.start.line ?? 0;
				const k1 = `{{0}} ${one}`;
				const k2 = `{{0}} ${other}`;
				if (!keys.has(k1)) keys.set(k1, line);
				if (!keys.has(k2)) keys.set(k2, line);
				const nSrc = code.slice(
					tpl.expressions[0].start,
					tpl.expressions[0].end,
				);
				const testSrc = code.slice(
					tpl.expressions[1].test.start,
					tpl.expressions[1].test.end,
				);
				const fn = findHookOwner() ?? null;
				const tName = fn ? T_ALIAS : T_GLOBAL_ALIAS;
				candidates.push({
					start: tpl.start,
					end: tpl.end,
					text: `${tName}(${testSrc} ? ${JSON.stringify(k1)} : ${JSON.stringify(k2)}, { "0": ${nSrc} })`,
					fn,
				});
				return;
			}
		}
		if (
			!hasWords(staticText) &&
			!(
				rules.countToast &&
				tpl.expressions.some(
					(e) =>
						e.type === "CallExpression" &&
						(calleeName(e.callee) === "pluralize" ||
							(rules.bulkActions && calleeName(e.callee) === "countServices")),
				)
			)
		)
			return;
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
				const count = countMessage(expr);
				if (count) return count(tName);
				// A grammatical suffix must stay attached to its English noun.
				if (
					expr.type === "ConditionalExpression" &&
					expr.consequent.type === "StringLiteral" &&
					expr.consequent.value === "s are" &&
					expr.start != null &&
					expr.end != null
				)
					return code.slice(expr.start, expr.end);
				const renderCondBranch = (branch: B.Expression): string | null => {
					if (branch.type === "StringLiteral") {
						const v = normalize(branch.value);
						if (!hasWords(v)) return JSON.stringify(branch.value);
						if (!keys.has(v)) keys.set(v, line);
						return call(v, tName);
					}
					if (branch.type === "TemplateLiteral") {
						const innerStatic = branch.quasis
							.map((q) => q.value.cooked ?? "")
							.join(" ");
						if (!hasWords(innerStatic)) return null;
						const innerKey = normalize(
							branch.quasis
								.map(
									(q, i) =>
										(q.value.cooked ?? "") +
										(i < branch.expressions.length ? `{{${i}}}` : ""),
								)
								.join(""),
						);
						if (!keys.has(innerKey)) keys.set(innerKey, line);
						if (branch.expressions.length === 0) return call(innerKey, tName);
						const innerArgs = branch.expressions
							.map(
								(e, i) =>
									`"${i}": ${e.start != null && e.end != null ? code.slice(e.start, e.end) : '""'}`,
							)
							.join(", ");
						const lead =
							/^\s+/.exec(branch.quasis[0]?.value.cooked ?? "")?.[0] ?? "";
						const trail =
							/\s+$/.exec(branch.quasis.at(-1)?.value.cooked ?? "")?.[0] ?? "";
						const exprCall = `${tName}(${JSON.stringify(innerKey)}, { ${innerArgs} })`;
						return lead || trail
							? `${lead ? `${JSON.stringify(lead)} + ` : ""}${exprCall}${trail ? ` + ${JSON.stringify(trail)}` : ""}`
							: exprCall;
					}
					return null;
				};
				if (
					expr.type === "ConditionalExpression" &&
					expr.test.start != null &&
					expr.test.end != null
				) {
					const aSrc = renderCondBranch(expr.consequent);
					const bSrc = renderCondBranch(expr.alternate);
					if (aSrc !== null && bSrc !== null) {
						const testSrc = code.slice(expr.test.start, expr.test.end);
						return `(${testSrc} ? ${aSrc} : ${bSrc})`;
					}
				}
				if (
					rules.templateFallback &&
					expr.type === "LogicalExpression" &&
					expr.operator === "||" &&
					expr.right.type === "StringLiteral" &&
					expr.right.value === rules.templateFallback &&
					expr.left.start != null &&
					expr.left.end != null
				) {
					keys.set(expr.right.value, line);
					return `${code.slice(expr.left.start, expr.left.end)} || ${call(expr.right.value, tName)}`;
				}
				if (
					expr.type === "CallExpression" &&
					expr.start != null &&
					expr.end != null &&
					/^(label|verb)\.toLowerCase\(\)$/.test(
						code.slice(expr.start, expr.end),
					)
				) {
					return `${tName}(${code.slice(expr.start, expr.end).split(".")[0]}).toLowerCase()`;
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

	// Titles, descriptions and labels can also be user data. Match the
	// whole expression in its component before translating those fields.
	const isUiExpression = (expr: B.Node) =>
		expr.start != null &&
		expr.end != null &&
		rules.uiExpressions?.includes(code.slice(expr.start, expr.end));

	const isDynamicUiExpr = (expr: B.Node): boolean => {
		if (isUiExpression(expr)) return true;
		if (expr.type === "Identifier") {
			return (
				DYNAMIC_PROP_NAMES.has(expr.name) ||
				rules.bindings?.includes(expr.name) === true
			);
		}
		if (
			expr.type === "MemberExpression" ||
			expr.type === "OptionalMemberExpression"
		) {
			if (!expr.computed && expr.property.type === "Identifier") {
				if (
					expr.object.type === "Identifier" &&
					expr.object.name === "dictionary" &&
					["submit", "dialogDescription"].includes(expr.property.name)
				)
					return true;
				// TanStack Table renders column IDs in visibility menus.
				return (
					DYNAMIC_PROP_NAMES.has(expr.property.name) ||
					rules.bindings?.includes(expr.property.name) === true ||
					(expr.object.type === "Identifier" &&
						expr.object.name === "column" &&
						expr.property.name === "id")
				);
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
		// Only the service type filter uses predefined labels. The rest
		// contain user-provided names, even when they look like UI labels.
		const text =
			rules.typeFilter && raw === "option.label"
				? `(key === "type" ? ${dynCall(raw)} : ${raw})`
				: dynCall(raw);
		candidates.push({
			start: expr.start,
			end: expr.end,
			text,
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
			node.name.name === "columns" &&
			node.value?.type === "JSXExpressionContainer" &&
			node.value.expression.type === "ArrayExpression"
		) {
			for (const column of node.value.expression.elements)
				if (column?.type === "StringLiteral") handleBranch(column);
			return;
		}
		const extraLabel = rules.attribute === node.name.name;
		if ((!TRANSLATABLE_ATTRS.has(node.name.name) && !extraLabel) || !node.value)
			return;
		if (node.value.type === "StringLiteral") {
			if (
				node.name.name === "aria-label" &&
				node.value.value === rules.selectorLabel
			)
				return;
			const key = normalize(node.value.value);
			const ok = ALLOW_LOWERCASE_ATTRS.has(node.name.name)
				? hasWords(key)
				: isProse(key);
			if (!ok || node.value.start == null || node.value.end == null) return;
			// Let ListToolbar choose the English plural before translating
			// the whole count, including the appropriate measure word.
			const parent = stack.at(-1);
			if (
				parent?.type === "JSXOpeningElement" &&
				jsxName(parent.name) === "ListToolbar" &&
				(node.name.name === "noun" || node.name.name === "plural")
			) {
				const line = node.loc?.start.line ?? 0;
				keys.set(`{{0}} ${key}`, line);
				if (
					node.name.name === "noun" &&
					!parent.attributes.some(
						(attr) =>
							attr.type === "JSXAttribute" &&
							attr.name.type === "JSXIdentifier" &&
							attr.name.name === "plural",
					)
				)
					keys.set(`{{0}} ${key}s`, line);
				return;
			}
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
			const unwrapJoinedArray = (e: B.Node): B.ArrayExpression | null => {
				if (
					e.type === "LogicalExpression" &&
					e.operator === "||" &&
					e.right.type === "Identifier" &&
					e.right.name === "undefined"
				)
					return unwrapJoinedArray(e.left);
				if (
					e.type === "CallExpression" &&
					e.callee.type === "MemberExpression" &&
					e.callee.property.type === "Identifier" &&
					e.callee.property.name === "join"
				) {
					const target = e.callee.object;
					if (target.type === "ArrayExpression") return target;
					if (
						target.type === "CallExpression" &&
						target.callee.type === "MemberExpression" &&
						target.callee.property.type === "Identifier" &&
						target.callee.property.name === "filter" &&
						target.callee.object.type === "ArrayExpression"
					)
						return target.callee.object;
				}
				return null;
			};
			if (
				expr.type === "LogicalExpression" &&
				expr.operator === "??" &&
				isUiExpression(expr.right)
			) {
				wrapDynamicExpr(expr.right);
				return;
			}
			const joined = rules.joinedAttr ? unwrapJoinedArray(expr) : null;
			if (joined) {
				for (const el of joined.elements) {
					if (!el || el.type === "SpreadElement") continue;
					const count = countMessage(el);
					if (count && el.start != null && el.end != null) {
						const fn = findHookOwner() ?? null;
						candidates.push({
							start: el.start,
							end: el.end,
							text: count(fn ? T_ALIAS : T_GLOBAL_ALIAS),
							fn,
						});
						continue;
					}
					const elLiterals = collectBranches(el);
					if (elLiterals.length > 0) {
						for (const literal of elLiterals) handleBranch(literal);
					} else if (isDynamicUiExpr(el)) {
						wrapDynamicExpr(el);
					}
				}
				return;
			}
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
		if (rules.listToolbar && node.start != null) {
			const phrase = "{count} {count === 1 ? noun : plural}";
			const fn = findHookOwner();
			if (fn && code.startsWith(phrase, node.start)) {
				candidates.push({
					start: node.start,
					end: node.start + phrase.length,
					text: `{${T_ALIAS}("{{0}} " + (count === 1 ? noun : plural), { "0": count })}`,
					fn,
				});
				return;
			}
		}
		const parent = stack[stack.length - 1];
		if (
			rules.statusCell &&
			parent?.type === "JSXElement" &&
			jsxName(parent.openingElement.name) === "StatusPill" &&
			node.expression.type === "Identifier" &&
			node.expression.name === "value" &&
			node.expression.start != null &&
			node.expression.end != null
		) {
			candidates.push({
				start: node.expression.start,
				end: node.expression.end,
				text: dynCall("value", T_GLOBAL_ALIAS),
				fn: null,
			});
			return;
		}
		if (parent?.type !== "JSXElement" && parent?.type !== "JSXFragment") return;
		if (parent.type === "JSXElement") {
			const parentName = jsxName(parent.openingElement.name);
			if (parentName && SKIP_EXPR_PARENTS.has(parentName)) return;
		}
		if (node.expression.type === "JSXEmptyExpression") return;
		const expr = node.expression;
		const count = countMessage(expr);
		if (count && expr.start != null && expr.end != null) {
			const fn = findHookOwner() ?? null;
			candidates.push({
				start: expr.start,
				end: expr.end,
				text: count(fn ? T_ALIAS : T_GLOBAL_ALIAS),
				fn,
			});
			return;
		}
		if (expr.type === "ConditionalExpression" && rules.conditionalLabels) {
			if (isDynamicUiExpr(expr.consequent)) wrapDynamicExpr(expr.consequent);
			if (isDynamicUiExpr(expr.alternate)) wrapDynamicExpr(expr.alternate);
		}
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
		// Translate table headers on render, leaving memoized column IDs intact.
		if (
			rules.tableHeaders &&
			callee.type === "Identifier" &&
			callee.name === "flexRender"
		) {
			const header = node.arguments[0];
			if (
				header?.type === "MemberExpression" &&
				header.property.type === "Identifier" &&
				header.property.name === "header"
			)
				wrapDynamicExpr(header);
		}
		// FormMessage translates validation messages at render time. Never
		// localize schema definitions or change the values being validated.
		if (
			callee.type === "MemberExpression" &&
			/^(min|max|regex|email|url|gte|refine|nonempty)$/.test(
				calleeName(callee) ?? "",
			)
		) {
			for (const arg of node.arguments) {
				if (arg.type === "StringLiteral" && /^[A-Z].* /.test(arg.value))
					keys.set(arg.value, arg.loc?.start.line ?? 0);
			}
		}
		if (
			callee.type === "Identifier" &&
			callee.name === "onFirewallChanged" &&
			rules.firewallFeedback &&
			node.arguments[1]
		) {
			for (const branch of collectBranches(node.arguments[1]))
				handleBranch(branch);
		}
		if (callee.type === "Identifier" && callee.name === "textField") {
			const label = node.arguments[1];
			if (label?.type === "StringLiteral")
				keys.set(label.value, label.loc?.start.line ?? 0);
		}
		// Audit summaries combine translated labels with unmodified client names.
		if (
			rules.auditFormatters &&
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
		if (
			first?.type === "MemberExpression" &&
			first.object.type === "Identifier" &&
			["dictionary", "action"].includes(first.object.name) &&
			first.property.type === "Identifier" &&
			["success", "error"].includes(first.property.name)
		)
			wrapDynamicExpr(first);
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
			case "MemberExpression":
				if (
					rules.eventLabels &&
					node.object.type === "Identifier" &&
					node.object.name === "event" &&
					node.property.type === "Identifier" &&
					node.property.name === "label"
				)
					wrapDynamicExpr(node);
				break;
			case "StringLiteral": {
				const parent = stack.at(-1);
				if (
					rules.eventLabels &&
					parent?.type === "ConditionalExpression" &&
					["No events", "project", "projects"].includes(node.value)
				)
					handleStringLiteral(node, true);
				break;
			}
			case "ArrayExpression":
				if (rules.tupleLabels) {
					const label = node.elements[1];
					if (label?.type === "StringLiteral" && isProse(label.value))
						keys.set(label.value, label.loc?.start.line ?? 0);
				}
				if (
					rules.featureLists &&
					node.elements.every((el) => el?.type === "StringLiteral")
				) {
					for (const el of node.elements)
						if (el?.type === "StringLiteral" && el.value.includes(" "))
							keys.set(el.value, el.loc?.start.line ?? 0);
				}
				break;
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
				if (
					rules.bulkActions &&
					node.key.type === "Identifier" &&
					node.key.name === "done" &&
					node.value.type === "StringLiteral"
				)
					keys.set(node.value.value, node.loc?.start.line ?? 0);
				if (
					stack.some(
						(parent) =>
							parent.type === "ObjectProperty" &&
							parent.key.type === "Identifier" &&
							parent.key.name === "classNames",
					)
				)
					break;
				if (
					node.key.type === "Identifier" &&
					node.key.name === "description" &&
					node.value.type === "Identifier" &&
					node.value.name === "COMPOSE_REDEPLOY_TOAST"
				)
					wrapDynamicExpr(node.value);

				if (
					node.key.type === "Identifier" &&
					[
						"success",
						"error",
						"all",
						"ctaLabel",
						"dialogDescription",
						"successMessage",
					].includes(node.key.name)
				) {
					for (const str of collectBranches(node.value)) {
						if (str.type === "StringLiteral" && /^[A-Z]/.test(str.value))
							keys.set(str.value, str.loc?.start.line ?? 0);
					}
				}
				// Metadata & Zod validation messages are translated at render time, so only collect their keys.
				if (
					node.key.type === "Identifier" &&
					(EXTRACT_OBJECT_KEYS.has(node.key.name) ||
						rules.bindings?.includes(node.key.name) === true)
				) {
					const values =
						node.key.name === "label" &&
						node.value.type === "ConditionalExpression"
							? collectBranches(node.value)
							: [node.value];
					for (const value of values) {
						if (value.type !== "StringLiteral") continue;
						const key = normalize(value.value);
						const ok =
							node.key.name === "one" || node.key.name === "other"
								? hasWords(key)
								: isProse(key);
						if (ok && !keys.has(key)) keys.set(key, value.loc?.start.line ?? 0);
					}
				}
				break;
			case "ReturnStatement":
				if (
					rules.returnTemplates &&
					node.argument?.type === "TemplateLiteral"
				) {
					const count = countMessage(node.argument);
					if (
						count &&
						node.argument.start != null &&
						node.argument.end != null
					) {
						const fn = findHookOwner() ?? null;
						candidates.push({
							start: node.argument.start,
							end: node.argument.end,
							text: count(fn ? T_ALIAS : T_GLOBAL_ALIAS),
							fn,
						});
					} else {
						handleTemplateLiteral(node.argument);
					}
				}
				break;
			case "ArrowFunctionExpression":
				if (rules.returnTemplates && node.body.type === "TemplateLiteral") {
					const count = countMessage(node.body);
					if (count && node.body.start != null && node.body.end != null) {
						const fn = findHookOwner() ?? null;
						candidates.push({
							start: node.body.start,
							end: node.body.end,
							text: count(fn ? T_ALIAS : T_GLOBAL_ALIAS),
							fn,
						});
					} else {
						handleTemplateLiteral(node.body);
					}
				}
				if (
					rules.serverSummary &&
					node.body.type === "TemplateLiteral" &&
					node.body.start != null &&
					node.body.end != null &&
					code.slice(node.body.start, node.body.end) ===
						"`${count(state)} ${state}`"
				) {
					const line = node.body.loc?.start.line ?? 0;
					for (const state of ["unreachable", "inactive", "checking"]) {
						keys.set(`{{0}} ${state}`, line);
					}
					candidates.push({
						start: node.body.start,
						end: node.body.end,
						text: `${T_GLOBAL_ALIAS}("{{0}} " + state, { "0": count(state) })`,
						fn: null,
					});
				}
				break;
			case "VariableDeclarator":
				if (
					rules.bulkActions &&
					node.id.type === "Identifier" &&
					node.id.name === "countServices" &&
					node.init?.type === "ArrowFunctionExpression" &&
					node.init.body.type === "TemplateLiteral"
				)
					handleProjectCount(node.init.body);
				if (
					rules.projectSummary &&
					node.id.type === "Identifier" &&
					node.id.name === "summary" &&
					node.init?.type === "CallExpression"
				) {
					const summary = node.init;

					// The summary is an array followed by filter and join calls.
					const join = summary.callee;
					const filter = join.type === "MemberExpression" ? join.object : null;
					const source =
						filter?.type === "CallExpression" &&
						filter.callee.type === "MemberExpression"
							? filter.callee.object
							: null;
					if (source?.type === "ArrayExpression") {
						for (const item of source.elements) {
							if (!item) continue;
							for (const branch of collectBranches(item)) {
								if (branch.type === "StringLiteral")
									handleStringLiteral(branch);
								else handleProjectCount(branch);
							}
						}
					}
				}
				if (
					node.id.type === "Identifier" &&
					node.init &&
					(Array.isArray(rules.variable)
						? rules.variable.includes(node.id.name)
						: node.id.name === rules.variable)
				) {
					for (const branch of collectBranches(node.init)) handleBranch(branch);
				}
				if (
					rules.variableFallback &&
					node.init?.type === "LogicalExpression" &&
					node.init.right.type === "StringLiteral" &&
					node.init.right.value === rules.variableFallback
				)
					handleBranch(node.init.right);
				if (
					node.id.type === "Identifier" &&
					["RESTART_MESSAGE", "COMPOSE_REDEPLOY_TOAST"].includes(
						node.id.name,
					) &&
					node.init?.type === "StringLiteral"
				)
					keys.set(node.init.value, node.loc?.start.line ?? 0);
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

		const scope = JSON.stringify(rules.scope) ?? "";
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
