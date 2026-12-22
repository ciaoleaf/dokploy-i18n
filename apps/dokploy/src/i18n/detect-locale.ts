import { createIsomorphicFn } from "@tanstack/react-start";
import { type Locale, resolveLocale } from "./config";

/**
 * Resolves the active locale on both server (from request headers) and client
 * (from document.cookie / navigator.languages) without touching server/server.ts.
 */
export const detectRequestLocale = createIsomorphicFn()
	.server(async (): Promise<Locale> => {
		const { getRequestHeader } = await import("@tanstack/react-start/server");
		return resolveLocale(
			getRequestHeader("cookie"),
			getRequestHeader("accept-language"),
		);
	})
	.client((): Locale => {
		const cookie =
			typeof document !== "undefined" ? document.cookie : undefined;
		const acceptLang =
			typeof navigator !== "undefined"
				? navigator.languages?.join(",") || navigator.language
				: undefined;
		return resolveLocale(cookie, acceptLang);
	});
