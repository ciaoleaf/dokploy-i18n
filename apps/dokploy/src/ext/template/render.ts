type ExtEditorLanguage = "yaml" | "json" | "properties" | "shell" | "css";

const EXT_TEMPLATE_BUILTIN_KEYS = new Set(["SERVICE_NAME", "APP_NAME"]);

export const normalizePatchPath = (raw: string): string =>
	raw
		.trim()
		.replace(/\\/g, "/")
		.replace(/^(\.\/)+/, "");

export const isSafePatchPath = (path: string): boolean =>
	path.length > 0 &&
	!path.startsWith("/") &&
	!/[\0\r\n]/.test(path) &&
	!path.split("/").some((seg) => seg === "" || seg === "." || seg === "..");

const getBaseFileName = (filePath: string): string => {
	const normalized = normalizePatchPath(filePath);
	const parts = normalized.split("/");
	return (parts[parts.length - 1] ?? "").toLowerCase();
};

const isYamlFilePath = (filePath: string): boolean => {
	const name = getBaseFileName(filePath);
	return name.endsWith(".yml") || name.endsWith(".yaml");
};

export const isComposeFilePath = (filePath: string): boolean => {
	const name = getBaseFileName(filePath);
	return isYamlFilePath(name) && name.includes("compose");
};

export const detectEditorLanguage = (filePath: string): ExtEditorLanguage => {
	const name = getBaseFileName(filePath);
	if (!name) return "properties";
	if (name.endsWith(".yml") || name.endsWith(".yaml")) return "yaml";
	if (name.endsWith(".json") || name.endsWith(".jsonc")) return "json";
	if (name.endsWith(".css") || name.endsWith(".scss")) return "css";
	if (
		name === "dockerfile" ||
		name.startsWith("dockerfile.") ||
		name.endsWith(".dockerfile") ||
		name.endsWith(".sh") ||
		name.endsWith(".bash") ||
		name.endsWith(".zsh")
	) {
		return "shell";
	}
	return "properties";
};

/**
 * Extracts referenced custom variable keys (`{{KEY}}` / `{{#KEY}}`) in order of appearance,
 * excluding Dokploy `${{...}}` expressions and built-in keys.
 */
