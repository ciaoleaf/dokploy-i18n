// Upstream splits these sentences across JSX nodes. Keep the full sentence
// together so translators can reorder parameters and omit English suffixes.
const messages = {
	unavailableProjects: [
		/\{unavailable\.length\} selected\{" "\}\s*\{unavailable\.length === 1 \? "project was" : "projects were"\} deleted\s+or you can't access \{unavailable\.length === 1 \? "it" : "them"\}\./,
		"{unavailable.length === 1 ? `${unavailable.length} selected project was deleted or you can't access it.` : `${unavailable.length} selected projects were deleted or you can't access them.`}",
	],
	more: [
		"Show more ({shown.length - limit} left)",
		"{`Show more (${shown.length - limit} left)`}",
	],
	all: ["Show all ({sorted.length})", "{`Show all (${sorted.length})`}"],
	requirements: [
		/\{data\.checks\.length - failing\.length\} of \{data\.checks\.length\}\{" "\}\s*requirements met/,
		"{`${data.checks.length - failing.length} of ${data.checks.length} requirements met`}",
	],
	activityPage: [
		"{currentFailedPage + 1} of {failedPageCount}",
		"{`${currentFailedPage + 1} of ${failedPageCount}`}",
	],
	serverCheck: [
		/Checks that the \{isBuildServer \? "build " : ""\}server has everything\s+Dokploy needs\./,
		'{isBuildServer ? "Checks that the build server has everything Dokploy needs." : "Checks that the server has everything Dokploy needs."}',
	],
	sensitivePorts: [
		/\{risky\.length\} sensitive\{" "\}\s*\{risky\.length === 1 \? "port is" : "ports are"\} public\./,
		'{`${risky.length} sensitive ${risky.length === 1 ? "port is" : "ports are"} public.`}',
	],
	page: [
		/Page \{table\.getState\(\).pagination\.pageIndex \+ 1\} of\{" "\}\s*\{table\.getPageCount\(\)\}/,
		"{`Page ${table.getState().pagination.pageIndex + 1} of ${table.getPageCount()}`}",
	],
	createdAgo: [
		"Created {formatDistanceToNow(new Date(key.createdAt))} ago",
		"{`Created ${formatDistanceToNow(new Date(key.createdAt))} ago`}",
	],
	selected: [
		/\{(selected\.size|selectedValues\.size|count)\} selected\b/,
		"{`${$1} selected`}",
	],
	importSecrets: [
		/Import \{selected\.size > 0 \? selected\.size : ""\} secret\s*\{selected\.size === 1 \? "" : "s"\}/,
		'{selected.size > 0 ? `Import ${selected.size} secret${selected.size === 1 ? "" : "s"}` : "Import secrets"}',
	],
	assignedMembers: [
		/\{role\.memberCount\} member\s*\{role\.memberCount !== 1 \? "s are" : " is"\}\{" "\}\s*assigned to this role. Reassign them before\s*deleting\./,
		'{`${role.memberCount} member${role.memberCount !== 1 ? "s are" : " is"} assigned to this role. Reassign them before deleting.`}',
	],
	memberCount: [
		'{count} member{count === 1 ? "" : "s"}',
		'{`${count} member${count === 1 ? "" : "s"}`}',
	],
	affectedMembers: [
		/\{affected\.length\} member\s*\{affected\.length === 1 \? "" : "s"\} will be asked to/,
		'{`${affected.length} member${affected.length === 1 ? "" : "s"} will be asked to`}',
	],
	unaffectedMembers: [
		/\{notCovered\.length\} member\s*\{notCovered\.length === 1 \? "" : "s"\} sign in without a\s*password \(SSO or social\) and are not affected\./,
		'{`${notCovered.length} member${notCovered.length === 1 ? "" : "s"} sign in without a password (SSO or social) and are not affected.`}',
	],
	serviceCount: [
		/This server has \{services\?\.length\} service\s*\{services\?\.length === 1 \? "" : "s"\}/,
		'{`This server has ${services?.length} service${services?.length === 1 ? "" : "s"}`}',
	],
	planLimit: [
		"of {admin?.user.serversQuantity} in your plan",
		"{`of ${admin?.user.serversQuantity} in your plan`}",
	],
	serverCount: [
		/\{(upgradeServerQty|admin\?\.user\.serversQuantity \?\? 0)\} server\s*\{(upgradeServerQty|\(admin\?\.user\.serversQuantity \?\? 0\)) !== 1 \? "s" : ""\}/g,
		'{`${$1} server${$2 !== 1 ? "s" : ""}`}',
	],
} satisfies Record<string, [string | RegExp, string]>;

export type MessageRule = keyof typeof messages;

export function joinMessages(
	source: string,
	rules: readonly MessageRule[] = [],
	missing?: (name: MessageRule) => void,
) {
	let result = source;
	for (const name of rules) {
		const [pattern, replacement] = messages[name];
		const next = result.replace(pattern, replacement);
		if (next === result) missing?.(name);
		result = next;
	}
	return result;
}
