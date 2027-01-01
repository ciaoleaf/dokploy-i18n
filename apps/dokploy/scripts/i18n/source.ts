import path from "node:path";

export const appRoot = path.resolve(import.meta.dirname, "../..");
export const sourceRoot = path.join(appRoot, "src");
const prefix = `${sourceRoot.replaceAll("\\", "/")}/`;

// Vite also visits workspace packages and dependencies with their own src/.
// Only process the Dokploy frontend. The CLI uses the same boundary.
export function sourcePath(id: string): string {
	const file = id.replaceAll("\\", "/");
	if (!file.startsWith(prefix) || !/\.tsx?$/.test(file)) return "";
	const relative = file.slice(prefix.length);
	if (
		relative.startsWith("i18n/") ||
		relative === "lib/bundled-icons.ts" ||
		relative.startsWith("ext/") ||
		relative.endsWith("routeTree.gen.ts") ||
		relative.split("/").includes("..")
	)
		return "";
	return relative;
}
