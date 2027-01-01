// Browser-safe constants and validation shared by extension forms and API schemas.
export const EXT_DEFAULT_ARG_KEY = "MAVEN_PROFILE";
export const EXT_VARIABLE_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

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
