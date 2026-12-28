import { api } from "~/utils/api";

/** Prefetch visible Compose settings when the user approaches the settings tab. */
export const useExtComposeSettingsPrefetch = (
	service: { type: string; id: string },
	current?: string,
) => {
	const composeId =
		service.type === "compose" && current !== "settings"
			? service.id
			: undefined;
	const utils = api.useUtils();
	const { data: permissions } = api.user.getPermissions.useQuery();

	const canReadService = permissions?.service.read;
	const canEditService = canReadService && permissions?.service.create;
	const canReadDomains = permissions?.domain.read;

	if (!composeId || (!canReadService && !canReadDomains)) {
		return undefined;
	}

	return () => {
		const compose = utils.compose.one.getData({ composeId });
		if (canReadService && compose && compose.sourceType !== "raw") {
			void utils.patch.byEntityId.prefetch({ id: composeId, type: "compose" });
		}

		if (canReadDomains) {
			void utils.domain.byComposeId.prefetch({ composeId });
		}

		if (canEditService) {
			void utils.extDeploy.getConfig.prefetch({ composeId });
			void utils.compose.loadServices.prefetch(
				{ composeId, type: "cache" },
				{ retry: false },
			);
		}
	};
};
