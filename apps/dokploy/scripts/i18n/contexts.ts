import type { MessageRule } from "./messages.ts";

// Only opt in known UI expressions. Values like branch names, customer
// labels and database identifiers must pass through unchanged.
export interface ComponentRules {
	scope?: string;
	bindings?: string[];
	literalBinding?: string;
	variable?: string | string[];
	attribute?: string;
	templateFallback?: string;
	variableFallback?: string;
	messages?: MessageRule[];
	tupleLabels?: boolean;
	auditFormatters?: boolean;
	countToast?: boolean;
	projectSummary?: boolean;
	bulkActions?: boolean;
	typeFilter?: boolean;
	listToolbar?: boolean;
	statusCell?: boolean;
	conditionalLabels?: boolean;
	tableHeaders?: boolean;
	firewallFeedback?: boolean;
	eventLabels?: boolean;
	featureLists?: boolean;
	returnTemplates?: boolean;
	serverSummary?: boolean;
	joinedAttr?: boolean;
}

// Keys are relative to the application src directory. Avoid basename-only
// matching: unrelated upstream components often share the same filename.
export const components: Record<string, ComponentRules> = {
	"components/dashboard/projects/project-card.tsx": { projectSummary: true },
	"components/dashboard/project/bulk-actions.tsx": {
		bulkActions: true,
		bindings: ["done"],
		countToast: true,
	},
	"components/dashboard/application/advanced/cluster/show-high-availability.tsx":
		{ messages: ["requirements"] },
	"components/dashboard/application/preview-deployments/show-preview-deployments.tsx":
		{ literalBinding: "label" },
	"components/dashboard/compose/containers/show-compose-containers.tsx": {
		bindings: ["action"],
	},
	"components/dashboard/database/backups/handle-backup.tsx": {
		scope: "backup",
	},
	"components/dashboard/docker/disk-usage/show-disk-usage.tsx": {
		tableHeaders: true,
		messages: ["page"],
	},
	"components/dashboard/docker/events/show-docker-events.tsx": {
		messages: ["page"],
	},
	"components/dashboard/docker/images/show-images.tsx": { messages: ["page"] },
	"components/dashboard/docker/logs/since-logs-filter.tsx": {
		bindings: ["selectedLabel"],
		variable: "selectedLabel",
	},
	"components/dashboard/docker/show/columns.tsx": { statusCell: true },
	"components/dashboard/docker/show/show-containers.tsx": {
		bindings: ["state"],
	},
	"components/dashboard/docker/volumes/show-volumes.tsx": {
		messages: ["page"],
	},
	"components/dashboard/infrastructure/server-card.tsx": {
		variable: ["label", "role"],
	},
	"components/dashboard/monitoring/server/show-server-containers.tsx": {
		scope: "container",
	},
	"components/dashboard/project/service-card-body.tsx": {
		bindings: ["kind"],
		conditionalLabels: true,
		joinedAttr: true,
	},
	"components/dashboard/project/service-node.tsx": { attribute: "note" },
	"components/dashboard/projects/dashboard-home.tsx": {
		bindings: ["hello", "message"],
	},
	"components/dashboard/projects/projects-stats.tsx": {
		returnTemplates: true,
	},
	"components/dashboard/projects/server-summary.ts": {
		variable: "hint",
		serverSummary: true,
	},
	"components/dashboard/requests/status-request-filter.tsx": {
		messages: ["selected"],
	},
	"components/dashboard/sandbox/add-sandbox.tsx": { tupleLabels: true },
	"components/dashboard/sandbox/sandbox-panel.tsx": { attribute: "meta" },
	"components/dashboard/sandbox/sandbox-status-badge.tsx": {
		bindings: ["status"],
	},
	"components/dashboard/services/backup-schedules.tsx": {
		scope: "backup",
		messages: ["all"],
	},
	"components/dashboard/services/backups-list.tsx": { messages: ["more"] },
	"components/dashboard/services/backups-stats.tsx": { scope: "backup" },
	"components/dashboard/services/domains-list.tsx": { messages: ["more"] },
	"components/dashboard/services/list-filters.tsx": {
		bindings: ["all"],
		typeFilter: true,
	},
	"components/dashboard/services/services-list.tsx": { messages: ["more"] },
	"components/dashboard/settings/api/add-api-key.tsx": { scope: "apiKey" },
	"components/dashboard/settings/billing/show-billing.tsx": {
		bindings: ["f", "feature"],
		featureLists: true,
		messages: ["planLimit", "serverCount"],
	},
	"components/dashboard/settings/billing/show-cloud-servers.tsx": {
		firewallFeedback: true,
		messages: ["serviceCount"],
	},
	"components/dashboard/settings/cluster/nodes/add-node.tsx": {
		bindings: ["kind"],
	},
	"components/dashboard/settings/destination/handle-destinations.tsx": {
		scope: "destination",
	},
	"components/dashboard/settings/notifications/project-scope.tsx": {
		messages: ["unavailableProjects"],
	},
	"components/dashboard/settings/notifications/show-notifications.tsx": {
		scope: "notification",
		eventLabels: true,
	},
	"components/dashboard/settings/profile/manage-passkeys.tsx": {
		variable: "lastPasskeyWarning",
	},
	"components/dashboard/settings/sections/profile-section.tsx": {
		variableFallback: "Unnamed app",
		messages: ["createdAgo"],
	},
	"components/dashboard/settings/sections/sessions-section.tsx": {
		scope: "sessions",
		bindings: ["id", "status"],
	},
	"components/dashboard/settings/servers/delete-server-modal.tsx": {
		messages: ["serviceCount"],
	},
	"components/dashboard/settings/servers/gpu-support.tsx": {
		attribute: "value",
	},
	"components/dashboard/settings/servers/security/activity-tab.tsx": {
		messages: ["activityPage"],
	},
	"components/dashboard/settings/servers/security/banned-ips.tsx": {
		bindings: ["ipError"],
		variable: "ipError",
	},
	"components/dashboard/settings/servers/security/exposed-ports-tab.tsx": {
		messages: ["sensitivePorts"],
	},
	"components/dashboard/settings/servers/security/updates-tab.tsx": {
		scope: "updates",
	},
	"components/dashboard/settings/servers/validate-server.tsx": {
		scope: "provision",
		messages: ["serverCheck"],
	},
	"components/dashboard/settings/ssh-keys/handle-ssh-keys.tsx": {
		scope: "ssh",
	},
	"components/dashboard/settings/tags/handle-tag.tsx": { attribute: "name" },
	"components/dashboard/settings/users/add-invitation.tsx": {
		variable: "message",
		tupleLabels: true,
	},
	"components/dashboard/settings/users/project-assignments/remove-user-dialog.tsx":
		{ bindings: ["verb"] },
	"components/dashboard/settings/users/project-assignments/resource-actions.tsx":
		{ messages: ["selected"] },
	"components/dashboard/settings/users/project-assignments/use-resource-actions.ts":
		{ bindings: ["verb"], countToast: true },
	"components/dashboard/settings/users/sign-in-requirement-settings.tsx": {
		conditionalLabels: true,
		messages: ["affectedMembers", "unaffectedMembers"],
	},
	"components/dashboard/settings/vault/handle-vault-provider.tsx": {
		tupleLabels: true,
	},
	"components/dashboard/settings/web-server/update-webserver.tsx": {
		variable: "message",
	},
	"components/proprietary/audit-logs/audit-log-details.tsx": {
		scope: "audit",
		auditFormatters: true,
	},
	"components/proprietary/audit-logs/audit-log-list.tsx": {
		scope: "audit",
		auditFormatters: true,
	},
	"components/proprietary/audit-logs/export-audit-logs.tsx": {
		variable: "scopeNote",
		scope: "audit",
	},
	"components/proprietary/audit-logs/labels.ts": { scope: "audit" },
	"components/proprietary/audit-logs/show-audit-logs.tsx": { scope: "audit" },
	"components/proprietary/audit-logs/status-badge.tsx": { scope: "audit" },
	"components/proprietary/enterprise-feature-gate.tsx": {
		bindings: ["ctaLabel"],
	},
	"components/proprietary/resource-limits/resource-limits-settings.tsx": {
		attribute: "meta",
		joinedAttr: true,
	},
	"components/proprietary/roles/manage-custom-roles.tsx": {
		scope: "role",
		bindings: ["action"],
		variable: "message",
		messages: ["assignedMembers", "memberCount"],
	},
	"components/proprietary/sso/register-oidc-dialog.tsx": { scope: "oidc" },
	"components/shared/list-states.tsx": { listToolbar: true },
	"components/shared/vault-import-dialog.tsx": {
		messages: ["selected", "importSecrets"],
	},
	"components/ui/input.tsx": { bindings: ["errorMessage"] },
	"routes/index.tsx": { variable: "msg" },
	"routes/mcp-consent.tsx": { bindings: ["error"], templateFallback: "an app" },
};
