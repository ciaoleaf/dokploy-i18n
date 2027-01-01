import { parse } from "dotenv";

export const extractArgValue = (
	raw: string | null | undefined,
	key: string,
): string | null => {
	const values = parse(raw ?? "");
	return Object.hasOwn(values, key) ? (values[key] ?? null) : null;
};

// Keep comments, line endings and unrelated multiline values intact. Only
// locate assignments here. dotenv remains responsible for interpreting values.
const assignment =
	/^([ \t]*(?:export[ \t]+)?([\w.-]+)(?:[ \t]*=[ \t]*|:[ \t]+))('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|`(?:\\`|[^`])*`|[^#\r\n]*?)([ \t]*(?:#[^\r\n]*)?)(\r?\n|$)/gm;

const encodeValue = (value: string) => {
	for (const quote of ["", "'", '"', "`"]) {
		const encoded = quote + value + quote;
		if (parse(`VALUE=${encoded}`).VALUE === value) return encoded;
	}
	throw new Error(
		"Deployment parameter cannot be represented in dotenv format",
	);
};

export const mergeKeyValueLines = (
	existing: string | null | undefined,
	overrides?: Record<string, string>,
): string | null => {
	if (!overrides) return existing ?? null;
	const pending = new Map(
		Object.entries(overrides).map(([key, value]) => [key, value.trim()]),
	);
	const newline = existing?.includes("\r\n") ? "\r\n" : "\n";
	let result = (existing ?? "").replace(
		assignment,
		(
			line,
			prefix: string,
			key: string,
			_value: string,
			comment: string,
			eol: string,
		) => {
			if (!Object.hasOwn(overrides, key)) return line;
			const value = pending.get(key);
			pending.delete(key);
			if (!value) return comment.trim() ? comment + eol : "";
			return prefix + encodeValue(value) + comment + eol;
		},
	);
	for (const [key, value] of pending) {
		if (!value) continue;
		if (result && !result.endsWith("\n")) result += newline;
		result += `${key}=${encodeValue(value)}`;
	}
	return result || null;
};
