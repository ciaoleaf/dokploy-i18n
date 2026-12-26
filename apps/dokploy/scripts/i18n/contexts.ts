// Context is selected by source file, never by the current URL. Shared
// components can therefore use the same labels on any route.
const scopes: Record<string, string> = {
	"show-notifications.tsx": "notification",
	"add-api-key.tsx": "apiKey",
	"backups-stats.tsx": "backup",
	"manage-custom-roles.tsx": "role",
	"updates-tab.tsx": "updates",
	"validate-server.tsx": "provision",
	"handle-backup.tsx": "backup",
	"handle-destinations.tsx": "destination",
	"show-server-containers.tsx": "container",
	"register-oidc-dialog.tsx": "oidc",
	"handle-ssh-keys.tsx": "ssh",
	"backup-schedules.tsx": "backup",
	"sessions-section.tsx": "sessions",
};
export const translationScope = (path: string) =>
	path.includes("/proprietary/audit-logs/")
		? "audit"
		: scopes[path.split("/").pop()!];

// Only wrap display expressions whose values are fixed by the UI. In
// particular, never translate arbitrary IDs, usernames, or branch names.
export const displayBindings: Record<string, string[]> = {
	"sessions-section.tsx": ["id", "status"],
	"sandbox-status-badge.tsx": ["status"],
	"show-containers.tsx": ["state"],
	"show-compose-containers.tsx": ["action"],
	"manage-custom-roles.tsx": ["action"],
	"remove-user-dialog.tsx": ["verb"],
	"add-node.tsx": ["kind"],
	"list-filters.tsx": ["all"],
	"show-billing.tsx": ["f", "feature"],
	"mcp-consent.tsx": ["error"],
	"use-resource-actions.ts": ["verb"],
	"enterprise-feature-gate.tsx": ["ctaLabel"],
	"since-logs-filter.tsx": ["selectedLabel"],
	"banned-ips.tsx": ["ipError"],
	"input.tsx": ["errorMessage"],
};

// Variable initializers that contain UI text or fallback messages.
export const displayVariables: Record<string, string> = {
	"banned-ips.tsx": "ipError",
	"add-invitation.tsx": "message",
	"update-webserver.tsx": "message",
	"manage-custom-roles.tsx": "message",
	"since-logs-filter.tsx": "selectedLabel",
	"server-list.tsx": "label",
	"manage-passkeys.tsx": "lastPasskeyWarning",
	"export-audit-logs.tsx": "scopeNote",
};

