import { db } from "@dokploy/server/db";
import { compose } from "@dokploy/server/db/schema";
import * as ext from "@dokploy/server/ext/deploy/service";
import * as admin from "@dokploy/server/services/admin";
import {
	deployCompose,
	rebuildCompose,
} from "@dokploy/server/services/compose";
import * as deployment from "@dokploy/server/services/deployment";
import * as notifications from "@dokploy/server/utils/notifications/build-error";
import * as messages from "@dokploy/server/utils/notifications/build-error-message";
import * as git from "@dokploy/server/utils/providers/git";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

it.each([
	{ name: "deploy", run: deployCompose },
	{ name: "rebuild", run: rebuildCompose },
])("records preparation failures during $name", async ({ run }) => {
	const failure = new Error("Deployment parameter configuration changed");
	const service = { sourceType: "git", environment: { project: {} } } as const;
	vi.mocked(db.query.compose.findFirst, {
		partial: true,
	}).mockResolvedValueOnce(service);
	const status = vi.spyOn(db.update(compose), "set");
	vi.spyOn(admin, "getDokployUrl").mockResolvedValue("http://localhost");
	vi.spyOn(deployment, "createDeploymentCompose").mockResolvedValue({
		deploymentId: "d",
	} as Awaited<ReturnType<typeof deployment.createDeploymentCompose>>);
	vi.spyOn(ext, "prepareExtComposeDeploy").mockRejectedValue(failure);
	vi.spyOn(messages, "getBuildErrorMessage").mockResolvedValue(failure.message);
	vi.spyOn(notifications, "sendBuildErrorNotifications").mockResolvedValue(
		undefined,
	);
	const log = vi
		.spyOn(deployment, "writeDeploymentErrorLog")
		.mockResolvedValue(undefined);
	const update = vi
		.spyOn(deployment, "updateDeploymentStatus")
		.mockResolvedValue([]);
	const commit = vi.spyOn(git, "getGitCommitInfo").mockResolvedValue(null);
	await expect(
		run({ composeId: "c", titleLog: "Manual", descriptionLog: "" }),
	).rejects.toBe(failure);
	expect(log).toHaveBeenCalledWith(
		expect.objectContaining({ deploymentId: "d" }),
		undefined,
		failure,
	);
	expect(update).toHaveBeenCalledWith("d", "error");
	expect(status).toHaveBeenCalledWith({ composeStatus: "error" });
	expect(commit).not.toHaveBeenCalled();
});
