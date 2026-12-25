import { extDeployRouter } from "./deploy";
import { extTemplateRouter } from "./template";

/**
 * Aggregated extension tRPC routers.
 * Spread into upstream appRouter via `...extRouters` so future extensions never touch root.ts.
 */
export const extRouters = {
	extDeploy: extDeployRouter,
	extTemplate: extTemplateRouter,
};