// These JSX fragments are single sentences. Keep the original English
// singular/plural suffix in a parameter that Chinese can omit.
export function joinMessages(source: string, file: string) {
	switch (file) {
		case "project-scope.tsx":
			return source.replace(
				/\{unavailable\.length\} selected\{" "\}\s*\{unavailable\.length === 1 \? "project was" : "projects were"\} deleted\s+or you can't access \{unavailable\.length === 1 \? "it" : "them"\}\./,
				"{unavailable.length === 1 ? `${unavailable.length} selected project was deleted or you can't access it.` : `${unavailable.length} selected projects were deleted or you can't access them.`}",
			);
		case "domains-list.tsx":
		case "services-list.tsx":
		case "backups-list.tsx":
		case "backup-schedules.tsx":
			return source
				.replace(
					"Show more ({shown.length - limit} left)",
					"{`Show more (${shown.length - limit} left)`}",
				)
				.replace(
					"Show all ({sorted.length})",
					"{`Show all (${sorted.length})`}",
				);

		case "show-high-availability.tsx":
			return source.replace(
				/\{data.checks.length - failing.length\} of \{data.checks.length\}\{" "\}\s*requirements met/,
				"{`${data.checks.length - failing.length} of ${data.checks.length} requirements met`}",
			);
		case "activity-tab.tsx":
			return source.replace(
				"{currentFailedPage + 1} of {failedPageCount}",
				"{`${currentFailedPage + 1} of ${failedPageCount}`}",
			);

		case "validate-server.tsx":
			return source.replace(
				/Checks that the \{isBuildServer \? "build " : ""\}server has everything\s+Dokploy needs\./,
				'{isBuildServer ? "Checks that the build server has everything Dokploy needs." : "Checks that the server has everything Dokploy needs."}',
			);
		case "exposed-ports-tab.tsx":
			return source.replace(
				/\{risky\.length\} sensitive\{" "\}\s*\{risky\.length === 1 \? "port is" : "ports are"\} public\./,
				'{`${risky.length} sensitive ${risky.length === 1 ? "port is" : "ports are"} public.`}',
			);
		case "show-disk-usage.tsx":
		case "show-docker-events.tsx":
		case "show-images.tsx":
		case "show-volumes.tsx":
			return source.replace(
				/Page \{table.getState\(\).pagination.pageIndex \+ 1\} of\{" "\}\s*\{table.getPageCount\(\)\}/,
				"{`Page ${table.getState().pagination.pageIndex + 1} of ${table.getPageCount()}`}",
			);
		case "profile-section.tsx":
			return source.replace(
				"Created {formatDistanceToNow(new Date(key.createdAt))} ago",
				"{`Created ${formatDistanceToNow(new Date(key.createdAt))} ago`}",
			);
		case "vault-import-dialog.tsx":
		case "status-request-filter.tsx":
		case "resource-actions.tsx":
			return source
				.replace(
					/\{(selected\.size|selectedValues\.size|count)\} selected\b/,
					"{`${$1} selected`}",
				)
				.replace(
					/Import \{selected.size > 0 \? selected.size : ""\} secret\s*\{selected.size === 1 \? "" : "s"\}/,
					'{selected.size > 0 ? `Import ${selected.size} secret${selected.size === 1 ? "" : "s"}` : "Import secrets"}',
				);
		case "manage-custom-roles.tsx":
			return source
				.replace(
					/\{role.memberCount\} member\s*\{role.memberCount !== 1 \? "s are" : " is"\}\{" "\}\s*assigned to this role. Reassign them before\s*deleting\./,
					'{`${role.memberCount} member${role.memberCount !== 1 ? "s are" : " is"} assigned to this role. Reassign them before deleting.`}',
				)
				.replace(
					'{count} member{count === 1 ? "" : "s"}',
					'{`${count} member${count === 1 ? "" : "s"}`}',
				);
		case "sign-in-requirement-settings.tsx":
			return source
				.replace(
					/\{affected.length\} member\s*\{affected.length === 1 \? "" : "s"\} will be asked to/,
					'{`${affected.length} member${affected.length === 1 ? "" : "s"} will be asked to`}',
				)
				.replace(
					/\{notCovered.length\} member\s*\{notCovered.length === 1 \? "" : "s"\} sign in without a\s*password \(SSO or social\) and are not affected\./,
					'{`${notCovered.length} member${notCovered.length === 1 ? "" : "s"} sign in without a password (SSO or social) and are not affected.`}',
				);
		case "delete-server-modal.tsx":
		case "show-cloud-servers.tsx":
			return source.replace(
				/This server has \{services\?\.length\} service\s*\{services\?\.length === 1 \? "" : "s"\}/,
				'{`This server has ${services?.length} service${services?.length === 1 ? "" : "s"}`}',
			);
		case "show-billing.tsx":
			return source
				.replace(
					"of {admin?.user.serversQuantity} in your plan",
					"{`of ${admin?.user.serversQuantity} in your plan`}",
				)
				.replace(
					/\{(upgradeServerQty|admin\?\.user.serversQuantity \?\? 0)\} server\s*\{(upgradeServerQty|\(admin\?\.user.serversQuantity \?\? 0\)) !== 1 \? "s" : ""\}/g,
					'{`${$1} server${$2 !== 1 ? "s" : ""}`}',
				);
		default:
			return source;
	}
}
