/** Keep patches next to their source in both the navigation and the settings page. */
export const orderExtSettings = <T extends { id: string }>(
	settings: T[],
): T[] => {
	const patches = settings.find((section) => section.id === "patches");
	if (!patches || !settings.some((section) => section.id === "general")) {
		return settings;
	}

	const ordered = settings.filter((section) => section !== patches);
	const source = ordered.findIndex((section) => section.id === "general");
	ordered.splice(source + 1, 0, patches);
	return ordered;
};
