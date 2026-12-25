import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectPage } from "~/components/dashboard/project/project-page";
import { resolvePreferredEnvironmentId } from "~/ext";

export const Route = createFileRoute("/_app/project/$projectId")({
	validateSearch: (
		search: Record<string, unknown>,
	): { environmentId?: string; service?: string; tab?: string } => ({
		environmentId:
			typeof search.environmentId === "string"
				? search.environmentId
				: undefined,
		service: typeof search.service === "string" ? search.service : undefined,
		tab: typeof search.tab === "string" ? search.tab : undefined,
	}),
	loaderDeps: ({ search }) => ({ environmentId: search.environmentId }),
	loader: async ({ context, params, deps }) => {
		const [environments] = await Promise.all([
			context.trpc.environment.byProjectId
				.ensureData({ projectId: params.projectId })
				.catch(() => []),
			context.trpc.settings.isCloud.ensureData().catch(() => null),
		]);
		if (environments.length === 0) {
			throw redirect({ to: "/projects" });
		}
		const environmentId = resolvePreferredEnvironmentId(
			params.projectId,
			environments,
			deps.environmentId,
		);
		if (environmentId) {
			await context.trpc.environment.one
				.ensureData({ environmentId })
				.catch(() => null);
		}
	},
	component: Page,
});

function Page() {
	const { projectId } = Route.useParams();
	return <ProjectPage key={projectId} />;
}
