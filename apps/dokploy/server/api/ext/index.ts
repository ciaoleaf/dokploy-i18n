import { extDeployRouter } from "./deploy";

/**
 * Extension tRPC routers.
 * Spread into upstream appRouter via `...extRouters` so future extensions never touch root.ts.
 */
export const extRouters = {
	extDeploy: extDeployRouter,
};
