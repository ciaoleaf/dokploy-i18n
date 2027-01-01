import type { MessageRule } from "./messages.ts";

// Only opt in known UI expressions. Values like branch names, customer
// labels and database identifiers must pass through unchanged.
export interface ComponentRules {
	scope?: string;
	bindings?: string[];
	uiExpressions?: string[];
	variable?: string | string[];
	attribute?: string;
	selectorLabel?: string;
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
	"components/dashboard/application/advanced/cluster/modify-swarm-settings.tsx":
		{ uiExpressions: ["active?.label", "item.description", "item.label"] },
	"components/dashboard/application/advanced/cluster/show-high-availability.tsx":
		{
			uiExpressions: ["label"],
			messages: ["requirements"],
		},
	"components/dashboard/application/advanced/cluster/swarm-forms/health-check-form.tsx":
		{ uiExpressions: ["duration.label"] },
	"components/dashboard/application/advanced/redirects/handle-redirect.tsx": {
		uiExpressions: ["preset.label"],
	},
	"components/dashboard/application/advanced/show-resources.tsx": {
		uiExpressions: ["preset.label"],
	},
	"components/dashboard/application/advanced/volumes/add-volumes.tsx": {
		uiExpressions: ["kind.label"],
	},
	"components/dashboard/application/build/show.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/application/deployments/show-deployments-modal.tsx": {
		uiExpressions: ["TITLES[type]"],
	},
	"components/dashboard/application/deployments/show-deployments.tsx": {
		variableFallback: "Deployment",
	},
	"components/dashboard/application/domains/show-domains.tsx": {
		uiExpressions: ["state.label"],
	},
	"components/dashboard/application/general/show.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/application/preview-deployments/show-preview-deployments.tsx":
		{ uiExpressions: ["status.label"] },
	"components/dashboard/application/preview-deployments/show-preview-settings.tsx":
		{ uiExpressions: ["description", "label", "title"] },
	"components/dashboard/application/schedules/schedule-fields.tsx": {
		uiExpressions: ["description", "expr.label", "title"],
	},
	"components/dashboard/compose/containers/show-compose-containers.tsx": {
		bindings: ["action"],
	},
	"components/dashboard/compose/general/generic/show.tsx": {
		uiExpressions: ["REPO_PROVIDERS[sourceType].label"],
	},
	"components/dashboard/database/backups/handle-backup.tsx": {
		scope: "backup",
	},
	"components/dashboard/docker/disk-usage/show-disk-usage.tsx": {
		uiExpressions: ["stat.title", "title"],

		tableHeaders: true,
		messages: ["page"],
	},
	"components/dashboard/docker/events/show-docker-events.tsx": {
		uiExpressions: ["option.label", "title"],

		messages: ["page"],
	},
	"components/dashboard/docker/health/show-health.tsx": {
		uiExpressions: ["opt.label", "stat.label"],
	},
	"components/dashboard/docker/images/show-images.tsx": {
		uiExpressions: ["title"],
		messages: ["page"],
	},
	"components/dashboard/docker/logs/line-count-filter.tsx": {
		uiExpressions: ["option.label", "title"],
	},
	"components/dashboard/docker/logs/since-logs-filter.tsx": {
		uiExpressions: ["range.label", "title"],

		bindings: ["selectedLabel"],
		variable: "selectedLabel",
	},
	"components/dashboard/docker/logs/status-logs-filter.tsx": {
		uiExpressions: ["option.label", "title"],
	},
	"components/dashboard/docker/show/columns.tsx": { statusCell: true },
	"components/dashboard/docker/show/show-containers.tsx": {
		bindings: ["state"],
	},
	"components/dashboard/docker/volumes/show-volumes.tsx": {
		uiExpressions: ["title"],

		messages: ["page"],
	},
	"components/dashboard/impersonation/impersonation-bar.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/infrastructure/infrastructure.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/infrastructure/server-card.tsx": {
		uiExpressions: ["item.label", "label", "role", "note"],
		variable: "label",
	},
	"components/dashboard/infrastructure/server-list.tsx": {
		uiExpressions: ["role", "emptyNote"],
	},
	"components/dashboard/monitoring/container/metric-chart.tsx": {
		uiExpressions: ["s.label", "title"],
	},
	"components/dashboard/monitoring/container/show-container-monitoring.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/monitoring/redeploy-agent-button.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/monitoring/server/metric-chart.tsx": {
		uiExpressions: ["s.label", "title", "config[String(item.dataKey)]?.label"],
	},
	"components/dashboard/monitoring/server/show-server-containers.tsx": {
		scope: "container",
	},
	"components/dashboard/monitoring/server/show-server-monitoring.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/networks/handle-network.tsx": {
		uiExpressions: ["option.description", "option.label"],
	},
	"components/dashboard/onboarding/cloud/cloud-server-screen.tsx": {
		uiExpressions: ["step.label"],
	},
	"components/dashboard/onboarding/cloud/connect-screen.tsx": {
		uiExpressions: ["failure.title", "label"],
	},
	"components/dashboard/onboarding/cloud/deploy-screen.tsx": {
		uiExpressions: ["option.title"],
	},
	"components/dashboard/onboarding/cloud/plan-screen.tsx": {
		uiExpressions: ["plan.description"],
	},
	"components/dashboard/onboarding/cloud/screen-heading.tsx": {
		uiExpressions: ["description", "title"],
	},
	"components/dashboard/onboarding/onboarding-shell.tsx": {
		uiExpressions: ["step.title"],
	},
	"components/dashboard/onboarding/steps/deploy-step.tsx": {
		uiExpressions: ["template.description"],
	},
	"components/dashboard/onboarding/steps/welcome-step.tsx": {
		uiExpressions: ["point.description", "point.title"],
	},
	"components/dashboard/project/add-compose.tsx": { uiExpressions: ["label"] },
	"components/dashboard/project/add-database.tsx": {
		uiExpressions: ["databasesMap[type].label", "value.label"],
	},
	"components/dashboard/project/add-template.tsx": { uiExpressions: ["label"] },
	"components/dashboard/project/bulk-actions.tsx": {
		uiExpressions: ["description", "label"],

		bulkActions: true,
		bindings: ["done"],
		countToast: true,
	},
	"components/dashboard/project/canvas-controls.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/project/create-service-dialog.tsx": {
		uiExpressions: ["description", "label"],
	},
	"components/dashboard/project/database-connection.tsx": {
		uiExpressions: ["field.label", "label", "p.label"],
	},
	"components/dashboard/project/empty-canvas.tsx": {
		uiExpressions: ["description", "title"],
	},
	"components/dashboard/project/export-import/export-project.tsx": {
		uiExpressions: ["service.label"],
	},
	"components/dashboard/project/export-import/passphrase-fields.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/project/service-actions.tsx": {
		uiExpressions: ["confirm?.description", "confirm?.label"],
	},
	"components/dashboard/project/service-card-body.tsx": {
		uiExpressions: ["label", "state.label"],

		bindings: ["kind"],
		conditionalLabels: true,
		joinedAttr: true,
	},
	// Both canvas auto-pan and deployment logs locate the panel by its aria-label.
	"components/dashboard/project/service-details.tsx": {
		selectorLabel: "Service details",
	},
	"components/dashboard/project/service-node.tsx": {
		attribute: "note",
		joinedAttr: true,
	},
	"components/dashboard/project/service-panel.tsx": {
		uiExpressions: ["s.label", "section.label"],
	},
	"components/dashboard/project/service-status.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/project/services-grid.tsx": {
		uiExpressions: ["option.label"],
	},
	"components/dashboard/project/shared-variables.tsx": {
		uiExpressions: ["title"],
	},
	"components/dashboard/projects/dashboard-home.tsx": {
		bindings: ["hello", "message"],
	},
	"components/dashboard/projects/overview-cards.tsx": {
		uiExpressions: ["type.label"],
	},
	"components/dashboard/projects/project-card.tsx": { projectSummary: true },
	"components/dashboard/projects/projects-stats.tsx": {
		uiExpressions: ["label"],

		returnTemplates: true,
	},
	"components/dashboard/projects/projects-toolbar.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/projects/server-summary.ts": {
		variable: "hint",
		serverSummary: true,
	},
	"components/dashboard/requests/status-request-filter.tsx": {
		uiExpressions: ["option.label", "title"],

		messages: ["selected"],
	},
	"components/dashboard/sandbox/add-sandbox.tsx": {
		uiExpressions: ["label"],
		tupleLabels: true,
	},
	"components/dashboard/sandbox/sandbox-panel.tsx": {
		uiExpressions: ["label"],
		attribute: "meta",
	},
	"components/dashboard/sandbox/sandbox-status-badge.tsx": {
		bindings: ["status"],
	},
	"components/dashboard/search-command.tsx": {
		uiExpressions: ["section.label"],
	},
	"components/dashboard/services/backup-schedules.tsx": {
		uiExpressions: ["preset.label", "status.label"],

		scope: "backup",
		messages: ["all"],
	},
	"components/dashboard/services/backups-list.tsx": {
		uiExpressions: ["status.label"],
		messages: ["more"],
	},
	"components/dashboard/services/backups-stats.tsx": { scope: "backup" },
	"components/dashboard/services/domains-list.tsx": { messages: ["more"] },
	"components/dashboard/services/list-filters.tsx": {
		uiExpressions: ["activeStatus?.label", "label", "option.label"],

		bindings: ["all"],
		typeFilter: true,
	},
	"components/dashboard/services/services-list.tsx": { messages: ["more"] },
	"components/dashboard/services/services-page.tsx": {
		uiExpressions: ["tab.label"],
	},
	"components/dashboard/services/sort-header.tsx": { uiExpressions: ["label"] },
	"components/dashboard/settings/api/add-api-key.tsx": {
		uiExpressions: ["option.label"],
		scope: "apiKey",
	},
	"components/dashboard/settings/billing/show-billing.tsx": {
		uiExpressions: ["option.label"],

		bindings: ["f", "feature"],
		featureLists: true,
		messages: ["planLimit", "serverCount"],
	},
	"components/dashboard/settings/billing/show-cloud-servers.tsx": {
		uiExpressions: ["label", "preset.label", "status.label"],

		firewallFeedback: true,
		messages: ["serviceCount"],
	},
	"components/dashboard/settings/billing/show-invoices.tsx": {
		uiExpressions: ["status.label"],
	},
	"components/dashboard/settings/cluster/nodes/add-node.tsx": {
		uiExpressions: ["label"],

		bindings: ["kind"],
	},
	"components/dashboard/settings/cluster/nodes/show-nodes.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/settings/destination/handle-destinations.tsx": {
		uiExpressions: ["description", "label"],

		scope: "destination",
	},
	"components/dashboard/settings/dns/dns-record-panel.tsx": {
		uiExpressions: ["suggestion.label", "valueFields[type].label"],
	},
	"components/dashboard/settings/dns/handle-dns-provider.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/settings/dns/show-dns-records.tsx": {
		uiExpressions: ["title"],
	},
	"components/dashboard/settings/git/show-git-providers.tsx": {
		uiExpressions: ["p.label"],
	},
	"components/dashboard/settings/logs-and-metrics/handle-telemetry-provider.tsx":
		{ uiExpressions: ["credentialField.label", "option.label", "type.label"] },
	"components/dashboard/settings/logs-and-metrics/show-servers.tsx": {
		uiExpressions: ["error.title", "status.label"],
	},
	"components/dashboard/settings/notifications/handle-notifications.tsx": {
		uiExpressions: ["description", "event.label", "label"],
	},
	"components/dashboard/settings/notifications/project-scope.tsx": {
		messages: ["unavailableProjects"],
	},
	"components/dashboard/settings/notifications/show-notifications.tsx": {
		uiExpressions: ["event.label"],

		scope: "notification",
		eventLabels: true,
	},
	"components/dashboard/settings/profile/enable-2fa.tsx": {
		uiExpressions: ["description", "title"],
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
	"components/dashboard/settings/sections/users-section.tsx": {
		uiExpressions: ["t.label"],
	},
	"components/dashboard/settings/servers/actions/show-storage-actions.tsx": {
		uiExpressions: ["action.description", "action.label"],
	},
	"components/dashboard/settings/servers/actions/toggle-docker-cleanup.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/settings/servers/connect-server.tsx": {
		uiExpressions: ["label"],
	},
	"components/dashboard/settings/servers/delete-server-modal.tsx": {
		messages: ["serviceCount"],
	},
	"components/dashboard/settings/servers/gpu-support.tsx": {
		uiExpressions: ["description", "label"],

		attribute: "value",
	},
	"components/dashboard/settings/servers/security/activity-tab.tsx": {
		uiExpressions: ["label"],

		messages: ["activityPage"],
	},
	"components/dashboard/settings/servers/security/banned-ips.tsx": {
		bindings: ["ipError"],
		variable: "ipError",
	},
	"components/dashboard/settings/servers/security/exposed-ports-tab.tsx": {
		uiExpressions: ["port.label", "risk.label"],

		messages: ["sensitivePorts"],
	},
	"components/dashboard/settings/servers/security/section-header.tsx": {
		uiExpressions: ["description", "label", "title"],
	},
	"components/dashboard/settings/servers/security/updates-tab.tsx": {
		scope: "updates",
	},
	"components/dashboard/settings/servers/setup-server.tsx": {
		uiExpressions: ["description", "title"],
	},
	"components/dashboard/settings/servers/validate-server.tsx": {
		scope: "provision",
		messages: ["serverCheck"],
	},
	"components/dashboard/settings/settings-view.tsx": {
		uiExpressions: ["current.description", "current.label"],
	},
	"components/dashboard/settings/ssh-keys/handle-ssh-keys.tsx": {
		scope: "ssh",
	},
	"components/dashboard/settings/tags/handle-tag.tsx": { attribute: "name" },
	"components/dashboard/settings/users/add-invitation.tsx": {
		uiExpressions: ["label"],

		variable: "message",
		tupleLabels: true,
	},
	"components/dashboard/settings/users/add-permissions.tsx": {
		uiExpressions: ["t.label"],
	},
	"components/dashboard/settings/users/capability-fields.tsx": {
		uiExpressions: ["description", "label", "row.label"],
	},
	"components/dashboard/settings/users/project-assignments/remove-user-dialog.tsx":
		{ bindings: ["verb"] },
	"components/dashboard/settings/users/project-assignments/resource-actions.tsx":
		{ messages: ["selected"] },
	"components/dashboard/settings/users/project-assignments/show-project-assignments.tsx":
		{ uiExpressions: ["option.label"] },
	"components/dashboard/settings/users/project-assignments/use-resource-actions.ts":
		{ bindings: ["verb"], countToast: true },
	"components/dashboard/settings/users/sign-in-requirement-settings.tsx": {
		conditionalLabels: true,
		messages: ["affectedMembers", "unaffectedMembers"],
	},
	"components/dashboard/settings/vault/handle-vault-provider.tsx": {
		uiExpressions: ["label"],

		tupleLabels: true,
	},
	"components/dashboard/settings/web-server/update-webserver.tsx": {
		variable: "message",
	},
	"components/layouts/onboarding-layout.tsx": {
		uiExpressions: ["description", "link.label", "title"],
	},
	"components/layouts/organization-switcher.tsx": { uiExpressions: ["label"] },
	"components/layouts/sidebar.tsx": {
		uiExpressions: ["item.label", "label", "link.label", "section.label"],
	},
	"components/layouts/theme-switcher.tsx": { uiExpressions: ["label"] },
	"components/proprietary/audit-logs/audit-log-details.tsx": {
		uiExpressions: ["label", "title"],

		scope: "audit",
		auditFormatters: true,
	},
	"components/proprietary/audit-logs/audit-log-list.tsx": {
		uiExpressions: ["label"],

		scope: "audit",
		auditFormatters: true,
	},
	"components/proprietary/audit-logs/export-audit-logs.tsx": {
		uiExpressions: ["exportFormat.description", "exportFormat.label"],

		variable: "scopeNote",
		scope: "audit",
	},
	"components/proprietary/audit-logs/labels.ts": { scope: "audit" },
	"components/proprietary/audit-logs/show-audit-logs.tsx": { scope: "audit" },
	"components/proprietary/audit-logs/status-badge.tsx": { scope: "audit" },
	"components/proprietary/enterprise-feature-gate.tsx": {
		uiExpressions: ["description", "title"],

		bindings: ["ctaLabel"],
	},
	"components/proprietary/resource-limits/handle-resource-profile.tsx": {
		uiExpressions: ["label"],
	},
	"components/proprietary/resource-limits/resource-limits-settings.tsx": {
		attribute: "meta",
		joinedAttr: true,
	},
	"components/proprietary/roles/manage-custom-roles.tsx": {
		uiExpressions: [
			"ACTION_META[resource]?.[action]?.label",
			"meta.description",
			"meta?.label",
			"preset.description",
			"preset.label",
		],

		scope: "role",
		bindings: ["action"],
		variable: "message",
		messages: ["assignedMembers", "memberCount"],
	},
	"components/proprietary/sso/register-oidc-dialog.tsx": {
		uiExpressions: ["label"],
		scope: "oidc",
	},
	"components/proprietary/sso/scim-dialog.tsx": { uiExpressions: ["label"] },
	"components/proprietary/sso/sso-settings.tsx": { uiExpressions: ["label"] },
	"components/proprietary/whitelabeling/whitelabeling-settings.tsx": {
		uiExpressions: ["description", "label"],
	},
	"components/shared/dialog-action.tsx": {
		uiExpressions: ["description", "title"],
	},
	"components/shared/drawer-logs.tsx": { uiExpressions: ["title"] },
	"components/shared/list-states.tsx": {
		uiExpressions: ["description", "title"],
		listToolbar: true,
	},
	"components/shared/source-picker.tsx": {
		uiExpressions: ["REPO_PROVIDERS[p].label", "label", "o.label"],
	},
	"components/shared/stacked-card.tsx": {
		uiExpressions: ["description", "title"],
	},
	"components/shared/switch-row.tsx": {
		uiExpressions: ["description", "label"],
	},
	"components/shared/terminal-window.tsx": { uiExpressions: ["option.label"] },
	"components/shared/vault-import-dialog.tsx": {
		messages: ["selected", "importSecrets"],
	},
	"components/shared/view-toggle.tsx": { uiExpressions: ["label"] },
	"components/shared/view-all-dialog.tsx": {
		uiExpressions: ["item.label", "title"],
	},
	"components/ui/chart.tsx": { uiExpressions: ["itemConfig?.label"] },
	"components/ui/command.tsx": { uiExpressions: ["description", "title"] },
	"components/ui/input.tsx": { bindings: ["errorMessage"] },
	"components/ui/secrets.tsx": {
		uiExpressions: ["props.description", "props.title"],
	},
	"routes/index.tsx": { variable: "msg" },
	"routes/mcp-consent.tsx": { bindings: ["error"], templateFallback: "an app" },
	"routes/register.tsx": { uiExpressions: ["label"] },
};