export const extractTemplateVariables = (templateText: string): string[] => {
	const keys: string[] = [];
	const seen = new Set<string>();
	const regex = /(?<!\$)\{\{#?([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
	for (const match of templateText.matchAll(regex)) {
		const key = match[1];
		if (!key || EXT_TEMPLATE_BUILTIN_KEYS.has(key) || seen.has(key)) continue;
		seen.add(key);
		keys.push(key);
	}
	return keys;
};

/**
 * Pure, dependency-free template renderer for Patch file templates.
 *
 * Universal syntax (intentionally never touches Docker `${VAR}` or Dokploy `${{env.VAR}}`):
 * 1. Conditional block: `{{#KEY}}...{{/KEY}}` — kept only when `values[KEY]` is non-empty.
 * 2. Standalone indented line: `    {{KEY}}` — omitted when empty; expanded line-by-line preserving indent.
 * 3. Inline placeholder: `{{KEY}}` (not preceded by `$`) — replaced with trimmed value.
 *
 * YAML-only enhancements (enabled when `filePath` is `.yml` / `.yaml`):
 * 4. YAML list item placeholder: `      - {{KEY}}` — omitted when empty; expanded line-by-line.
 * 5. YAML key-value placeholder: `      FOO: {{KEY}}` — omitted when empty.
 * 6. Empty parent section cleanup: omits parent key (e.g. `volumes:`, `ports:`) if all child placeholder
 *    or conditional lines were omitted.
 */
export const renderExtTemplate = (
	templateText: string,
	values: Record<string, string>,
	options?: { filePath?: string },
): string => {
	const yamlMode = isYamlFilePath(options?.filePath ?? "");
	const hasValue = (key: string) => (values[key] ?? "").trim().length > 0;
	const indentOf = (line: string) => line.length - line.trimStart().length;

	// 1. Resolve multi-line conditional blocks (never crossing an earlier closing tag).
	let text = templateText.replace(
		/^[ \t]*\{\{#([A-Za-z_][A-Za-z0-9_]*)\}\}[ \t]*\r?\n((?:(?!\{\{\/\1\}\})[\s\S])*?)\r?\n[ \t]*\{\{\/\1\}\}[ \t]*(\r?\n|$)/gm,
		(full, key: string, inner: string, eol: string) => {
			if (!Object.hasOwn(values, key)) return full;
			if (hasValue(key)) return `${inner}${eol}`;
			// Send omitted blocks through the same indentation checks as single lines.
			if (!yamlMode) return "";
			const indent = inner.match(/^[ \t]*(?=\S)/m)?.[0] ?? "";
			return `${indent}{{#${key}}}{{/${key}}}${eol}`;
		},
	);
	text = text.replace(
		/\{\{#([A-Za-z_][A-Za-z0-9_]*)\}\}((?:(?!\{\{\/\1\}\})[^\r\n])*\r?\n(?:(?!\{\{\/\1\}\})[\s\S])*?)\{\{\/\1\}\}/g,
		(full, key: string, inner: string) => {
			if (!Object.hasOwn(values, key)) return full;
			return hasValue(key) ? inner : "";
		},
	);

	// 2. Process line-by-line so omitted conditional/placeholder lines share empty parent cleanup.
	const lines = text.split(/\r?\n/);
	const output: string[] = [];
	const omittedParents = new Set<number>();
	const omitLine = (line: string) => {
		if (!yamlMode) return;
		const indent = indentOf(line);
		for (let i = output.length - 1; i >= 0; i--) {
			const prev = output[i]!;
			if (!prev.trim() || prev.trimStart().startsWith("#")) continue;
			if (
				indentOf(prev) < indent &&
				/^[ \t]*[A-Za-z0-9_.-]+:[ \t]*$/.test(prev)
			)
				omittedParents.add(i);
			break;
		}
	};

	for (const rawLine of lines) {
		// Unwrap standalone single-line conditional, preserving leading indent for YAML items.
		const condMatch = rawLine.match(
			/^([ \t]*)\{\{#([A-Za-z_][A-Za-z0-9_]*)\}\}((?:(?!\{\{\/\2\}\})[^\r\n])*)\{\{\/\2\}\}[ \t]*$/,
		);
		let line = rawLine;
		if (condMatch) {
			const [, indent, key, inner] = condMatch;
			if (key && Object.hasOwn(values, key)) {
				if (!hasValue(key)) {
					omitLine(rawLine);
					continue;
				}
				line = `${indent}${inner}`;
			}
		}

		// Resolve inline single-line conditionals.
		line = line.replace(
			/\{\{#([A-Za-z_][A-Za-z0-9_]*)\}\}([^\r\n]*?)\{\{\/\1\}\}/g,
			(full, key: string, inner: string) => {
				if (!Object.hasOwn(values, key)) return full;
				return hasValue(key) ? inner : "";
			},
		);

		if (yamlMode) {
			const listMatch = line.match(
				/^([ \t]*-\s+)\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}[ \t]*$/,
			);
			if (listMatch) {
				const [, prefix, key] = listMatch;
				if (key && Object.hasOwn(values, key)) {
					const items = (values[key] ?? "")
						.split(/\r?\n/)
						.map((entry) => entry.trim().replace(/^-\s+/, "").trim())
						.filter(Boolean);
					if (items.length === 0) {
						omitLine(line);
					} else {
						for (const item of items) {
							output.push(`${prefix}${item}`);
						}
					}
					continue;
				}
			}

			const kvMatch = line.match(
				/^([ \t]*[A-Za-z0-9_.-]+:[ \t]+)\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}[ \t]*$/,
			);
			if (kvMatch) {
				const [, prefix, key] = kvMatch;
				if (key && Object.hasOwn(values, key)) {
					const trimmed = (values[key] ?? "").trim();
					if (!trimmed) {
						omitLine(line);
					} else {
						output.push(
							prefix +
								(/[\r\n]/.test(trimmed) ? JSON.stringify(trimmed) : trimmed),
						);
					}
					continue;
				}
			}
		}

		const standaloneMatch = line.match(
			/^([ \t]*)\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}[ \t]*$/,
		);
		if (standaloneMatch) {
			const [, indent, key] = standaloneMatch;
			if (key && Object.hasOwn(values, key)) {
				const items = (values[key] ?? "")
					.split(/\r?\n/)
					.map((entry) => entry.trim())
					.filter(Boolean);
				if (items.length === 0) {
					omitLine(line);
				} else {
					for (const item of items) {
						output.push(`${indent}${item}`);
					}
				}
				continue;
			}
		}

		output.push(
			line.replace(
				/(?<!\$)\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g,
				(full, key: string) =>
					Object.hasOwn(values, key) ? (values[key] ?? "").trim() : full,
			),
		);
	}

	// Blank lines and comments do not end a YAML mapping.
	let nextIndent = -1;
	for (let i = output.length - 1; i >= 0 && omittedParents.size; i--) {
		const line = output[i]!;
		if (!line.trim() || line.trimStart().startsWith("#")) continue;
		const indent = indentOf(line);
		if (omittedParents.has(i) && nextIndent <= indent) continue;
		nextIndent = indent;
		omittedParents.delete(i);
	}
	if (omittedParents.size)
		return output.filter((_, index) => !omittedParents.has(index)).join("\n");
	return output.join("\n");
};
